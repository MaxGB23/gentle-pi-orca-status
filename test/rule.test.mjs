// T4 / S7 and S7b: the settle rule and the revert rule.
// Every case pins one clause: which states may be corrected, which values the
// correction may change, and the four guards that decide whether a revert may
// ever fire. The publisher is injected, so a revert is observable without a
// terminal and without the seam.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EMPTY_ROLLUP, applyHerdrBusy, applyJobsSnapshot } from "../src/rollup.ts";
import { createBusyRule } from "../src/rule.ts";

// A host status as pi would publish it: identity-bearing, never ours to invent.
function hostStatus(state, extra = {}) {
  return { app: "gentle-shell", state, message: `host says ${state}`, ...extra };
}

const busy = applyJobsSnapshot(applyHerdrBusy(EMPTY_ROLLUP, { active: true, label: "2 subagents running" }), {
  sessionId: "s1",
  snapshot: { jobs: [{ id: "j1", label: "build", kind: "command", startedAt: 1 }] },
});

function harness(initial = busy) {
  let rollup = initial;
  const published = [];
  const rule = createBusyRule({ rollup: () => rollup, publish: (status) => published.push(status) });
  return {
    rule,
    published,
    setRollup(next) {
      rollup = next;
    },
  };
}

test("a terminal state with pending work is published as working", () => {
  const { rule } = harness();
  const outgoing = rule.decide(hostStatus("done"));
  assert.equal(outgoing.state, "working");
  assert.equal(outgoing.message, "2 subagents, 1 job");
  assert.equal(outgoing.app, "gentle-shell", "identity comes from the host, never from the rule");
});

test("idle is corrected exactly like done", () => {
  const { rule } = harness();
  assert.equal(rule.decide(hostStatus("idle")).state, "working");
});

test("a terminal state with nothing pending passes through untouched", () => {
  const { rule } = harness(EMPTY_ROLLUP);
  assert.equal(rule.decide(hostStatus("done")), undefined);
});

test("non-terminal states are never corrected, error included", () => {
  const { rule } = harness();
  for (const state of ["working", "blocked", "error", "clear"]) {
    assert.equal(rule.decide(hostStatus(state)), undefined, `${state} must pass through`);
  }
});

test("back pressure: only one counter needs to be pending", () => {
  const { rule } = harness(applyHerdrBusy(EMPTY_ROLLUP, { active: true, label: "1 subagent running" }));
  assert.equal(rule.decide(hostStatus("done")).message, "1 subagent");
});

test("the host status is never mutated by the correction", () => {
  const { rule } = harness();
  const incoming = hostStatus("done");
  const snapshot = structuredClone(incoming);
  rule.decide(incoming);
  assert.deepEqual(incoming, snapshot);
});

test("when the rollup empties, the last honest terminal state is republished", () => {
  const { rule, published, setRollup } = harness();
  rule.decide(hostStatus("done"));
  setRollup(EMPTY_ROLLUP);
  rule.reconcile();
  assert.equal(published.length, 1);
  assert.equal(published[0].state, "done");
  assert.equal(published[0].message, "host says done", "the host's own message is restored");
  assert.equal(published[0].app, "gentle-shell", "guard 3: identity survives the revert");
});

test("guard 1: a newer host status clears the provenance, even an identical one", () => {
  const { rule, published, setRollup } = harness();
  const corrected = rule.decide(hostStatus("done"));
  // The host publishes the very same payload we would have published ourselves;
  // value equality says "ours", provenance says "the host spoke last".
  rule.decide({ ...corrected });
  setRollup(EMPTY_ROLLUP);
  rule.reconcile();
  assert.equal(published.length, 0, "a host status that simply looks like ours still wins");
});

test("guard 1: a host working state after our correction also clears it", () => {
  const { rule, published, setRollup } = harness();
  rule.decide(hostStatus("done"));
  rule.decide(hostStatus("working"));
  setRollup(EMPTY_ROLLUP);
  rule.reconcile();
  assert.equal(published.length, 0);
});

test("guard 2: a genuine error is never corrected and never reverted", () => {
  const { rule, published, setRollup } = harness();
  assert.equal(rule.decide(hostStatus("error")), undefined);
  setRollup(EMPTY_ROLLUP);
  rule.reconcile();
  assert.equal(published.length, 0, "error is the host's truth and stays published");
});

test("guard 4: no revert when the terminal state was never corrected", () => {
  const { rule, published, setRollup } = harness(EMPTY_ROLLUP);
  rule.decide(hostStatus("done"));
  setRollup(EMPTY_ROLLUP);
  rule.reconcile();
  assert.equal(published.length, 0);
});

test("reconcile is idempotent and stays silent while work is pending", () => {
  const { rule, published, setRollup } = harness();
  rule.decide(hostStatus("done"));
  rule.reconcile();
  assert.equal(published.length, 0, "still busy, nothing to do");
  setRollup(EMPTY_ROLLUP);
  rule.reconcile();
  rule.reconcile();
  assert.equal(published.length, 1, "a second reconcile must not republish");
});

test("the cycle can run again after a revert", () => {
  const { rule, published, setRollup } = harness();
  rule.decide(hostStatus("done"));
  setRollup(EMPTY_ROLLUP);
  rule.reconcile();
  setRollup(busy);
  assert.equal(rule.decide(hostStatus("done")).state, "working");
  setRollup(EMPTY_ROLLUP);
  rule.reconcile();
  assert.deepEqual(
    published.map((status) => status.state),
    ["done", "done"],
  );
});

test("the revert survives a publisher that re-enters decide, as the real seam does", () => {
  // In production `publish` is the seam-wrapped terminal method, so it calls
  // `decide` synchronously inside the revert. If the rollup became busy again at
  // that exact moment, a lazy implementation would clear the fresh provenance on
  // return and leave the row at `working` forever.
  let rollup = busy;
  const published = [];
  let rule;
  rule = createBusyRule({
    rollup: () => rollup,
    publish: (status) => {
      published.push(status);
      rollup = busy; // work started while the reverted status was being sent
      rule.decide(status); // the seam runs its decision again
    },
  });

  rule.decide(hostStatus("done"));
  rollup = EMPTY_ROLLUP;
  rule.reconcile();
  assert.equal(published.length, 1);

  rollup = EMPTY_ROLLUP;
  rule.reconcile();
  assert.equal(published.length, 2, "the correction made during the publish is still revertible");
  assert.equal(published[1].state, "done");
});

test("reset forgets the correction, so a new session never reverts a dead one", () => {
  // J2, both judges: the provenance memory used to survive session boundaries, so
  // a later session could publish the previous one's terminal state unprompted.
  const { rule, published, setRollup } = harness();
  rule.decide(hostStatus("done"));
  rule.reset();
  setRollup(EMPTY_ROLLUP);
  rule.reconcile();
  assert.equal(published.length, 0, "provenance must not cross a session boundary");
});
