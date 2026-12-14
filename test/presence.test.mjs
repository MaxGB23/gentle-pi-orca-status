// T5 / S6 source 3 and S8: the presence fallback, after the J2 correction round.
// The header format is gentle-pi's (`lib/orchestrator-presence.ts`): every live
// session writes `<agentHome>/gentle-agents/presence/*.header.json` with a
// `heartbeat` and a `counts` block of four integers.
//
// Two rules came out of judging: a **stale** header is not evidence (gentle-pi
// never deletes old ones, so a crashed session leaves its counts behind), and the
// synchronous read is **bounded** like upstream's.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { parsePresenceHeader, readPresenceCounts, presenceDirs, PRESENCE_MAX_AGE_MS } from "../src/presence.ts";

const NOW = 1_800_000_000_000;

function header(counts, extra = {}) {
  return {
    schema: 1,
    sessionHash: "abc",
    incarnation: 1,
    label: "s",
    heartbeat: NOW,
    generation: 2,
    counts,
    digest: null,
    unavailable: null,
    ...extra,
  };
}

test("a header yields its counts when all four are integers and it is fresh", () => {
  assert.deepEqual(parsePresenceHeader(header({ running: 2, queued: 1, waiting: 3, finished: 4 }), NOW), {
    running: 2,
    queued: 1,
    waiting: 3,
  });
});

test("a header missing one counter is rejected whole", () => {
  // A partially read counts block would mix a fresh number with a stale one.
  for (const counts of [
    { running: 2, queued: 1, waiting: 3 },
    { running: 2, queued: 1, waiting: -1, finished: 0 },
    { running: 2, queued: 1.5, waiting: 3, finished: 0 },
    { running: "2", queued: 1, waiting: 3, finished: 0 },
    { running: 2, queued: 1, waiting: 3, finished: null },
  ]) {
    assert.equal(parsePresenceHeader(header(counts), NOW), undefined, `${JSON.stringify(counts)} must be rejected`);
  }
});

test("garbage is not a header", () => {
  for (const value of [null, undefined, "x", 7, [], {}, { counts: {} }, { counts: null }]) {
    assert.equal(parsePresenceHeader(value, NOW), undefined, `${JSON.stringify(value)} must be rejected`);
  }
});

test("a stale header is not evidence", () => {
  // gentle-pi never deletes headers, so a crashed session leaves its last counts
  // behind forever. Reading them would turn a dead pane into live pending work.
  const counts = { running: 2, queued: 1, waiting: 3, finished: 0 };
  assert.equal(parsePresenceHeader(header(counts, { heartbeat: NOW - PRESENCE_MAX_AGE_MS - 1 }), NOW), undefined);
  assert.deepEqual(parsePresenceHeader(header(counts, { heartbeat: NOW - PRESENCE_MAX_AGE_MS }), NOW), {
    running: 2,
    queued: 1,
    waiting: 3,
  });
});

test("a header stamped in the future is rejected too", () => {
  // A clock that jumped is not a reason to trust a file unconditionally.
  const counts = { running: 2, queued: 1, waiting: 3, finished: 0 };
  assert.equal(parsePresenceHeader(header(counts, { heartbeat: NOW + PRESENCE_MAX_AGE_MS + 1 }), NOW), undefined);
});

test("a header without a heartbeat is rejected", () => {
  const counts = { running: 2, queued: 1, waiting: 3, finished: 0 };
  const { heartbeat, ...withoutHeartbeat } = header(counts);
  assert.equal(parsePresenceHeader(withoutHeartbeat, NOW), undefined);
});

test("the candidate directories are the two gentle-agents homes", () => {
  assert.deepEqual(presenceDirs("/home/u"), [
    join("/home/u", ".gentle-shell", "agent", "gentle-agents", "presence"),
    join("/home/u", ".pi", "agent", "gentle-agents", "presence"),
  ]);
});

test("counts sum across the fresh sessions of one directory", () => {
  const dir = mkdtempSync(join(tmpdir(), "orca-presence-"));
  try {
    mkdirSync(join(dir, "presence"));
    const presence = join(dir, "presence");
    writeFileSync(join(presence, "a.header.json"), JSON.stringify(header({ running: 2, queued: 1, waiting: 0, finished: 9 })));
    writeFileSync(join(presence, "b.header.json"), JSON.stringify(header({ running: 1, queued: 0, waiting: 3, finished: 0 })));
    writeFileSync(join(presence, "broken.header.json"), "{ not json");
    writeFileSync(join(presence, "stale.header.json"), JSON.stringify(header({ running: 50, queued: 0, waiting: 0, finished: 0 }, { heartbeat: NOW - PRESENCE_MAX_AGE_MS - 1000 })));
    writeFileSync(join(presence, "other.json"), JSON.stringify(header({ running: 99, queued: 0, waiting: 0, finished: 0 })));
    writeFileSync(join(presence, ".hidden.header.json"), JSON.stringify(header({ running: 60, queued: 0, waiting: 0, finished: 0 })));
    assert.deepEqual(readPresenceCounts([presence], NOW), { running: 3, queued: 1, waiting: 3 });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("an oversized header is skipped instead of parsed", () => {
  // Valid JSON, padded past the 256 KiB cap: if it were parsed, its counts would
  // show up. This pins the size guard rather than the JSON guard.
  const dir = mkdtempSync(join(tmpdir(), "orca-presence-"));
  try {
    const presence = join(dir, "presence");
    mkdirSync(presence);
    writeFileSync(join(presence, "small.header.json"), JSON.stringify(header({ running: 1, queued: 0, waiting: 0, finished: 0 })));
    const big = JSON.stringify(header({ running: 40, queued: 0, waiting: 0, finished: 0 })) + " ".repeat(300 * 1024);
    writeFileSync(join(presence, "big.header.json"), big);
    assert.ok(statSync(join(presence, "big.header.json")).size > 256 * 1024, "the fixture must exceed the cap");
    assert.deepEqual(readPresenceCounts([presence], NOW), { running: 1, queued: 0, waiting: 0 });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the read is bounded to 128 entries per directory", () => {
  const dir = mkdtempSync(join(tmpdir(), "orca-presence-"));
  try {
    const presence = join(dir, "presence");
    mkdirSync(presence);
    for (let i = 0; i < 130; i += 1) {
      writeFileSync(join(presence, `${String(i).padStart(3, "0")}.header.json`), JSON.stringify(header({ running: 1, queued: 0, waiting: 0, finished: 0 })));
    }
    assert.equal(readPresenceCounts([presence], NOW).running, 128, "a pathological home must not be read whole");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the first directory with content wins, and an empty one falls through", () => {
  // First-wins is what stops the same session being counted twice when both
  // gentle-agents homes exist. Summing the directories would pass a fall-through
  // test, so the first directory carries content of its own here.
  const dir = mkdtempSync(join(tmpdir(), "orca-presence-"));
  try {
    const first = join(dir, "first");
    const second = join(dir, "second");
    const empty = join(dir, "empty");
    mkdirSync(first);
    mkdirSync(second);
    mkdirSync(empty);
    writeFileSync(join(first, "a.header.json"), JSON.stringify(header({ running: 5, queued: 0, waiting: 0, finished: 0 })));
    writeFileSync(join(second, "a.header.json"), JSON.stringify(header({ running: 1, queued: 0, waiting: 0, finished: 0 })));
    assert.deepEqual(readPresenceCounts([first, second], NOW), { running: 5, queued: 0, waiting: 0 });
    assert.deepEqual(readPresenceCounts([empty, second], NOW), { running: 1, queued: 0, waiting: 0 });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a missing directory is no work, not an error", () => {
  assert.equal(readPresenceCounts(["/definitely/not/here"]), undefined);
  assert.equal(readPresenceCounts([]), undefined);
});

test("headers that exist but are all unusable yield nothing", () => {
  const dir = mkdtempSync(join(tmpdir(), "orca-presence-"));
  try {
    mkdirSync(join(dir, "presence"));
    writeFileSync(join(dir, "presence", "a.header.json"), JSON.stringify({ counts: { running: 1 } }));
    assert.equal(readPresenceCounts([join(dir, "presence")], NOW), undefined);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
