// T3 / S6: the busy rollup, after the J2 correction round.
//
// Three sources report pending work, none of them in the shape a counter would
// want: `herdr:busy` is edge-triggered with the count inside its label, the job
// registry snapshot is a full list whose running entries carry no `status`, and
// the presence file is a `{ running, queued, waiting }` block.
//
// S6 calls the presence file a **fallback when the event channels are
// unavailable**, and that is now what it is. It lives in `fallback`, it never
// touches `counts`, and the effective view ignores it as soon as either channel
// has spoken. The first implementation mixed it into `counts` permanently, so a
// single `queued: 1` read at session start pinned the row at `working` for the
// whole session with the revert structurally unreachable (J2, CRITICAL).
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
	/** Source 3 only: `counts.queued` in the presence header. */
	queued: number;
	/** Source 3 only: `counts.waiting` in the presence header. */
	waiting: number;
}

/** The three counters the presence registry can supply. */
export interface PresenceCounts {
	running: number;
	queued: number;
	waiting: number;
}

/**
 * Event-derived counts plus the fallback, kept apart.
 *
 * `herdrSeen` and `jobsSeen` record whether a channel has ever spoken. While
 * neither has, the fallback is the truth; the moment one speaks, the fallback is
 * ignored for the rest of the session, because a stale file must never outvote a
 * live channel.
 */
export interface RollupState {
	counts: BusyCounts;
	herdrSeen: boolean;
	jobsSeen: boolean;
	fallback: PresenceCounts | undefined;
}

/** The state before any source has reported: no work, nothing pending. */
export const EMPTY_ROLLUP: RollupState = Object.freeze({
	counts: Object.freeze({ subagents: 0, jobs: 0, queued: 0, waiting: 0 }) as BusyCounts,
	herdrSeen: false,
	jobsSeen: false,
	fallback: undefined,
}) as RollupState;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A count is a non-negative integer or it is not a count. */
function asCount(value: unknown): number | undefined {
	return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : undefined;
}

function withCounts(state: RollupState, next: Partial<BusyCounts>, seen: Partial<Pick<RollupState, "herdrSeen" | "jobsSeen">> = {}): RollupState {
	const counts = { ...state.counts, ...next };
	const herdrSeen = seen.herdrSeen ?? state.herdrSeen;
	const jobsSeen = seen.jobsSeen ?? state.jobsSeen;
	// A payload that changes nothing returns the state it was given, so callers can
	// test for a change by reference and a duplicate event never wakes a listener.
	if (
		herdrSeen === state.herdrSeen &&
		jobsSeen === state.jobsSeen &&
		counts.subagents === state.counts.subagents &&
		counts.jobs === state.counts.jobs
	) {
		return state;
	}
	return { ...state, counts, herdrSeen, jobsSeen };
}

/**
 * The counts a caller should act on.
 *
 * With any channel live, the presence file is ignored entirely — including its
 * `running`, which gentle-pi derives from task statuses and which therefore
 * overlaps subagents instead of adding jobs (J2, both judges). With no channel
 * live, the file speaks for `jobs`, `queued` and `waiting`; `subagents` stays 0
 * because nothing else can report it.
 */
export function countsOf(state: RollupState): BusyCounts {
	if (state.herdrSeen || state.jobsSeen) return state.counts;
	const fallback = state.fallback;
	if (!fallback) return state.counts;
	return { subagents: 0, jobs: fallback.running, queued: fallback.queued, waiting: fallback.waiting };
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

/**
 * Source 3 — the `presence/*.header.json` counts block.
 *
 * Stores the block without touching the event counts. It is consulted only while
 * no channel has spoken (see `countsOf`). All three numbers must parse or the
 * block is ignored whole: a partially read header would mix a fresh count with a
 * stale one.
 */
export function applyPresenceCounts(state: RollupState, payload: unknown): RollupState {
	if (!isRecord(payload)) return state;
	const counts = payload.counts;
	if (!isRecord(counts)) return state;
	const running = asCount(counts.running);
	const queued = asCount(counts.queued);
	const waiting = asCount(counts.waiting);
	if (running === undefined || queued === undefined || waiting === undefined) return state;
	return { ...state, fallback: { running, queued, waiting } };
}

/** True when any source reports work that can still resume the session. */
export function hasPendingWork(state: RollupState): boolean {
	const { subagents, jobs, queued, waiting } = countsOf(state);
	return subagents > 0 || jobs > 0 || queued > 0 || waiting > 0;
}

/**
 * The counts in one line, for the status message: `"2 subagents, 1 job"`.
 * An empty rollup names nothing and returns the empty string, so a caller can
 * never publish a message that says "0 subagents".
 */
export function describeRollup(state: RollupState): string {
	const { subagents, jobs, queued, waiting } = countsOf(state);
	const parts: string[] = [];
	if (subagents > 0) parts.push(subagents === 1 ? "1 subagent" : `${subagents} subagents`);
	if (jobs > 0) parts.push(jobs === 1 ? "1 job" : `${jobs} jobs`);
	if (queued > 0) parts.push(queued === 1 ? "1 queued" : `${queued} queued`);
	if (waiting > 0) parts.push(waiting === 1 ? "1 waiting" : `${waiting} waiting`);
	return parts.join(", ");
}
