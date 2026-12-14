// T3 / S6: the busy rollup, after the J2 correction round.
// Each case pins one clause: what a payload may set, what a malformed payload
// must be unable to change, and — the clause both judges landed on — that the
// presence file is a *fallback*, ignored the moment a channel speaks.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  EMPTY_ROLLUP,
  applyHerdrBusy,
  applyJobsSnapshot,
  applyPresenceCounts,
  countsOf,
  describeRollup,
  hasPendingWork,
} from "../src/rollup.ts";

// Source 1 payloads, as `lib/herdr-busy.ts` emits them: edge-triggered, the count
// lives inside the label (`herdrBusyLabel`: "N subagent(s) running").
const herdr2 = { active: true, label: "2 subagents running" };
const herdr1 = { active: true, label: "1 subagent running" };
const herdrOff = { active: false };

// Source 2 payload, as `gentle-ai:jobs-sidebar` emits it: a running entry has no
// `status` field at all; only finished entries carry `status`, `endedAt`, `exitCode`.
const jobsOneRunning = {
  sessionId: "s1",
  snapshot: {
    jobs: [
      { id: "j1", label: "CI wait", kind: "command", startedAt: 1 },
      { id: "j2", label: "build", kind: "command", startedAt: 0, status: "done", endedAt: 5, exitCode: 0 },
    ],
  },
};
const jobsAllFinished = {
  sessionId: "s1",
  snapshot: { jobs: [{ id: "j2", label: "build", kind: "command", startedAt: 0, status: "done", endedAt: 5, exitCode: 0 }] },
};

// Source 3 payload, the `presence/*.header.json` counts block.
const presence = { counts: { running: 2, queued: 1, waiting: 3, finished: 4 } };

test("an empty rollup claims no work and names nothing", () => {
  assert.deepEqual(countsOf(EMPTY_ROLLUP), { subagents: 0, jobs: 0, queued: 0, waiting: 0 });
  assert.equal(hasPendingWork(EMPTY_ROLLUP), false);
  assert.equal(describeRollup(EMPTY_ROLLUP), "");
});

test("source 1 reads the count out of the label", () => {
  const two = applyHerdrBusy(EMPTY_ROLLUP, herdr2);
  assert.equal(two.counts.subagents, 2);
  assert.equal(describeRollup(two), "2 subagents");
  const one = applyHerdrBusy(EMPTY_ROLLUP, herdr1);
  assert.equal(one.counts.subagents, 1);
  assert.equal(describeRollup(one), "1 subagent");
});

test("source 1 lowering clears the subagent count", () => {
  const two = applyHerdrBusy(EMPTY_ROLLUP, herdr2);
  const off = applyHerdrBusy(two, herdrOff);
  assert.equal(off.counts.subagents, 0);
  assert.equal(hasPendingWork(off), false);
});

test("source 1 says active but the count is unreadable: it is still one", () => {
  // `active: true` is the emitter's own claim that something runs; the label is
  // decoration. Refusing the label must not turn a busy pane idle.
  assert.equal(applyHerdrBusy(EMPTY_ROLLUP, { active: true }).counts.subagents, 1);
  assert.equal(applyHerdrBusy(EMPTY_ROLLUP, { active: true, label: "later" }).counts.subagents, 1);
});

test("a malformed source 1 payload changes nothing", () => {
  // gentle-pi's own convention in `herdr-busy.ts`: malformed input is a no-op,
  // never a throw and never a guessed count.
  const base = applyHerdrBusy(EMPTY_ROLLUP, herdr1);
  for (const bad of [null, undefined, "2 subagents running", 7, [], {}, { active: "true", label: "2 subagents running" }]) {
    const after = applyHerdrBusy(base, bad);
    assert.equal(after.counts.subagents, 1, `payload ${JSON.stringify(bad)} must not change the count`);
  }
});

test("source 2 counts the entries that carry no status", () => {
  const one = applyJobsSnapshot(EMPTY_ROLLUP, jobsOneRunning);
  assert.equal(one.counts.jobs, 1);
  assert.equal(describeRollup(one), "1 job");
  const none = applyJobsSnapshot(EMPTY_ROLLUP, jobsAllFinished);
  assert.equal(none.counts.jobs, 0);
  assert.equal(hasPendingWork(none), false);
});

test("an empty jobs array is authoritative, a malformed snapshot is not", () => {
  // An empty list is the registry saying "nothing running"; it must clear the
  // count. A malformed snapshot says nothing at all, so it keeps the last truth.
  const one = applyJobsSnapshot(EMPTY_ROLLUP, jobsOneRunning);
  const cleared = applyJobsSnapshot(one, { sessionId: "s1", snapshot: { jobs: [] } });
  assert.equal(cleared.counts.jobs, 0);
  for (const bad of [null, {}, { snapshot: {} }, { snapshot: { jobs: "none" } }, { snapshot: { jobs: [null] } }]) {
    assert.equal(applyJobsSnapshot(one, bad).counts.jobs, 1, `payload ${JSON.stringify(bad)} must not change the count`);
  }
});

test("source 3 is a fallback: it speaks only while no channel has", () => {
  const state = applyPresenceCounts(EMPTY_ROLLUP, presence);
  assert.deepEqual(state.counts, EMPTY_ROLLUP.counts, "the fallback never edits the event counts");
  assert.deepEqual(countsOf(state), { subagents: 0, jobs: 2, queued: 1, waiting: 3 });
  assert.equal(hasPendingWork(state), true);
});

test("once a channel speaks, the fallback is ignored entirely", () => {
  // The CRITICAL both judges found: a presence count read at session start used
  // to stay in the rollup forever, so a transient `queued: 1` pinned the row at
  // `working` and made the S7b revert unreachable. It must not merely lose to a
  // fresher channel: it must stop being consulted at all.
  const withFallback = applyPresenceCounts(EMPTY_ROLLUP, presence);
  const afterJobs = applyJobsSnapshot(withFallback, jobsAllFinished);
  assert.deepEqual(countsOf(afterJobs), { subagents: 0, jobs: 0, queued: 0, waiting: 0 });
  assert.equal(hasPendingWork(afterJobs), false, "a drained session with a stale file must read as drained");

  const afterHerdr = applyHerdrBusy(withFallback, herdrOff);
  assert.equal(hasPendingWork(afterHerdr), false, "the fallback's queued/waiting must not outlive a live channel");
});

test("the fallback still answers when no channel ever speaks", () => {
  // The documented limitation (S7b scope): file-only homes have no revert event.
  // What they must not have is a silent zero.
  const state = applyPresenceCounts(EMPTY_ROLLUP, presence);
  assert.equal(describeRollup(state), "2 jobs, 1 queued, 3 waiting");
  assert.equal(applyPresenceCounts(state, null).fallback?.queued, 1, "a malformed header leaves the last fallback");
});

test("a malformed source 3 payload changes nothing", () => {
  // One defect per payload on purpose: a single object holding a negative, a
  // fraction and a string would only prove that the first one is rejected.
  const base = applyPresenceCounts(EMPTY_ROLLUP, presence);
  const malformed = [
    null,
    {},
    { counts: null },
    { counts: { running: -1, queued: 1, waiting: 3 } },
    { counts: { running: 2, queued: 1.5, waiting: 3 } },
    { counts: { running: 2, queued: 1, waiting: "3" } },
    { counts: { running: 2, queued: 1 } },
  ];
  for (const payload of malformed) {
    const after = applyPresenceCounts(base, payload);
    const label = JSON.stringify(payload);
    assert.deepEqual(countsOf(after), countsOf(base), `payload ${label} must not change the fallback`);
  }
});

test("the event sources add up in one message", () => {
  const state = applyPresenceCounts(applyJobsSnapshot(applyHerdrBusy(EMPTY_ROLLUP, herdr2), jobsOneRunning), presence);
  assert.equal(describeRollup(state), "2 subagents, 1 job", "with channels live, the file contributes nothing");
  assert.equal(hasPendingWork(state), true);
});

test("every counter alone is enough to be pending", () => {
  for (const key of ["subagents", "jobs", "queued", "waiting"]) {
    const state = {
      counts: { subagents: 0, jobs: 0, queued: 0, waiting: 0, [key]: 1 },
      herdrSeen: false,
      jobsSeen: false,
      fallback: undefined,
    };
    assert.equal(hasPendingWork(state), true, `${key} alone must count as pending work`);
  }
});

test("reducers never mutate the state they are given", () => {
  const base = applyHerdrBusy(EMPTY_ROLLUP, herdr2);
  const snapshot = structuredClone(base);
  applyJobsSnapshot(base, jobsOneRunning);
  applyPresenceCounts(base, presence);
  applyHerdrBusy(base, herdrOff);
  assert.deepEqual(base, snapshot, "a reducer must return a new state, never edit the old one");
});

test("a payload that changes nothing returns the state it was given", () => {
  // Callers detect a change by reference, so a duplicate event must not allocate
  // a new state and wake a reconciler for nothing.
  const once = applyHerdrBusy(EMPTY_ROLLUP, herdr2);
  assert.equal(applyHerdrBusy(once, herdr2), once);
  const jobs = applyJobsSnapshot(EMPTY_ROLLUP, jobsOneRunning);
  assert.equal(applyJobsSnapshot(jobs, jobsOneRunning), jobs);
});
