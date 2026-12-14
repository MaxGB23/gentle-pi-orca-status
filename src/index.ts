import type { ExtensionAPI, ExtensionFactory } from "@earendil-works/pi-coding-agent";
import type { ProgramStatus } from "@earendil-works/pi-tui";
import { installSeam, type StatusDecision } from "./seam.ts";

/** Namespaced widget key; must not collide with `gentle-shell:program-identity`. */
const WIDGET_KEY = "gentle-pi-orca-status:seam";

/** The only host whose in-process job and busy channels this package reads. */
const REQUIRED_APP = "gentle-shell";

/** Options for {@link createOrcaStatusExtension}. Both have production defaults. */
export interface OrcaStatusExtensionOptions {
	/** Environment to read the compatibility flags from. Defaults to `process.env`. */
	env?: NodeJS.ProcessEnv;
	/** Sink for the one diagnostic line this package may write. Defaults to stderr. */
	log?: (line: string) => void;
}

/**
 * The status decision this package makes. T2 ships it as a pure pass-through, so
 * no status is corrected yet. T4 replaces this body with the settle rule (S7) and
 * its revert rule (S7b); the seam around it, and every guard it installs, stays.
 */
export function decideStatus(_status: ProgramStatus): ProgramStatus | undefined {
	return undefined;
}

const seamDecision: StatusDecision = decideStatus;

/**
 * Extension entry point, declared in `package.json` under `pi.extensions`.
 *
 * The factory only installs the identity-preserving seam from T2: every status is
 * still forwarded as the host produced it. What it adds is the S4b load-time
 * check, because the `gentle-pi` peerDependency is a declaration and not an
 * enforcement — pi suppresses automatic peer installation, so an incompatible
 * host never fails at install time. A single line on stderr is that failure.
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

	return (pi: ExtensionAPI): void => {
		// Children are expected: a subagent inherits the environment and must not
		// install a second seam or emit anything.
		if (env.GENTLE_PI_AGENTS_CHILD === "1") return;
		if (env.PI_PROGRAM_STATUS_APP !== REQUIRED_APP) {
			log(
				`gentle-pi-orca-status: not loaded because PI_PROGRAM_STATUS_APP is not "${REQUIRED_APP}" ` +
					`(got ${JSON.stringify(env.PI_PROGRAM_STATUS_APP)}); this package only does anything in a ` +
					`gentle-shell session.`,
			);
			return;
		}

		let disposeSeam: (() => void) | undefined;
		pi.on("session_start", (_event, ctx) => {
			disposeSeam?.();
			disposeSeam = undefined;
			// `terminal` is reachable only from a widget factory, never from here.
			if (ctx.mode !== "tui" || !ctx.hasUI) return;
			ctx.ui.setWidget(WIDGET_KEY, (tui) => {
				const cleanup = installSeam(tui.terminal, seamDecision);
				disposeSeam = cleanup;
				return { render: () => [], invalidate() {}, dispose: cleanup };
			});
		});
		pi.on("session_shutdown", (_event, ctx) => {
			const cleanup = disposeSeam;
			disposeSeam = undefined;
			cleanup?.();
			if (cleanup && ctx.mode === "tui" && ctx.hasUI) ctx.ui.setWidget(WIDGET_KEY, undefined);
		});
	};
}

export default createOrcaStatusExtension();
