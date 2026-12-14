// T5 / S6 source 3 and S8: the presence fallback, after the J2 correction round.
//
// gentle-pi keeps one header per live session under
// `<agentHome>/gentle-agents/presence/*.header.json` (`lib/orchestrator-presence.ts`),
// and its own tower reader accepts two homes and refuses stale headers
// (`lib/tower-presence.ts:17-30`). This module reads the same files, read-only,
// and treats every one of them as untrusted input.
//
// Two rules came out of judging, and both matter:
// - **Freshness.** gentle-pi never deletes old headers, so a machine that
//   crashed mid-session leaves its last counts behind forever. A header older
//   than `PRESENCE_MAX_AGE_MS` is not evidence; upstream uses the same two
//   minutes.
// - **Bounds.** Upstream caps the read at 256 KiB and 128 entries. A synchronous
//   read with no cap turns session start into a hostage of the filesystem.
//
// The read is synchronous on purpose. It happens once, on `session_start`, which
// is startup rather than the turn path; the turn path only ever reads the cached
// rollup, so S8's "no blocking work on the turn path" holds by construction.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { PresenceCounts } from "./rollup.ts";

/** A header older than this is not evidence. Same value as gentle-pi's own reader. */
export const PRESENCE_MAX_AGE_MS = 2 * 60_000;

/** Upstream reads 128 entries and 256 KiB; a pathological home must not stall startup. */
const MAX_ENTRIES = 128;
const MAX_BYTES = 256 * 1024;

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
 * One header, or nothing.
 *
 * The counts block is all-or-nothing — a header with three good counters and one
 * bad one is unreadable, not "mostly right". `heartbeat` is required and must be
 * recent: a stale header is a session that no longer exists.
 */
export function parsePresenceHeader(value: unknown, now: number = Date.now()): PresenceCounts | undefined {
	if (!isRecord(value) || !isRecord(value.counts)) return undefined;
	const heartbeat = asCount(value.heartbeat);
	if (heartbeat === undefined || heartbeat > now + PRESENCE_MAX_AGE_MS) return undefined;
	if (now - heartbeat > PRESENCE_MAX_AGE_MS) return undefined;
	const counts = value.counts;
	const running = asCount(counts.running);
	const queued = asCount(counts.queued);
	const waiting = asCount(counts.waiting);
	const finished = asCount(counts.finished);
	// All four, like gentle-pi's own reader: a header that lost a counter is a
	// header from another format, not a header with three quarters of the truth.
	if (running === undefined || queued === undefined || waiting === undefined || finished === undefined) return undefined;
	return { running, queued, waiting };
}

/**
 * The summed counts of the first directory that holds at least one readable,
 * fresh header. Summing across sessions is the point: two live gentle-shell
 * sessions working in the same home are two sessions' worth of pending work.
 * First-directory-wins stops one session being counted twice.
 */
export function readPresenceCounts(dirs: readonly string[], now: number = Date.now()): PresenceCounts | undefined {
	for (const dir of dirs) {
		let names: string[];
		try {
			names = readdirSync(dir)
				.filter((name) => name.endsWith(".header.json") && !name.startsWith("."))
				.slice(0, MAX_ENTRIES);
		} catch {
			continue; // S8: a missing or unreadable directory is not an error
		}
		const total: PresenceCounts = { running: 0, queued: 0, waiting: 0 };
		let readable = 0;
		for (const name of names) {
			const path = join(dir, name);
			try {
				if (statSync(path).size > MAX_BYTES) continue;
				const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
				const counts = parsePresenceHeader(parsed, now);
				if (!counts) continue;
				readable += 1;
				total.running += counts.running;
				total.queued += counts.queued;
				total.waiting += counts.waiting;
			} catch {
				continue; // truncated, oversized or not JSON: skip this header, keep the rest
			}
		}
		if (readable > 0) return total;
	}
	return undefined;
}
