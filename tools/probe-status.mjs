#!/usr/bin/env node
// T6 / S10: the observational probe.
//
// Not part of the package. This is a pi extension whose only job is to record
// what `Terminal.setProgramStatus` actually receives, so a verification run can
// prove the corrected value reached the terminal instead of only proving that a
// unit test said it would.
//
// It must be loaded BEFORE the extension under test:
//
//   pi -e ./tools/probe-status.mjs -e ./src/index.ts
//
// Widget factories install in load order, so the probe wraps the terminal first
// and the package's seam wraps the probe: every value the seam forwards passes
// through the probe, which is exactly the value Orca would parse from OSC 7501.
//
// Output: one JSON object per line in `ORCA_STATUS_PROBE` (nothing is written
// when the variable is unset). Every write is fail-open: a probe must never be
// the reason a session breaks.
import { appendFileSync } from "node:fs";

const output = process.env.ORCA_STATUS_PROBE;

function record(kind, status) {
	if (!output) return;
	try {
		appendFileSync(output, `${JSON.stringify({ at: Date.now(), kind, status })}\n`);
	} catch {
		// fail open, always
	}
}

export default function probeStatusExtension(pi) {
	pi.on("session_start", (_event, ctx) => {
		if (ctx.mode !== "tui" || !ctx.hasUI) return;
		ctx.ui.setWidget("orca-status-probe", (tui) => {
			const previous = tui.terminal.setProgramStatus;
			if (typeof previous !== "function") return { render: () => [], invalidate() {} };
			const wrapped = function (status) {
				record("forwarded", status);
				return previous.call(tui.terminal, status);
			};
			tui.terminal.setProgramStatus = wrapped;
			return {
				render: () => [],
				invalidate() {},
				dispose() {
					if (tui.terminal.setProgramStatus === wrapped) tui.terminal.setProgramStatus = previous;
				},
			};
		});
	});
}
