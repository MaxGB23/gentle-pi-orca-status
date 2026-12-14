// T3 / S6: the busy rollup, after the real-pane findings of 2026-12-15.
//
// Two event sources report pending work, neither in the shape a counter would
// want: `herdr:busy` is edge-triggered with the count inside its label, and the
// job registry snapshot is a full list whose running entries carry no `status`.
//
// **The presence file is gone from this module.** S6 listed it as a fallback for
// "when the event channels are unavailable", and two rounds of evidence killed
// that idea: it is a *cross-session* file (gentle-pi sums every live session in
// the home), it is read once and never expires, and a session where no channel
// ever speaks — a `/resume`ed one, for instance — had its row pinned at
// `working - 1 job` forever with the revert structurally unreachable. A fallback
// that cannot be cleared is worse than no fallback: the spec's own limitation
// (file-only homes go stale) turned out to be the common case.
//
// Everything here is pure and total: a payload either matches the documented
// shape or the reducer returns the state it was given. Nothing throws, and no
// parser guesses a number it did not read.

/** Pending work, per source. All counts, never booleans (S6). */
export interface BusyCounts {
	/** Source 1: owned background subagents, from the `herdr:busy` label. */
	subagents: number;
	/** Source 2: running entries in the `gentle-ai:jobs-sidebar` snapshot. */
	jobs: number;
}

/** Event-derived counts plus which sources have ever spoken. */
export interface RollupState {
	counts: BusyCounts;
	herdrSeen: boolean;
	jobsSeen: boolean;
}

/** The state before any source has reported: no work, nothing pending. */
export const EMPTY_ROLLUP: RollupState = Object.freeze({
	counts: Object.freeze({ subagents: 0, jobs: 0 }) as BusyCounts,
	herdrSeen: false,
	jobsSeen: false,
}) as RollupState;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function withCounts(state: RollupState, next: Partial<BusyCounts>, seen: Partial<Pick<RollupState, "herdrSeen" | "jobsSeen">> = {}): RollupState {
	const counts = { ...state.counts, ...next };
	const herdrSeen = seen.herdrSeen ?? state.herdrSeen;
	const jobsSeen = seen.jobsSeen ?? state.jobsSeen;
	// A payload that changes nothing returns the state it was given, so callers can
	// test for a change by reference and a duplicate event never wakes a listener.
	if (herdrSeen === state.herdrSeen && jobsSeen === state.jobsSeen && counts.subagents === state.counts.subagents && counts.jobs === state.counts.jobs) {
		return state;
	}
	return { ...state, counts, herdrSeen, jobsSeen };
}

/** The counts a caller should act on. Kept as an accessor so tests read one door. */
export function countsOf(state: RollupState): BusyCounts {
	return state.counts;
}

/**
 * Source 1 — `herdr:busy`.
 *
 * Payload: `{ active: true, label }` or `{ active: false }`. It is edge-triggered
 * and the label already carries the count (`"2 subagents running"`), so the
 * reducer reads the number instead of accumulating deltas — a missed or repeated
 * event can therefore never desynchronise a counter.
 *
 * `active: true` with an unreadable label counts as one: the emitter is claiming
 * that something runs, and refusing its decoration must not turn a busy pane idle.
 */
export function applyHerdrBusy(state: RollupState, payload: unknown): RollupState {
	if (!isRecord(payload)) return state;
	const active = payload.active;
	if (active !== true && active !== false) return state;
	if (active === false) return withCounts(state, { subagents: 0 }, { herdrSeen: true });
	const label = typeof payload.label === "string" ? payload.label : "";
	const match = /^(\d+)\s+subagent/.exec(label);
	const count = match ? Number(match[1]) : 1;
	return withCounts(state, { subagents: count }, { herdrSeen: true });
}

/**
 * Source 2 — `gentle-ai:jobs-sidebar`.
 *
 * Payload: `{ sessionId, snapshot: { jobs: [...] } }`, emitted on every registry
 * change. A running entry has no `status` field at all; only finished entries
 * carry `status`, `endedAt` and `exitCode`. So the running count is the number of
 * entries without a `status` key.
 *
 * An empty list is authoritative and clears the count. A snapshot this parser
 * cannot read says nothing, so it leaves the last known count in place: the
 * registry will emit again, and inventing zero from garbage would turn a busy
 * pane idle while work is running.
 */
export function applyJobsSnapshot(state: RollupState, payload: unknown): RollupState {
	if (!isRecord(payload)) return state;
	const snapshot = payload.snapshot;
	if (!isRecord(snapshot)) return state;
	const jobs = snapshot.jobs;
	if (!Array.isArray(jobs)) return state;
	let running = 0;
	for (const job of jobs) {
		if (!isRecord(job)) return state;
		if (job.status === undefined) running += 1;
	}
	return withCounts(state, { jobs: running }, { jobsSeen: true });
}

/** True when any source reports work that can still resume the session. */
export function hasPendingWork(state: RollupState): boolean {
	return state.counts.subagents > 0 || state.counts.jobs > 0;
}

/**
 * The counts in one line, for the status message: `"2 subagents, 1 job"`.
 * An empty rollup names nothing and returns the empty string, so a caller can
 * never publish a message that says "0 subagents".
 */
export function describeRollup(state: RollupState): string {
	const { subagents, jobs } = state.counts;
	const parts: string[] = [];
	if (subagents > 0) parts.push(subagents === 1 ? "1 subagent" : `${subagents} subagents`);
	if (jobs > 0) parts.push(jobs === 1 ? "1 job" : `${jobs} jobs`);
	return parts.join(", ");
}
