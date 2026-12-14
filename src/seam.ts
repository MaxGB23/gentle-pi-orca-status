import type { ProgramStatus, Terminal } from "@earendil-works/pi-tui";

/**
 * A decision about one status.
 *
 * `undefined` means "pass the incoming status through unchanged". A returned
 * status may change `state` and `message` only: the seam copies those two fields
 * and takes everything else — `app` above all — from the incoming status, so a
 * buggy decider is structurally unable to alter the program identity (S5).
 */
export type StatusDecision = (status: ProgramStatus) => ProgramStatus | undefined;

// Terminals this module already wrapped. A WeakSet keeps a second install from
// stacking a second layer while letting a disposed terminal be installed again.
const installed = new WeakSet<Terminal>();

/**
 * Wrap `terminal.setProgramStatus` with `decide`, following gentle-pi's own
 * identity wrapper: install outermost, dispose on shutdown, and never clobber a
 * wrapper installed later.
 *
 * Returns the disposer. Calling it marks this layer inactive; the layer restores
 * the original method only when it is still the installed one.
 */
export function installSeam(terminal: Terminal, decide: StatusDecision): () => void {
	const original = terminal.setProgramStatus;
	if (typeof original !== "function") return () => {};
	if (installed.has(terminal)) return () => {};

	let active = true;
	const wrapped = function (this: Terminal, status: ProgramStatus): void {
		if (!active) {
			original.call(terminal, status);
			return;
		}
		// S5: clearing a status is not a state transition; it must reach the host
		// untouched, and no rule is allowed to see it.
		if (status.state === "clear") {
			original.call(terminal, status);
			return;
		}
		const outgoing: ProgramStatus = { ...status };
		const decision = decide(status);
		if (decision) {
			// Only these two fields may differ. `app`, `kind` and any future field
			// come from the incoming status by construction, not by convention.
			outgoing.state = decision.state;
			outgoing.message = decision.message;
		}
		original.call(terminal, outgoing);
	};

	terminal.setProgramStatus = wrapped;
	installed.add(terminal);

	return () => {
		if (!active) return;
		active = false;
		installed.delete(terminal);
		// A later extension may have wrapped this layer. Leave its method installed:
		// our inactive layer becomes a transparent pass-through in that chain.
		if (terminal.setProgramStatus !== wrapped) return;
		terminal.setProgramStatus = original;
	};
}
