// T2 / S4b: the load-time compatibility check and the installation lifecycle.
// The manifest can only declare the gentle-pi floor; these cases are the loud
// failure the peerDependency cannot provide.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createOrcaStatusExtension } from "../src/index.ts";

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

// Only `on` is touched: recording the handlers is how the tests observe
// registration without reaching into the extension.
function makePi() {
  const handlers = new Map();
  return {
    handlers,
    on(event, handler) {
      const list = handlers.get(event) ?? [];
      list.push(handler);
      handlers.set(event, list);
      return () => {};
    },
  };
}

// pi invokes the widget factory with the live TUI, so the fake does the same and
// keeps the widget calls for the assertions.
function makeCtx({ terminal, mode = "tui", hasUI = true }) {
  const widgets = [];
  const ctx = {
    mode,
    hasUI,
    ui: {
      setWidget(key, content) {
        widgets.push({ key, content });
        return typeof content === "function" ? content({ terminal }, undefined) : undefined;
      },
    },
  };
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
