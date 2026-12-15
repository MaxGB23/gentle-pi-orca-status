// T2 / S5: the identity-preserving seam. Each case pins one clause of the contract:
// what a decider may change, what it may never change, and how install/dispose
// compose with a later wrapper. Nothing here corrects a status yet; the decider
// in these tests stands in for T4's rule.
import { test } from "node:test";
import assert from "node:assert/strict";
import { installSeam } from "../src/seam.ts";

// A terminal reduces to the one method this package touches. Calls are recorded
// the way the real ProcessTerminal sends them: through the public method.
function makeTerminal() {
  const calls = [];
  const terminal = {
    setProgramStatus(status) {
      calls.push(status);
    },
  };
  return { terminal, calls, original: terminal.setProgramStatus };
}

test("(a) a decider cannot change app", () => {
  const { terminal, calls } = makeTerminal();
  installSeam(terminal, (status) => ({ ...status, app: "not-gentle-shell", state: "working" }));
  terminal.setProgramStatus({ state: "done", app: "gentle-shell", message: "finished" });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].app, "gentle-shell");
  assert.equal(calls[0].state, "working");
});

test("(b) clear passes through untouched and the decider is never called", () => {
  const { terminal, calls } = makeTerminal();
  let decisions = 0;
  installSeam(terminal, (status) => {
    decisions += 1;
    return { ...status, state: "working" };
  });
  const clear = { state: "clear", app: "gentle-shell" };
  terminal.setProgramStatus(clear);
  assert.equal(decisions, 0);
  assert.equal(calls.length, 1);
  assert.equal(calls[0], clear, "clear must reach the original unchanged, not a copy");
});

test("(c) a decider changes state and message and nothing else", () => {
  const { terminal, calls } = makeTerminal();
  // `kind` stands in for "every other field": it must come from the incoming
  // status even when the decision also carries it.
  const incoming = { state: "done", app: "gentle-shell", kind: "permission", message: "finished" };
  installSeam(terminal, () => ({
    state: "working",
    message: "2 subagents",
    app: "not-gentle-shell",
    kind: "question",
  }));
  terminal.setProgramStatus(incoming);
  assert.deepEqual(calls[0], {
    state: "working",
    app: "gentle-shell",
    kind: "permission",
    message: "2 subagents",
  });
  assert.deepEqual(
    incoming,
    { state: "done", app: "gentle-shell", kind: "permission", message: "finished" },
    "the incoming status object must not be mutated",
  );
});

test("(d) disposing restores the original function", () => {
  const { terminal, original } = makeTerminal();
  const dispose = installSeam(terminal, () => undefined);
  assert.notEqual(terminal.setProgramStatus, original);
  dispose();
  assert.equal(terminal.setProgramStatus, original);
});

test("(e) disposing leaves a later wrapper installed and makes our layer a pass-through", () => {
  const { terminal, calls } = makeTerminal();
  let decisions = 0;
  const dispose = installSeam(terminal, () => {
    decisions += 1;
    return undefined;
  });
  const ours = terminal.setProgramStatus;
  const later = (status) => ours(status);
  terminal.setProgramStatus = later;
  dispose();
  assert.equal(terminal.setProgramStatus, later, "a later wrapper must not be clobbered");
  terminal.setProgramStatus({ state: "done", app: "gentle-shell" });
  assert.equal(decisions, 0, "the disposed layer must not decide");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].app, "gentle-shell");
  assert.equal(terminal.setProgramStatus, later);
});

test("(f) installing twice adds one layer and the second install installs nothing", () => {
  const { terminal, calls, original } = makeTerminal();
  const first = [];
  const second = [];
  const disposeFirst = installSeam(terminal, (status) => {
    first.push(status);
    return undefined;
  });
  const wrapped = terminal.setProgramStatus;
  const disposeSecond = installSeam(terminal, (status) => {
    second.push(status);
    return undefined;
  });
  assert.equal(terminal.setProgramStatus, wrapped, "a second install must not stack a layer");
  // It installed nothing, so it has no disposer to hand back. Storing a no-op would
  // later swallow the real one (JD-A-003).
  assert.equal(disposeSecond, undefined, "a second install returns no disposer");
  terminal.setProgramStatus({ state: "done", app: "gentle-shell" });
  assert.equal(first.length, 1);
  assert.equal(second.length, 0);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].app, "gentle-shell");
  disposeFirst();
  assert.equal(terminal.setProgramStatus, original);
});

test("(g) a terminal without a function setProgramStatus installs nothing and does not throw", () => {
  const terminal = {};
  let dispose;
  assert.doesNotThrow(() => {
    dispose = installSeam(terminal, () => ({ state: "working", message: "2 subagents" }));
  });
  assert.equal(dispose, undefined, "nothing was installed, so there is no disposer to store");
  assert.equal(terminal.setProgramStatus, undefined, "nothing may be installed on such a terminal");
});
