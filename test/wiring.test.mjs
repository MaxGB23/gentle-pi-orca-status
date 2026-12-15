// T5 / S6 and S8: the two bus subscriptions.
// A bus handler runs on somebody else's turn path: it may not throw, may not
// guess, and may not keep a subscription alive after shutdown. The harness here
// is a fake bus that records handlers, so both the wiring and the rails are
// observable without pi.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EMPTY_ROLLUP } from "../src/rollup.ts";
import { subscribeBusySources } from "../src/wiring.ts";

const HERDR = "herdr:busy";
const JOBS = "gentle-ai:jobs-sidebar";

function makeBus() {
  const handlers = new Map();
  const unsubscribed = [];
  return {
    handlers,
    unsubscribed,
    on(channel, handler) {
      if (!handlers.has(channel)) handlers.set(channel, []);
      handlers.get(channel).push(handler);
      return () => {
        unsubscribed.push(channel);
        handlers.set(channel, handlers.get(channel).filter((h) => h !== handler));
      };
    },
    emit(channel, data) {
      for (const handler of handlers.get(channel) ?? []) handler(data);
    },
  };
}

function harness() {
  const bus = makeBus();
  let rollup = EMPTY_ROLLUP;
  let changes = 0;
  const detach = subscribeBusySources({
    events: bus,
    rollup: () => rollup,
    apply: (next) => {
      rollup = next;
      changes += 1;
    },
  });
  return { bus, detach, rollup: () => rollup, changes: () => changes };
}

test("both channels are subscribed", () => {
  const { bus } = harness();
  assert.deepEqual([...bus.handlers.keys()].sort(), [JOBS, HERDR].sort());
});

test("a subagent event reaches the rollup and reports the change", () => {
  const h = harness();
  h.bus.emit(HERDR, { active: true, label: "2 subagents running" });
  assert.equal(h.rollup().counts.subagents, 2);
  assert.equal(h.changes(), 1);
});

test("a jobs snapshot reaches the rollup", () => {
  const h = harness();
  h.bus.emit(JOBS, { sessionId: "s", snapshot: { jobs: [{ id: "j", label: "b", kind: "command", startedAt: 1 }] } });
  assert.equal(h.rollup().counts.jobs, 1);
  assert.equal(h.changes(), 1);
});

test("a malformed payload changes nothing and still reports no change", () => {
  const h = harness();
  h.bus.emit(HERDR, { active: true, label: "1 subagent running" });
  const before = h.rollup();
  for (const payload of [null, "x", 7, {}, { active: "true" }]) h.bus.emit(HERDR, payload);
  assert.deepEqual(h.rollup(), before);
  assert.equal(h.changes(), 1, "a payload that changes nothing must not wake the reconiler");
});

test("a throwing channel never throws into the bus", () => {
  // S8: somebody else's emit must never surface our exception.
  const bus = makeBus();
  const detach = subscribeBusySources({
    events: bus,
    rollup: () => EMPTY_ROLLUP,
    apply: () => {
      throw new Error("boom");
    },
  });
  assert.doesNotThrow(() => bus.emit(HERDR, { active: true, label: "1 subagent running" }));
  assert.doesNotThrow(() => bus.emit(JOBS, { sessionId: "s", snapshot: { jobs: [] } }));
  detach();
});

test("a throwing rollup reader never throws into the bus", () => {
  const bus = makeBus();
  const detach = subscribeBusySources({
    events: bus,
    rollup: () => {
      throw new Error("boom");
    },
    apply: () => {},
  });
  assert.doesNotThrow(() => bus.emit(HERDR, { active: false }));
  detach();
});

test("detaching removes every subscription and is safe to call twice", () => {
  const h = harness();
  h.detach();
  assert.deepEqual(h.bus.handlers.get(HERDR), []);
  assert.deepEqual(h.bus.handlers.get(JOBS), []);
  h.bus.emit(HERDR, { active: true, label: "1 subagent running" });
  assert.deepEqual(h.rollup(), EMPTY_ROLLUP, "a detached subscription must be inert");
  assert.doesNotThrow(() => h.detach());
});

test("a throwing unsubscribe is swallowed at shutdown", () => {
  // S8: detaching happens on the way out; a broken unsubscriber must not turn a
  // clean shutdown into an exception (J2 finding: this guard had no assertion).
  const bus = makeBus();
  bus.on = (channel, handler) => {
    bus.handlers.set(channel, [handler]);
    return () => {
      throw new Error("unsubscribe exploded");
    };
  };
  const detach = subscribeBusySources({ events: bus, rollup: () => EMPTY_ROLLUP, apply: () => {} });
  assert.doesNotThrow(() => detach());
});
