#!/usr/bin/env node
// T6 / S10: read a probe transcript and print the timeline a human can judge.
//
// The probe (tools/probe-status.mjs) appends one JSON per `setProgramStatus`
// call it forwards. This turns it into a table plus the three questions the
// experiment exists to answer:
//
//   node tools/probe-summary.mjs C:/path/to/probe.jsonl
//   # or: ORCA_STATUS_PROBE=... node tools/probe-summary.mjs
//
// Exit 0 always: this is an instrument, not a check.
import { readFileSync } from "node:fs";

const path = process.argv[2] ?? process.env.ORCA_STATUS_PROBE;
if (!path) {
	process.stderr.write("usage: node tools/probe-summary.mjs <probe.jsonl>   (or set ORCA_STATUS_PROBE)\n");
	process.exit(2);
}

let lines;
try {
	lines = readFileSync(path, "utf8").split("\n").filter((line) => line.trim() !== "");
} catch (error) {
	process.stderr.write(`cannot read ${path}: ${error.message}\n`);
	process.exit(2);
}

if (lines.length === 0) {
	process.stdout.write("the file is empty: the probe never saw a status (it did not load, or no turn happened)\n");
	process.exit(0);
}

const events = [];
for (const line of lines) {
	try {
		const parsed = JSON.parse(line);
		events.push({ at: Number(parsed.at) || 0, status: parsed.status ?? {} });
	} catch {
		process.stdout.write(`unreadable line skipped: ${line.slice(0, 80)}\n`);
	}
}

const t0 = events[0]?.at ?? 0;
const pad = (value, width) => String(value).padEnd(width);

process.stdout.write(`${pad("#", 4)}${pad("t+s", 8)}${pad("state", 10)}${pad("app", 16)}message\n`);
events.forEach((event, index) => {
	const seconds = ((event.at - t0) / 1000).toFixed(1);
	process.stdout.write(
		`${pad(index, 4)}${pad(seconds, 8)}${pad(event.status.state ?? "?", 10)}${pad(event.status.app ?? "", 16)}${event.status.message ?? ""}\n`,
	);
});

const states = new Map();
for (const event of events) states.set(event.status.state ?? "?", (states.get(event.status.state ?? "?") ?? 0) + 1);

const last = events[events.length - 1];
const clears = events.map((event, index) => ({ event, index })).filter(({ event }) => event.status.state === "clear");

process.stdout.write(`\ntotal ${events.length} statuses: ${[...states].map(([state, count]) => `${state} x${count}`).join(", ")}\n`);
process.stdout.write(`last line: ${JSON.stringify(last.status)}\n`);

if (clears.length === 0) {
	process.stdout.write(
		"\nno `clear` was ever forwarded: if the Orca row disappeared anyway, Orca dropped it on its own.\n",
	);
} else {
	const lastClear = clears[clears.length - 1];
	const before = clears[lastClear.index - 1];
	const gap = before ? ((lastClear.event.at - before.event.at) / 1000).toFixed(1) : "?";
	process.stdout.write(
		`\nthe last \`clear\` is line ${lastClear.index}, ${gap}s after line ${lastClear.index - 1} ` +
			`(${before ? JSON.stringify(before.status.state) : "nothing"}).\n` +
			"pi writes `clear` on exit, on Ctrl+Z and while an external editor is open — if the row vanished at\n" +
			"that moment, the agent was gone and the empty panel told the truth.\n",
	);
}
