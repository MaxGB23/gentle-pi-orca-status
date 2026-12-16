import type { ExtensionAPI, ExtensionContext, ExtensionFactory } from "@earendil-works/pi-coding-agent";
import type { ProgramStatus } from "@earendil-works/pi-tui";
import { installSeam } from "./seam.ts";
import { createBusyRule } from "./rule.ts";
import { EMPTY_ROLLUP, type RollupState } from "./rollup.ts";
import { subscribeBusySources } from "./wiring.ts";

/** Namespaced widget key; must not collide with `gentle-shell:program-identity`. */
const WIDGET_KEY = "gentle-pi-orca-status:seam";

/** The only host whose in-process job and busy channels this package reads. */
const REQUIRED_APP = "gentle-shell";

/**
 * How long the revert waits before it believes the rollup is empty.
 *
 * gentle-pi relabels with a `{active:false}` immediately followed by
 * `{active:true,label}` in one synchronous step (`extensions/gentle-agents.ts:2541-2542`).
 * Reverting on the first of that pair publishes `done` into a pane that still has
 * subagents running — the exact defect this package exists to fix (J2, CRITICAL).
 * One macrotask coalesces the pair, and is `unref()`ed so it never holds the
 * process open (S8).
 */
const REVERT_DEBOUNCE_MS = 0;

/** Options for {@link createOrcaStatusExtension}. Every one has a production default. */
export interface OrcaStatusExtensionOptions {
	/** Environment to read the compatibility flags from. Defaults to `process.env`. */
	env?: NodeJS.ProcessEnv;
	/** Sink for the one diagnostic line this package may write. Defaults to stderr. */
	log?: (line: string) => void;
}

/**
 * Read the session id a lifecycle context exposes, or `undefined` when the host
 * has none or the context cannot be read. pi's `sessionManager` getter asserts
 * the runner is active, so the whole access lives in one try/catch: a lifecycle
 * handler must never throw into the host (S8).
 */
function readSessionId(ctx: ExtensionContext): string | undefined {
	try {
		const id = ctx.sessionManager.getSessionId();
		return typeof id === "string" && id.length > 0 ? id : undefined;
	} catch {
		return undefined;
	}
}

/**
 * Read the app identity of the status already cached by pi-tui, guarded like
 * gentle-pi's own identity wrapper (`gentle-program-identity.ts:22-25`).
 *
 * On `/reload` the widget order can put this seam outside gentle-pi's identity
 * wrapper; that wrapper is then already inactive when release() runs, so the
 * host status recorded by the rule still carries pi's raw `app: "pi"`. Handing
 * it back unchanged would emit a status whose app is not the gentle-shell
 * identity the terminal was showing. Best effort: without a readable cache the
 * replaced status is published as recorded.
 */
function cachedTerminalApp(terminal: { programStatus?: unknown }): string | undefined {
	try {
		const cached = terminal.programStatus;
		if (!cached || typeof cached !== "object" || !("app" in cached)) return undefined;
		const app = (cached as { app?: unknown }).app;
		return typeof app === "string" && app.length > 0 ? app : undefined;
	} catch {
		return undefined;
	}
}

/**
 * Extension entry point, declared in `package.json` under `pi.extensions`.
 *
 * Three pieces meet here. The seam (T2) is the only thing that can change what
 * the host publishes, and it is installed from a widget factory because that is
 * the only place a live `terminal` is reachable. The rule (T4) decides, and its
 * publisher is that same wrapped method, so a revert travels the identity guard
 * too. The sources (T5) feed the rule from the two bus channels; the presence
 * file was removed after a real pane showed it pinning rows at `working`.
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
		let revertTimer: ReturnType<typeof setTimeout> | undefined;
		let currentSessionId: string | undefined;
		let terminalRef: { programStatus?: unknown } | undefined;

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

		/**
		 * Hand the row back to the host if this extension is leaving while a
		 * correction is live. Without it, `/reload` (or the host disposing the
		 * widget) leaves the row at `working` with nothing left to clear it
		 * (JD-B-001, CRITICAL). Runs through the seam while the seam still exists.
		 */
		const release = (): void => {
			let replaced: ProgramStatus | undefined;
			try {
				replaced = rule.takeReplaced();
			} catch {
				replaced = undefined;
			}
			if (!replaced) return;
			// The row must read as drained for the correction to pass the seam untouched.
			rollup = EMPTY_ROLLUP;
			try {
				const app = terminalRef ? cachedTerminalApp(terminalRef) : undefined;
				publisher?.(app !== undefined ? { ...replaced, app } : { ...replaced });
			} catch {
				// S8: releasing is best effort
			}
		};

		/** Drop everything a session owned. Safe to call at any point, including twice. */
		const resetSession = (): void => {
			release();
			if (revertTimer !== undefined) {
				clearTimeout(revertTimer);
				revertTimer = undefined;
			}
			detach?.();
			detach = undefined;
			const cleanup = disposeSeam;
			disposeSeam = undefined;
			publisher = undefined;
			terminalRef = undefined;
			rollup = EMPTY_ROLLUP;
			// The recorded session id dies with the session state: an accepted shutdown
			// or a widget dispose must not leave an id behind for the next comparison.
			currentSessionId = undefined;
			// Provenance dies with the session: the next one never published the
			// status a revert would be replacing (J2, both judges).
			rule.reset();
			cleanup?.();
		};

		/**
		 * Coalesce rollup changes into one reconcile on the next macrotask. Two
		 * events in the same synchronous step — gentle-pi's relabel — must not be
		 * read as "work drained".
		 */
		const scheduleReconcile = (): void => {
			if (revertTimer !== undefined) return;
			revertTimer = setTimeout(() => {
				revertTimer = undefined;
				try {
					rule.reconcile();
				} catch {
					// S8: never throw from a timer
				}
			}, REVERT_DEBOUNCE_MS);
			revertTimer.unref?.();
		};

		pi.on("session_start", (_event, ctx) => {
			// S8: a lifecycle handler must never throw into the host. Everything this
			// handler touches is somebody else's object.
			try {
				resetSession();
				// Always overwrite: a start with no readable id clears an older record.
				currentSessionId = readSessionId(ctx);

				// `pi.events` is not guaranteed; a host without it still gets the seam,
				// it simply never learns about background work.
				if (pi.events && typeof pi.events.on === "function") {
					detach = subscribeBusySources({
						events: pi.events,
						rollup: () => rollup,
						apply: (next) => {
							rollup = next;
							scheduleReconcile();
						},
					});
				}

				// The presence file was removed here: it was a cross-session snapshot,
				// read once and never expiring, which pinned a `/resume`d session's row at
				// `working - 1 job` forever (owner report, 2026-12-15).

				// `terminal` is reachable only from a widget factory, never from here.
				if (ctx.mode !== "tui" || !ctx.hasUI) return;
				ctx.ui.setWidget(WIDGET_KEY, (tui) => {
					const cleanup = installSeam(tui.terminal, decide, () => rule.reset());
					if (!cleanup) {
						// Nothing was installed (a terminal without the method, or one already
						// wrapped). Storing a no-op disposer would swallow a real one later.
						return { render: () => [], invalidate() {} };
					}
					disposeSeam = cleanup;
					publisher = (status) => tui.terminal.setProgramStatus(status);
					terminalRef = tui.terminal as unknown as { programStatus?: unknown };
					return {
						render: () => [],
						invalidate() {},
						dispose: () => {
							// The host can dispose a widget without a session_shutdown — pi does
							// exactly that at the start of a reload. Release the row and drop the
							// session's state here too (JD-B-002).
							if (disposeSeam === cleanup) resetSession();
							else cleanup();
						},
					};
				});
			} catch {
				// A partial session is worse than none: leave nothing subscribed.
				resetSession();
			}
		});

		pi.on("session_shutdown", (_event, ctx) => {
			if (currentSessionId !== undefined) {
				// Read before any other ctx access: with a recorded id an unreadable or
				// different shutdown id is ignored so a newer session keeps its wrapper.
				const shutdownId = readSessionId(ctx);
				if (shutdownId === undefined || shutdownId !== currentSessionId) return;
			}
			const hadSeam = disposeSeam !== undefined;
			resetSession();
			try {
				if (hadSeam && ctx.mode === "tui" && ctx.hasUI) ctx.ui.setWidget(WIDGET_KEY, undefined);
			} catch {
				// S8: clearing a widget is best-effort
			}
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
