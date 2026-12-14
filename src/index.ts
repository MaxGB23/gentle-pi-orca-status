import type { ExtensionAPI, ExtensionFactory } from "@earendil-works/pi-coding-agent";
import type { ProgramStatus } from "@earendil-works/pi-tui";
import { homedir } from "node:os";
import { installSeam } from "./seam.ts";
import { createBusyRule } from "./rule.ts";
import { EMPTY_ROLLUP, applyPresenceCounts, type RollupState } from "./rollup.ts";
import { presenceDirs, readPresenceCounts, type PresenceCounts } from "./presence.ts";
import { subscribeBusySources } from "./wiring.ts";

/** Namespaced widget key; must not collide with `gentle-shell:program-identity`. */
const WIDGET_KEY = "gentle-pi-orca-status:seam";

/** The only host whose in-process job and busy channels this package reads. */
const REQUIRED_APP = "gentle-shell";

/** Options for {@link createOrcaStatusExtension}. Every one has a production default. */
export interface OrcaStatusExtensionOptions {
	/** Environment to read the compatibility flags from. Defaults to `process.env`. */
	env?: NodeJS.ProcessEnv;
	/** Sink for the one diagnostic line this package may write. Defaults to stderr. */
	log?: (line: string) => void;
	/** Presence fallback reader. Defaults to the real gentle-agents presence directory. */
	readPresence?: () => PresenceCounts | undefined;
}

/**
 * Extension entry point, declared in `package.json` under `pi.extensions`.
 *
 * Three pieces meet here. The seam (T2) is the only thing that can change what
 * the host publishes, and it is installed from a widget factory because that is
 * the only place a live `terminal` is reachable. The rule (T4) decides, and its
 * publisher is that same wrapped method, so a revert travels the identity guard
 * too. The sources (T5) feed the rule: two bus channels, and the presence file
 * as a fallback for the counts no channel carries.
 */
export function createOrcaStatusExtension(
	options: OrcaStatusExtensionOptions = {},
): ExtensionFactory {
	const env = options.env ?? process.env;
	const log =
		options.log ??
		((line: string): void => {
			process.stderr.write(`${line}\n`);
		});
	const readPresence =
		options.readPresence ??
		((): PresenceCounts | undefined => readPresenceCounts(presenceDirs(env.HOME ?? env.USERPROFILE ?? homedir())));

	return (pi: ExtensionAPI): void => {
		// Children are expected: a subagent inherits the environment and must not
		// install a second seam, subscribe a second time, or emit anything.
		if (env.GENTLE_PI_AGENTS_CHILD === "1") return;
		if (env.PI_PROGRAM_STATUS_APP !== REQUIRED_APP) {
			log(
				`gentle-pi-orca-status: not loaded because PI_PROGRAM_STATUS_APP is not "${REQUIRED_APP}" ` +
					`(got ${JSON.stringify(env.PI_PROGRAM_STATUS_APP)}); this package only does anything in a ` +
					`gentle-shell session.`,
			);
			return;
		}

		let rollup: RollupState = EMPTY_ROLLUP;
		/** Set only while a seam is installed; a revert without one has nowhere to go. */
		let publisher: ((status: ProgramStatus) => void) | undefined;
		let detach: (() => void) | undefined;
		let disposeSeam: (() => void) | undefined;

		const rule = createBusyRule({
			rollup: () => rollup,
			// Guard 3 of S7b: the revert travels through the seam, not around it.
			publish: (status) => publisher?.(status),
		});

		// S8: the host's publish path must survive any failure of ours.
		const decide = (status: ProgramStatus): ProgramStatus | undefined => {
			try {
				return rule.decide(status);
			} catch {
				return undefined;
			}
		};

		pi.on("session_start", (_event, ctx) => {
			detach?.();
			detach = undefined;
			disposeSeam?.();
			disposeSeam = undefined;
			publisher = undefined;
			rollup = EMPTY_ROLLUP;

			detach = subscribeBusySources({
				events: pi.events,
				rollup: () => rollup,
				apply: (next) => {
					rollup = next;
					rule.reconcile();
				},
			});

			// The fallback speaks only for the counters no channel carries (queued,
			// waiting) and for `jobs` until a snapshot arrives; `applyPresenceCounts`
			// enforces both. Nothing has been corrected yet, so the reconcile here is
			// a no-op by guard 4.
			const counts = readPresence();
			if (counts) {
				rollup = applyPresenceCounts(rollup, { counts });
				rule.reconcile();
			}

			// `terminal` is reachable only from a widget factory, never from here.
			if (ctx.mode !== "tui" || !ctx.hasUI) return;
			ctx.ui.setWidget(WIDGET_KEY, (tui) => {
				const cleanup = installSeam(tui.terminal, decide);
				publisher = (status) => tui.terminal.setProgramStatus(status);
				disposeSeam = cleanup;
				return { render: () => [], invalidate() {}, dispose: cleanup };
			});
		});

		pi.on("session_shutdown", (_event, ctx) => {
			detach?.();
			detach = undefined;
			publisher = undefined;
			const cleanup = disposeSeam;
			disposeSeam = undefined;
			cleanup?.();
			if (cleanup && ctx.mode === "tui" && ctx.hasUI) ctx.ui.setWidget(WIDGET_KEY, undefined);
		});
	};
}

/**
 * The default export pi loads and calls with `factory(api)`.
 *
 * It has to *be* the factory, not return one: pi calls whatever the default
 * export is, discards its return value, and moves on. Handing it
 * `createOrcaStatusExtension` directly therefore registered nothing at all in a
 * real session, silently and with no load error — the real-session harness in
 * `tools/session-harness.mjs` is what caught it, because every unit test faked
 * pi and called the factory itself.
 */
export default function orcaStatusExtension(pi: ExtensionAPI): void {
	createOrcaStatusExtension()(pi);
}
