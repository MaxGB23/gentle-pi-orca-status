// T2 / S4b: the load-time compatibility check and the installation lifecycle.
// The manifest can only declare the gentle-pi floor; these cases are the loud
// failure the peerDependency cannot provide.
import { test } from "node:test";
import assert from "node:assert/strict";
import orcaStatusExtension, { createOrcaStatusExtension } from "../src/index.ts";

const GENTLE_SHELL_ENV = { PI_PROGRAM_STATUS_APP: "gentle-shell" };

function makeTerminal() {
  const calls = [];
  const terminal = {
    setProgramStatus(status) {
      calls.push(status);
    },
  };
  return { terminal, calls, original: terminal.setProgramStatus };
}

// Only `on` and `events` are touched: recording the handlers is how the tests observe
// registration without reaching into the extension.
function makePi() {
  const handlers = new Map();
  const channels = new Map();
  return {
    handlers,
    channels,
    on(event, handler) {
      const list = handlers.get(event) ?? [];
      list.push(handler);
      handlers.set(event, list);
      return () => {};
    },
    events: {
      on(channel, handler) {
        const list = channels.get(channel) ?? [];
        list.push(handler);
        channels.set(channel, list);
        return () => channels.set(channel, (channels.get(channel) ?? []).filter((h) => h !== handler));
      },
      emit(channel, data) {
        for (const handler of channels.get(channel) ?? []) handler(data);
      },
    },
  };
}

// pi invokes the widget factory with the live TUI, so the fake does the same and
// keeps the widget calls for the assertions.
function makeCtx({ terminal, mode = "tui", hasUI = true, sessionId, throwingSessionManager = false }) {
  const widgets = [];
  const ctx = {
    mode,
    hasUI,
    ui: {
      setWidget(key, content) {
        const result = typeof content === "function" ? content({ terminal }, undefined) : undefined;
        widgets.push({ key, content, result });
        return result;
      },
    },
  };
  if (throwingSessionManager) {
    Object.defineProperty(ctx, "sessionManager", {
      get() {
        throw new Error("extension runner is not active");
      },
    });
  } else if (sessionId !== undefined) {
    ctx.sessionManager = { getSessionId: () => sessionId };
  }
  return { ctx, widgets };
}

function start(pi, ctx) {
  const handlers = pi.handlers.get("session_start");
  assert.equal(handlers.length, 1, "exactly one session_start handler");
  handlers[0]({ type: "session_start" }, ctx);
}

function shutdown(pi, ctx) {
  const handlers = pi.handlers.get("session_shutdown");
  assert.equal(handlers.length, 1, "exactly one session_shutdown handler");
  handlers[0]({ type: "session_shutdown" }, ctx);
}

// The revert is debounced by one macrotask so gentle-pi's synchronous
// lower-then-raise pair cannot be mistaken for a drain. Tests that assert on a
// revert must let that tick pass.
function tick(ms = 5) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

test("(h) without PI_PROGRAM_STATUS_APP=gentle-shell nothing registers and one line names gentle-shell", () => {
  const pi = makePi();
  const logs = [];
  createOrcaStatusExtension({ env: {}, log: (line) => logs.push(line) })(pi);
  assert.equal(pi.handlers.size, 0, "nothing may be registered in a non-gentle-shell session");
  assert.equal(logs.length, 1, "exactly one line");
  assert.match(logs[0], /gentle-shell/);
  assert.equal(logs[0].includes("\n"), false, "log receives a single line");
});

test("(i) a gentle-pi child stays silent even when the app id is also missing", () => {
  const pi = makePi();
  const logs = [];
  createOrcaStatusExtension({ env: { GENTLE_PI_AGENTS_CHILD: "1" }, log: (line) => logs.push(line) })(pi);
  assert.equal(pi.handlers.size, 0);
  assert.deepEqual(logs, [], "children are expected and must not log");
});

test("(j) a gentle-shell TUI session installs the seam in front of setProgramStatus", () => {
  const pi = makePi();
  const { terminal, calls, original } = makeTerminal();
  const { ctx, widgets } = makeCtx({ terminal });
  createOrcaStatusExtension({
    env: GENTLE_SHELL_ENV,
    log: () => {
      throw new Error("a gentle-shell session must not log");
    },
  })(pi);
  start(pi, ctx);
  assert.equal(widgets.length, 1);
  assert.equal(widgets[0].key, "gentle-pi-orca-status:seam");
  assert.notEqual(widgets[0].key, "gentle-shell:program-identity", "the key must not collide");
  assert.notEqual(terminal.setProgramStatus, original);
  terminal.setProgramStatus({ state: "done", app: "gentle-shell", message: "finished" });
  assert.equal(calls.length, 1, "the previous function must still be reached");
  assert.equal(calls[0].app, "gentle-shell");
});

test("(k) a non-TUI mode or a context without UI does not call setWidget", () => {
  const cases = [
    { mode: "rpc", hasUI: true },
    { mode: "json", hasUI: true },
    { mode: "tui", hasUI: false },
  ];
  for (const { mode, hasUI } of cases) {
    const pi = makePi();
    const { terminal } = makeTerminal();
    const { ctx, widgets } = makeCtx({ terminal, mode, hasUI });
    createOrcaStatusExtension({ env: GENTLE_SHELL_ENV, log: () => {} })(pi);
    start(pi, ctx);
    assert.equal(widgets.length, 0, `mode=${mode} hasUI=${hasUI}`);
  }
});

test("(l) session_shutdown disposes the seam and clears the widget", () => {
  const pi = makePi();
  const { terminal, calls, original } = makeTerminal();
  const { ctx, widgets } = makeCtx({ terminal });
  createOrcaStatusExtension({ env: GENTLE_SHELL_ENV, log: () => {} })(pi);
  start(pi, ctx);
  assert.notEqual(terminal.setProgramStatus, original);
  shutdown(pi, ctx);
  assert.equal(terminal.setProgramStatus, original, "the seam must be disposed");
  const last = widgets[widgets.length - 1];
  assert.equal(last.key, "gentle-pi-orca-status:seam");
  assert.equal(last.content, undefined, "the widget must be cleared");
  assert.equal(calls.length, 0);
});

// T5: the wired extension, end to end through the fake bus and the fake terminal.
test("(m) a settle while subagents run is published as working, identity intact", () => {
  const pi = makePi();
  const { terminal, calls } = makeTerminal();
  const { ctx } = makeCtx({ terminal });
  createOrcaStatusExtension({ env: GENTLE_SHELL_ENV, log: () => {} })(pi);
  start(pi, ctx);
  pi.events.emit("herdr:busy", { active: true, label: "2 subagents running" });
  terminal.setProgramStatus({ app: "gentle-shell", state: "done", message: "host done" });
  assert.equal(calls.length, 1);
  assert.deepEqual(
    { app: calls[0].app, state: calls[0].state, message: calls[0].message },
    { app: "gentle-shell", state: "working", message: "2 subagents" },
  );
});

test("(n) when the work drains, the host's terminal state is republished through the seam", async () => {
  const pi = makePi();
  const { terminal, calls } = makeTerminal();
  const { ctx } = makeCtx({ terminal });
  createOrcaStatusExtension({ env: GENTLE_SHELL_ENV, log: () => {} })(pi);
  start(pi, ctx);
  pi.events.emit("herdr:busy", { active: true, label: "1 subagent running" });
  terminal.setProgramStatus({ app: "gentle-shell", state: "done", message: "host done" });
  assert.equal(calls[0].state, "working");
  pi.events.emit("herdr:busy", { active: false });
  await tick();
  assert.equal(calls.length, 2, "the revert must publish once");
  assert.deepEqual(
    { app: calls[1].app, state: calls[1].state, message: calls[1].message },
    { app: "gentle-shell", state: "done", message: "host done" },
  );
});

test("(p) after shutdown the bus subscriptions are gone and the status passes through", () => {
  const pi = makePi();
  const { terminal, calls } = makeTerminal();
  const { ctx } = makeCtx({ terminal });
  createOrcaStatusExtension({ env: GENTLE_SHELL_ENV, log: () => {} })(pi);
  start(pi, ctx);
  shutdown(pi, ctx);
  assert.equal(pi.channels.get("herdr:busy").length, 0, "the handler must be unsubscribed");
  pi.events.emit("herdr:busy", { active: true, label: "3 subagents running" });
  terminal.setProgramStatus({ app: "gentle-shell", state: "done", message: "host done" });
  assert.equal(calls[0].state, "done", "a disposed extension decides nothing");
});

// T6 finding, from the real-session harness (tools/session-harness.mjs): pi loads
// the default export and calls it as \`factory(api)\`, discarding whatever it returns.
// A default export that *returns* a factory reads correctly in a text assertion and
// registers nothing in a real session — which is exactly what happened here.
test("(q) the default export is a factory pi can call, not a factory factory", () => {
  const saved = process.env.PI_PROGRAM_STATUS_APP;
  const savedChild = process.env.GENTLE_PI_AGENTS_CHILD;
  process.env.PI_PROGRAM_STATUS_APP = "gentle-shell";
  // The child flag is ambient inside a gentle-shell subagent — the environment this
  // package is developed in. Leaving it set made this suite red there and green in
  // CI, so the one test that pins the shipped export could not run where it matters
  // (J2, both judges).
  delete process.env.GENTLE_PI_AGENTS_CHILD;
  try {
    const pi = makePi();
    orcaStatusExtension(pi);
    assert.deepEqual([...pi.handlers.keys()].sort(), ["session_shutdown", "session_start"]);
  } finally {
    if (saved === undefined) delete process.env.PI_PROGRAM_STATUS_APP;
    else process.env.PI_PROGRAM_STATUS_APP = saved;
    if (savedChild === undefined) delete process.env.GENTLE_PI_AGENTS_CHILD;
    else process.env.GENTLE_PI_AGENTS_CHILD = savedChild;
  }
});

test("(r) a relabel does not turn the row terminal", async () => {
  // gentle-pi relabels with {active:false} immediately followed by {active:true,label}
  // in one synchronous step. Reverting on the first half would publish `done` into a
  // pane that still has subagents running — the defect this package exists to fix.
  const pi = makePi();
  const { terminal, calls } = makeTerminal();
  const { ctx } = makeCtx({ terminal });
  createOrcaStatusExtension({ env: GENTLE_SHELL_ENV, log: () => {} })(pi);
  start(pi, ctx);
  pi.events.emit("herdr:busy", { active: true, label: "2 subagents running" });
  terminal.setProgramStatus({ app: "gentle-shell", state: "done", message: "orchestrator" });
  assert.equal(calls.at(-1).state, "working");
  pi.events.emit("herdr:busy", { active: false });
  pi.events.emit("herdr:busy", { active: true, label: "3 subagents running" });
  await tick();
  assert.equal(calls.length, 1, "a relabel must publish nothing");
  assert.equal(calls.at(-1).state, "working", "the row must stay non-terminal while three run");
});

test("(s) a second session_start resets the session and never reverts a dead one", async () => {
  const pi = makePi();
  const first = makeTerminal();
  const second = makeTerminal();
  createOrcaStatusExtension({ env: GENTLE_SHELL_ENV, log: () => {} })(pi);
  start(pi, makeCtx({ terminal: first.terminal }).ctx);
  pi.events.emit("herdr:busy", { active: true, label: "1 subagent running" });
  first.terminal.setProgramStatus({ app: "gentle-shell", state: "done", message: "session one" });
  assert.equal(first.calls.at(-1).state, "working");

  shutdown(pi, makeCtx({ terminal: first.terminal }).ctx);
  start(pi, makeCtx({ terminal: second.terminal }).ctx);
  assert.equal(pi.channels.get("herdr:busy").length, 1, "exactly one subscription after re-entry");
  assert.equal(pi.channels.get("gentle-ai:jobs-sidebar").length, 1);

  // Nothing pending in session two: a drain must publish nothing at all.
  pi.events.emit("herdr:busy", { active: true, label: "1 subagent running" });
  pi.events.emit("herdr:busy", { active: false });
  await tick();
  assert.equal(second.calls.length, 0, "session two never published, so it has nothing to revert");
});

test("(s2) a re-entry without a shutdown still resets the previous session", async () => {
  // pi can start a new session in the same process without a shutdown first. The
  // shutdown path resets provenance, so this case is the one that proves the
  // session_start reset is load-bearing on its own.
  const pi = makePi();
  const first = makeTerminal();
  const second = makeTerminal();
  createOrcaStatusExtension({ env: GENTLE_SHELL_ENV, log: () => {} })(pi);
  start(pi, makeCtx({ terminal: first.terminal }).ctx);
  pi.events.emit("herdr:busy", { active: true, label: "1 subagent running" });
  first.terminal.setProgramStatus({ app: "gentle-shell", state: "done", message: "session one" });
  assert.equal(first.calls.at(-1).state, "working");

  start(pi, makeCtx({ terminal: second.terminal }).ctx);
  assert.equal(pi.channels.get("herdr:busy").length, 1, "the previous subscription must be gone");

  pi.events.emit("herdr:busy", { active: true, label: "1 subagent running" });
  pi.events.emit("herdr:busy", { active: false });
  await tick();
  assert.equal(second.calls.length, 0, "session two must not revert session one's correction");
});

test("(o) a session where no channel ever speaks invents no work", () => {
  // Owner report, 2026-12-15: after /resume, a session whose row had no bus
  // events showed "working - 1 job" forever, because a once-read presence
  // snapshot was treated as pending work that nothing could ever clear. The
  // source is gone; this pins that an eventless session stays at the host state.
  const pi = makePi();
  const { terminal, calls } = makeTerminal();
  const { ctx } = makeCtx({ terminal });
  createOrcaStatusExtension({ env: GENTLE_SHELL_ENV, log: () => {} })(pi);
  start(pi, ctx);
  terminal.setProgramStatus({ app: "gentle-shell", state: "idle", message: "" });
  terminal.setProgramStatus({ app: "gentle-shell", state: "done", message: "host done" });
  terminal.setProgramStatus({ app: "gentle-shell", state: "idle", message: "" });
  assert.deepEqual(calls.map((c) => c.state), ["idle", "done", "idle"], "nothing was corrected without a channel");
});

// J3 attack round (jd-judge-a/b): each case pins one finding that was proven real.

test("(t) shutdown while a correction is live hands the row back to the host", () => {
  // JD-B-001, CRITICAL: /reload dropped the provenance without republishing, so the
  // row stayed at working while the work drained.
  const pi = makePi();
  const { terminal, calls } = makeTerminal();
  const { ctx } = makeCtx({ terminal });
  createOrcaStatusExtension({ env: GENTLE_SHELL_ENV, log: () => {} })(pi);
  start(pi, ctx);
  pi.events.emit("herdr:busy", { active: true, label: "1 subagent running" });
  terminal.setProgramStatus({ app: "gentle-shell", state: "done", message: "host done" });
  assert.equal(calls.at(-1).state, "working");
  shutdown(pi, ctx);
  assert.equal(calls.at(-1).state, "done", "leaving the session must not strand the row at working");
});

test("(u) the host disposing the widget releases the row and drops the session state", () => {
  // JD-B-002: pi disposes the widget at the start of a reload, with no shutdown.
  const pi = makePi();
  const { terminal, calls } = makeTerminal();
  const { ctx, widgets } = makeCtx({ terminal });
  createOrcaStatusExtension({ env: GENTLE_SHELL_ENV, log: () => {} })(pi);
  start(pi, ctx);
  pi.events.emit("herdr:busy", { active: true, label: "1 subagent running" });
  terminal.setProgramStatus({ app: "gentle-shell", state: "done", message: "host done" });
  assert.equal(calls.at(-1).state, "working");
  widgets.at(-1).result.dispose();
  assert.equal(calls.at(-1).state, "done", "dispose releases the correction");
  terminal.setProgramStatus({ app: "gentle-shell", state: "idle", message: "newer" });
  pi.events.emit("herdr:busy", { active: false });
  return tick().then(() => {
    assert.equal(calls.at(-1).state, "idle", "a stale revert must not overwrite a newer host status");
  });
});

test("(v) a host clear drops the provenance, so a later drain reverts nothing", () => {
  // JD-A-001: clear bypasses the decider, so the rule must still forget.
  const pi = makePi();
  const { terminal, calls } = makeTerminal();
  const { ctx } = makeCtx({ terminal });
  createOrcaStatusExtension({ env: GENTLE_SHELL_ENV, log: () => {} })(pi);
  start(pi, ctx);
  pi.events.emit("herdr:busy", { active: true, label: "1 subagent running" });
  terminal.setProgramStatus({ app: "gentle-shell", state: "done", message: "host done" });
  assert.equal(calls.at(-1).state, "working");
  terminal.setProgramStatus({ app: "gentle-shell", state: "clear" });
  pi.events.emit("herdr:busy", { active: false });
  return tick().then(() => {
    assert.equal(calls.at(-1).state, "clear", "nothing may be republished over a cleared row");
  });
});

test("(w) a raise arriving after the host settled corrects the row by itself", () => {
  // JD-A-002: the correction used to exist only at host-publish time.
  const pi = makePi();
  const { terminal, calls } = makeTerminal();
  const { ctx } = makeCtx({ terminal });
  createOrcaStatusExtension({ env: GENTLE_SHELL_ENV, log: () => {} })(pi);
  start(pi, ctx);
  terminal.setProgramStatus({ app: "gentle-shell", state: "done", message: "host done" });
  assert.equal(calls.at(-1).state, "done");
  pi.events.emit("herdr:busy", { active: true, label: "1 subagent running" });
  return tick()
    .then(() => {
      assert.equal(calls.at(-1).state, "working", "a late raise must correct a terminal row");
      assert.equal(calls.at(-1).message, "1 subagent");
      pi.events.emit("herdr:busy", { active: false });
      return tick();
    })
    .then(() => {
      assert.equal(calls.at(-1).state, "done", "and the revert still works afterwards");
    });
});

test("(x) a bus that refuses the second channel still leaves the first one usable", () => {
  // JD-B-003: a throw on the second subscribe used to leak the first handler.
  const pi = makePi();
  const realOn = pi.events.on.bind(pi.events);
  pi.events.on = (channel, handler) => {
    if (channel === "gentle-ai:jobs-sidebar") throw new Error("this channel refuses");
    return realOn(channel, handler);
  };
  const { terminal, calls } = makeTerminal();
  const { ctx, widgets } = makeCtx({ terminal });
  createOrcaStatusExtension({ env: GENTLE_SHELL_ENV, log: () => {} })(pi);
  start(pi, ctx);
  assert.equal(widgets.length, 1, "the seam must still be installed");
  pi.events.emit("herdr:busy", { active: true, label: "1 subagent running" });
  terminal.setProgramStatus({ app: "gentle-shell", state: "done", message: "x" });
  assert.equal(calls.at(-1).state, "working", "the channel that did subscribe must still work");
});

test("(y) a shutdown right after a drain cancels the pending revert", () => {
  // JD-B-006: deleting the timer clear or the coalescing guard left the suite green.
  const pi = makePi();
  const { terminal, calls } = makeTerminal();
  const { ctx } = makeCtx({ terminal });
  createOrcaStatusExtension({ env: GENTLE_SHELL_ENV, log: () => {} })(pi);
  start(pi, ctx);
  pi.events.emit("herdr:busy", { active: true, label: "1 subagent running" });
  terminal.setProgramStatus({ app: "gentle-shell", state: "done", message: "host done" });
  pi.events.emit("herdr:busy", { active: false });
  const before = calls.length;
  shutdown(pi, ctx);
  return tick().then(() => {
    assert.equal(calls.length, before + 1, "the shutdown release publishes once and the timer never fires");
    assert.equal(calls.at(-1).state, "done");
  });
});

test("(z) a shutdown before any start does nothing and does not throw", () => {
  const pi = makePi();
  const { terminal, calls } = makeTerminal();
  const { ctx } = makeCtx({ terminal });
  createOrcaStatusExtension({ env: GENTLE_SHELL_ENV, log: () => {} })(pi);
  assert.doesNotThrow(() => shutdown(pi, ctx));
  assert.equal(calls.length, 0);
});

// T1 / S1: counts stay in the working message while work is pending, host
// working payload restored on drain.
test("(aa) a host working published mid-turn carries the counts and restores the host message on drain", async () => {
  const pi = makePi();
  const { terminal, calls } = makeTerminal();
  const { ctx } = makeCtx({ terminal });
  createOrcaStatusExtension({ env: GENTLE_SHELL_ENV, log: () => {} })(pi);
  start(pi, ctx);
  pi.events.emit("herdr:busy", { active: true, label: "2 subagents running" });
  terminal.setProgramStatus({ app: "gentle-shell", state: "working", message: "orchestrator" });
  assert.equal(calls.length, 1);
  assert.deepEqual(
    { app: calls[0].app, state: calls[0].state, message: calls[0].message },
    { app: "gentle-shell", state: "working", message: "2 subagents" },
  );
  pi.events.emit("herdr:busy", { active: false });
  await tick();
  assert.equal(calls.length, 2, "the drain must republish the host working status once");
  assert.deepEqual(
    { app: calls[1].app, state: calls[1].state, message: calls[1].message },
    { app: "gentle-shell", state: "working", message: "orchestrator" },
  );
});

// T1 / S1: shutdown disarms only the session its context identifies.
test("(ab) a stale shutdown with an older session id leaves the newer seam and widget intact", () => {
  const pi = makePi();
  const first = makeTerminal();
  const second = makeTerminal();
  createOrcaStatusExtension({ env: GENTLE_SHELL_ENV, log: () => {} })(pi);
  start(pi, makeCtx({ terminal: first.terminal, sessionId: "s1" }).ctx);
  const { ctx: secondCtx, widgets: secondWidgets } = makeCtx({ terminal: second.terminal, sessionId: "s2" });
  start(pi, secondCtx);
  const stale = makeCtx({ terminal: second.terminal, sessionId: "s1" });
  shutdown(pi, stale.ctx);
  assert.notEqual(second.terminal.setProgramStatus, second.original, "the newer seam must survive");
  assert.equal(secondWidgets.length, 1, "the newer session widget must survive");
  assert.equal(stale.widgets.length, 0, "the stale shutdown context must not clear a widget");
  pi.events.emit("herdr:busy", { active: true, label: "2 subagents running" });
  second.terminal.setProgramStatus({ app: "gentle-shell", state: "done", message: "host done" });
  assert.equal(second.calls.at(-1).state, "working", "the newer session still corrects host status");
});

test("(ac) a shutdown with the matching session id resets and clears the widget", () => {
  const pi = makePi();
  const { terminal, calls, original } = makeTerminal();
  const { ctx, widgets } = makeCtx({ terminal, sessionId: "s1" });
  createOrcaStatusExtension({ env: GENTLE_SHELL_ENV, log: () => {} })(pi);
  start(pi, ctx);
  pi.events.emit("herdr:busy", { active: true, label: "1 subagent running" });
  terminal.setProgramStatus({ app: "gentle-shell", state: "done", message: "host done" });
  assert.equal(calls.at(-1).state, "working");
  shutdown(pi, ctx);
  assert.equal(terminal.setProgramStatus, original, "the seam must be disposed");
  assert.equal(widgets.at(-1).content, undefined, "the widget must be cleared");
  assert.equal(calls.at(-1).state, "done", "the row is handed back to the host");
});

test("(ad) a start with no readable id clears the record so an identity-less shutdown resets", () => {
  const pi = makePi();
  const first = makeTerminal();
  const second = makeTerminal();
  createOrcaStatusExtension({ env: GENTLE_SHELL_ENV, log: () => {} })(pi);
  start(pi, makeCtx({ terminal: first.terminal, sessionId: "s1" }).ctx);
  const { ctx: secondCtx, widgets: secondWidgets } = makeCtx({ terminal: second.terminal });
  start(pi, secondCtx);
  shutdown(pi, secondCtx);
  assert.equal(second.terminal.setProgramStatus, second.original, "identity-less shutdown resets as today");
  assert.equal(secondWidgets.at(-1).content, undefined, "and clears the widget");
});

test("(ae) a shutdown whose id cannot be read after an identified start is ignored", () => {
  const pi = makePi();
  const { terminal, calls, original } = makeTerminal();
  const { ctx } = makeCtx({ terminal, sessionId: "s1" });
  createOrcaStatusExtension({ env: GENTLE_SHELL_ENV, log: () => {} })(pi);
  start(pi, ctx);
  const unreadable = makeCtx({ terminal });
  shutdown(pi, unreadable.ctx);
  assert.notEqual(terminal.setProgramStatus, original, "an unreadable shutdown must not disarm");
  assert.equal(unreadable.widgets.length, 0, "and must not clear the widget");
  pi.events.emit("herdr:busy", { active: true, label: "1 subagent running" });
  terminal.setProgramStatus({ app: "gentle-shell", state: "done", message: "host done" });
  assert.equal(calls.at(-1).state, "working");
});

test("(af) a throwing sessionManager getter never escapes either handler", () => {
  const pi = makePi();
  const first = makeTerminal();
  const { ctx } = makeCtx({ terminal: first.terminal, sessionId: "s1" });
  createOrcaStatusExtension({ env: GENTLE_SHELL_ENV, log: () => {} })(pi);
  start(pi, ctx);
  const throwing = makeCtx({ terminal: first.terminal, throwingSessionManager: true });
  assert.doesNotThrow(() => shutdown(pi, throwing.ctx));
  assert.notEqual(first.terminal.setProgramStatus, first.original, "the recorded session keeps its seam");
  assert.equal(throwing.widgets.length, 0, "an unreadable id must not clear the widget");

  const pi2 = makePi();
  const second = makeTerminal();
  createOrcaStatusExtension({ env: GENTLE_SHELL_ENV, log: () => {} })(pi2);
  const throwingStart = makeCtx({ terminal: second.terminal, throwingSessionManager: true });
  assert.doesNotThrow(() => start(pi2, throwingStart.ctx));
  assert.notEqual(second.terminal.setProgramStatus, second.original, "a start still installs the seam");
  const identityless = makeCtx({ terminal: second.terminal });
  assert.doesNotThrow(() => shutdown(pi2, identityless.ctx));
  assert.equal(second.terminal.setProgramStatus, second.original, "identity-less shutdown resets as today");
  assert.equal(identityless.widgets.at(-1).content, undefined, "and clears the widget");
});

test("(ag) a stale widget dispose after a newer start leaves the newer seam and widget intact", () => {
  const pi = makePi();
  const first = makeTerminal();
  const second = makeTerminal();
  createOrcaStatusExtension({ env: GENTLE_SHELL_ENV, log: () => {} })(pi);
  const { ctx: firstCtx, widgets: firstWidgets } = makeCtx({ terminal: first.terminal, sessionId: "s1" });
  start(pi, firstCtx);
  const { ctx: secondCtx, widgets: secondWidgets } = makeCtx({ terminal: second.terminal, sessionId: "s2" });
  start(pi, secondCtx);
  firstWidgets.at(-1).result.dispose();
  assert.notEqual(second.terminal.setProgramStatus, second.original, "the newer seam must survive");
  assert.equal(secondWidgets.length, 1, "the newer widget must not be cleared");
  pi.events.emit("herdr:busy", { active: true, label: "1 subagent running" });
  second.terminal.setProgramStatus({ app: "gentle-shell", state: "done", message: "host done" });
  assert.equal(second.calls.at(-1).state, "working", "the newer session still corrects host status");
});

// Mirrors gentle-pi/extensions/gentle-program-identity.ts: stamps `app` on the way to the
// terminal, replays the terminal's cached status at install, and replays its latest on dispose
// only while it is still outermost.
function identityExtension(pi) {
  let dispose;
  pi.on("session_start", (_event, ctx) => {
    dispose?.();
    dispose = undefined;
    if (ctx.mode !== "tui" || !ctx.hasUI) return;
    ctx.ui.setWidget("gentle-shell:program-identity", (tui) => {
      const terminal = tui.terminal;
      const original = terminal.setProgramStatus;
      let active = true;
      let latest;
      const wrapped = (status) => {
        if (!active) return original.call(terminal, status);
        latest = { ...status };
        original.call(terminal, status.state === "clear" ? status : { ...status, app: "gentle-shell" });
      };
      terminal.setProgramStatus = wrapped;
      const cached = terminal.programStatus;
      if (cached && typeof cached === "object" && "state" in cached && typeof cached.state === "string") {
        wrapped(cached);
      }
      const cleanup = () => {
        if (!active) return;
        active = false;
        if (terminal.setProgramStatus !== wrapped) return;
        terminal.setProgramStatus = original;
        if (latest) original.call(terminal, latest);
      };
      dispose = cleanup;
      return { render: () => [], invalidate() {}, dispose: cleanup };
    });
  });
  pi.on("session_shutdown", (_event, ctx) => {
    const cleanup = dispose;
    dispose = undefined;
    cleanup?.();
    if (cleanup && ctx.mode === "tui" && ctx.hasUI) ctx.ui.setWidget("gentle-shell:program-identity", undefined);
  });
}

test("(ah) a reload hands the host row back with gentle-shell identity in both wrapper orders", () => {
  for (const order of [["orca", "identity"], ["identity", "orca"]]) {
    const calls = [];
    const terminal = {
      programStatus: undefined,
      setProgramStatus(status) {
        calls.push(status);
        terminal.programStatus = status.state === "clear" ? undefined : status;
      },
    };
    const widgets = new Map();
    const makeReloadCtx = () => ({
      mode: "tui",
      hasUI: true,
      sessionManager: { getSessionId: () => "s1" },
      ui: {
        setWidget(key, content) {
          const existing = widgets.get(key);
          if (existing?.dispose) existing.dispose();
          if (content === undefined) {
            widgets.delete(key);
            return;
          }
          const component = typeof content === "function" ? content({ terminal }, undefined) : content;
          widgets.set(key, component);
          return component;
        },
      },
    });
    const spawn = () => {
      const pi = makePi();
      for (const name of order) {
        if (name === "orca") createOrcaStatusExtension({ env: GENTLE_SHELL_ENV, log: () => {} })(pi);
        else identityExtension(pi);
      }
      return pi;
    };
    const emitSession = (pi, ctx, event) => {
      for (const handler of pi.handlers.get(event) ?? []) handler({ type: event }, ctx);
    };

    let pi = spawn();
    let ctx = makeReloadCtx();
    emitSession(pi, ctx, "session_start");
    pi.events.emit("herdr:busy", { active: true, label: "2 subagents running" });
    terminal.setProgramStatus({ app: "pi", state: "done", message: "host done" });
    assert.deepEqual(
      { app: terminal.programStatus.app, state: terminal.programStatus.state, message: terminal.programStatus.message },
      { app: "gentle-shell", state: "working", message: "2 subagents" },
      `${order.join(",")}: the correction reaches the terminal with gentle-shell identity`,
    );

    const beforeReload = calls.length;
    for (const component of [...widgets.values()]) component.dispose?.();
    widgets.clear();
    emitSession(pi, ctx, "session_shutdown");
    pi = spawn();
    ctx = makeReloadCtx();
    emitSession(pi, ctx, "session_start");

    const afterReload = calls.slice(beforeReload);
    assert.ok(afterReload.length > 0, `${order.join(",")}: the reload emits statuses`);
    for (const status of afterReload) {
      assert.equal(status.app, "gentle-shell", `${order.join(",")}: every reload emit keeps gentle-shell identity`);
    }
    assert.deepEqual(
      { app: terminal.programStatus.app, state: terminal.programStatus.state, message: terminal.programStatus.message },
      { app: "gentle-shell", state: "done", message: "host done" },
      `${order.join(",")}: after reload the cache is the host status`,
    );

    pi.events.emit("herdr:busy", { active: true, label: "2 subagents running" });
    terminal.setProgramStatus({ app: "pi", state: "done", message: "host done" });
    assert.equal(terminal.programStatus.state, "working", `${order.join(",")}: pending work corrects again`);
    assert.equal(terminal.programStatus.message, "2 subagents");
    assert.equal(terminal.programStatus.app, "gentle-shell");
  }
});
