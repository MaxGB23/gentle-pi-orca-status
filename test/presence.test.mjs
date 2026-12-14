// T5 / S6 source 3 and S8: the presence fallback.
// The header format is gentle-pi's (`lib/orchestrator-presence.ts`): every live
// session writes `<agentHome>/gentle-agents/presence/*.header.json` with a
// `counts` block of four integers. This module reads them defensively: a header
// it cannot fully trust is skipped, never half-read, and a missing directory is
// an empty answer rather than an error.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { parsePresenceHeader, readPresenceCounts, presenceDirs } from "../src/presence.ts";

function header(counts, extra = {}) {
  return { schema: 1, sessionHash: "abc", incarnation: 1, label: "s", heartbeat: 1, generation: 2, counts, digest: null, unavailable: null, ...extra };
}

test("a header yields its counts when all four are integers", () => {
  const counts = parsePresenceHeader(header({ running: 2, queued: 1, waiting: 3, finished: 4 }));
  assert.deepEqual(counts, { running: 2, queued: 1, waiting: 3 });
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
    assert.equal(parsePresenceHeader(header(counts)), undefined, `${JSON.stringify(counts)} must be rejected`);
  }
});

test("garbage is not a header", () => {
  for (const value of [null, undefined, "x", 7, [], {}, { counts: {} }, { counts: null }]) {
    assert.equal(parsePresenceHeader(value), undefined, `${JSON.stringify(value)} must be rejected`);
  }
});

test("the candidate directories are the two gentle-agents homes", () => {
  assert.deepEqual(presenceDirs("/home/u"), [
    join("/home/u", ".gentle-shell", "agent", "gentle-agents", "presence"),
    join("/home/u", ".pi", "agent", "gentle-agents", "presence"),
  ]);
});

test("counts sum across the sessions of one directory", () => {
  const dir = mkdtempSync(join(tmpdir(), "orca-presence-"));
  try {
    mkdirSync(join(dir, "presence"));
    const presence = join(dir, "presence");
    writeFileSync(join(presence, "a.header.json"), JSON.stringify(header({ running: 2, queued: 1, waiting: 0, finished: 9 })));
    writeFileSync(join(presence, "b.header.json"), JSON.stringify(header({ running: 1, queued: 0, waiting: 3, finished: 0 })));
    writeFileSync(join(presence, "broken.header.json"), "{ not json");
    writeFileSync(join(presence, "other.json"), JSON.stringify(header({ running: 99, queued: 0, waiting: 0, finished: 0 })));
    writeFileSync(join(presence, ".hidden.header.json"), JSON.stringify(header({ running: 50, queued: 0, waiting: 0, finished: 0 })));
    assert.deepEqual(readPresenceCounts([presence]), { running: 3, queued: 1, waiting: 3 });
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
    assert.deepEqual(readPresenceCounts([first, second]), { running: 5, queued: 0, waiting: 0 });
    assert.deepEqual(readPresenceCounts([empty, second]), { running: 1, queued: 0, waiting: 0 });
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
    assert.equal(readPresenceCounts([join(dir, "presence")]), undefined);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
