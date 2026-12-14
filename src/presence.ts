// T5 / S6 source 3 and S8: the presence fallback.
//
// gentle-pi keeps one header per live session under
// `<agentHome>/gentle-agents/presence/*.header.json` (`lib/orchestrator-presence.ts`),
// and its own tower reader accepts two homes (`lib/tower-presence.ts`). This
// module reads the same files, read-only, and treats every one of them as
// untrusted input: a header is used whole or skipped whole, a missing directory
// is an empty answer, and nothing here throws.
//
// The read is synchronous on purpose. It happens once, on `session_start`, which
// is startup rather than the turn path; the turn path only ever reads the cached
// rollup, so S8's "no blocking work on the turn path" holds by construction.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** The three counters the presence registry can supply (S6 source 3). */
export interface PresenceCounts {
	running: number;
	queued: number;
	waiting: number;
}

/** The two homes gentle-pi itself reads presence from, in precedence order. */
export function presenceDirs(home: string): string[] {
	return [
		join(home, ".gentle-shell", "agent", "gentle-agents", "presence"),
		join(home, ".pi", "agent", "gentle-agents", "presence"),
	];
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A count is a non-negative integer or it is not a count. */
function asCount(value: unknown): number | undefined {
	return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : undefined;
}

/**
 * One header, or nothing. The block is all-or-nothing: a header with three good
 * counters and one bad one is not "mostly right", it is unreadable, and mixing
 * its fresh numbers with a stale cache is worse than ignoring it.
 */
export function parsePresenceHeader(value: unknown): PresenceCounts | undefined {
	if (!isRecord(value) || !isRecord(value.counts)) return undefined;
	const counts = value.counts;
	const running = asCount(counts.running);
	const queued = asCount(counts.queued);
	const waiting = asCount(counts.waiting);
	const finished = asCount(counts.finished);
	// All four, like gentle-pi own reader: a header that lost a counter is a header
	// from another format, not a header with three quarters of the truth.
	if (running === undefined || queued === undefined || waiting === undefined || finished === undefined) return undefined;
	return { running, queued, waiting };
}

/**
 * The summed counts of the first directory that holds at least one readable
 * header. Summing across sessions is the point: two live gentle-shell sessions
 * working in the same home are two sessions' worth of pending work.
 */
export function readPresenceCounts(dirs: readonly string[]): PresenceCounts | undefined {
	for (const dir of dirs) {
		let names: string[];
		try {
			names = readdirSync(dir).filter((name) => name.endsWith(".header.json") && !name.startsWith("."));
		} catch {
			continue; // S8: a missing or unreadable directory is not an error
		}
		const total: PresenceCounts = { running: 0, queued: 0, waiting: 0 };
		let readable = 0;
		for (const name of names) {
			let parsed: unknown;
			try {
				parsed = JSON.parse(readFileSync(join(dir, name), "utf8"));
			} catch {
				continue; // truncated, oversized or not JSON: skip this header, keep the rest
			}
			const counts = parsePresenceHeader(parsed);
			if (!counts) continue;
			readable += 1;
			total.running += counts.running;
			total.queued += counts.queued;
			total.waiting += counts.waiting;
		}
		if (readable > 0) return total;
	}
	return undefined;
}
