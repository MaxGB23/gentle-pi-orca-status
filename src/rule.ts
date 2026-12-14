// T4 / S7 and S7b: the settle rule and the revert rule.
//
// The rule is a pure decision function over one question — "may I change what the
// host is about to publish?" — plus a reconcile step it runs when the rollup
// changes. It owns no timer, no channel and no terminal: the publisher is
// injected, which is also what makes a revert observable in a test.
//
// Provenance, not value, is the whole of guard 1. The rule remembers that *it*
// wrote the currently published status; any later host status — even one that
// looks exactly like ours — clears that memory and wins. Comparing values would
// make a host `working` indistinguishable from our correction, and the row would
// then sit at `working` forever.
import type { ProgramStatus } from "@earendil-works/pi-tui";
import { describeRollup, hasPendingWork, type RollupState } from "./rollup.ts";

/** What the rule needs from its host: the current counts and a way to publish. */
export interface BusyRuleOptions {
	/** Read the rollup as it stands now. Called on every decision and reconcile. */
	rollup: () => RollupState;
	/** Publish a status. The caller passes the seam-wrapped method (guard 3). */
	publish: (status: ProgramStatus) => void;
}

/** The rule, as the extension wires it: a decider for the seam and a reconciler. */
export interface BusyRule {
	/** Decide what to publish in place of the host's status (S7). */
	decide(status: ProgramStatus): ProgramStatus | undefined;
	/** Run after any rollup change; reverts the correction when work has drained (S7b). */
	reconcile(): void;
	/**
	 * Forget the provenance memory. Called at every session boundary: a correction
	 * left outstanding when a session ends must never be "reverted" into the next
	 * one, which never published the status it would be replacing (J2, both judges).
	 */
	reset(): void;
}

/**
 * The states the settle rule may replace: `done` and `idle`, and nothing else.
 *
 * This whitelist is where two clauses live. The `blocked > working > idle`
 * precedence holds because `blocked` is never replaced. Guard 2 of S7b — never
 * revert a genuine `error` — holds because an `error` is never stored as the
 * replaced status in the first place, so there is nothing to revert. Writing
 * either as an `if` further down would be an unreachable branch pretending to be
 * a check.
 */
function isTerminal(state: ProgramStatus["state"]): boolean {
	return state === "done" || state === "idle";
}

export function createBusyRule(options: BusyRuleOptions): BusyRule {
	// The status this rule replaced, and only that. `undefined` means the
	// currently published status is the host's, so a revert has nothing to undo.
	let replaced: ProgramStatus | undefined;

	return {
		decide(status: ProgramStatus): ProgramStatus | undefined {
			const rollup = options.rollup();
			if (!isTerminal(status.state) || !hasPendingWork(rollup)) {
				// A host status landed that we are not correcting, so the host is the
				// author of what is published now. Guard 1 lives in this line: value
				// equality never enters the comparison.
				replaced = undefined;
				return undefined;
			}
			replaced = { ...status };
			return { ...status, state: "working", message: describeRollup(rollup) };
		},

		reset(): void {
			replaced = undefined;
		},

		reconcile(): void {
			if (hasPendingWork(options.rollup())) return;
			const pending = replaced;
			// Cleared before publishing: the publish travels through the seam, which
			// calls `decide` again, and that call must find nothing left to undo.
			replaced = undefined;
			if (!pending) return; // guard 4: nothing was ever corrected
			options.publish({ ...pending }); // guard 3: same seam, so identity stays the host's
		},
	};
}
