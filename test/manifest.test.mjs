// Regression probes for S4/S4b/S9/T1: manifest, metadata, entry, CI and ignore rules.
// The forbidden-token list is assembled from parts on purpose: this file asserts their absence.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(resolve(root, p), "utf8");
const pkg = JSON.parse(read("package.json"));
const lock = JSON.parse(read("package-lock.json"));

test("S4: package name is gentle-pi-orca-status", () => {
  assert.equal(pkg.name, "gentle-pi-orca-status");
});

test("S9: pi-package keyword and a pi.extensions entry that exists", () => {
  assert.ok(pkg.keywords.includes("pi-package"));
  assert.equal(pkg.pi.extensions.length, 1);
  const entry = pkg.pi.extensions[0];
  assert.ok(existsSync(resolve(root, entry)), "missing entry " + entry);
  assert.match(read(entry), /export default/);
});

test("S9: host package is a star peer and there is no dependencies object", () => {
  assert.equal(pkg.peerDependencies["@earendil-works/pi-coding-agent"], "*");
  assert.equal(pkg.dependencies, undefined);
});

test("S4b: description names gentle-pi and its floor is a peer", () => {
  assert.match(pkg.description, /gentle-pi/);
  assert.equal(pkg.peerDependencies["gentle-pi"], ">=5.1.0");
});

test("T1: LICENSE is MIT", () => {
  assert.match(read("LICENSE"), /^MIT License/);
});

test("T1: CI typechecks on Linux and Windows via npm ci, with no publish surface", () => {
  const ci = read(".github/workflows/ci.yml");
  assert.match(ci, /ubuntu-latest/);
  assert.match(ci, /windows-latest/);
  assert.match(ci, /npm ci --ignore-scripts/);
  assert.match(ci, /npm run typecheck/);
  assert.match(ci, /npm test/);
  const forbidden = ["npm " + "publish", "NODE_AUTH" + "_TOKEN", "secret" + "s.", "de" + "ploy"];
  for (const s of forbidden) assert.ok(!ci.includes(s), "CI must not contain " + s);
  assert.match(ci, /permissions:\s*\n\s*contents: read/);
});

test("T1: committed lockfile agrees with package.json root fields", () => {
  const rootLock = lock.packages[""];
  assert.equal(lock.lockfileVersion, 3);
  assert.equal(rootLock.name, pkg.name);
  assert.equal(rootLock.version, pkg.version);
  assert.deepEqual(rootLock.peerDependencies, pkg.peerDependencies);
  assert.deepEqual(rootLock.devDependencies, pkg.devDependencies);
});

test("T1: gitignore covers generated artifacts and keeps judge output ignored", () => {
  const gi = read(".gitignore");
  for (const p of ["node_modules/", "dist/", "*.tsbuildinfo", ".judge/"]) {
    assert.ok(gi.includes(p), "missing ignore rule " + p);
  }
});

test("T1: the entry is an empty ExtensionFactory with no behaviour", () => {
  const entry = read(pkg.pi.extensions[0]);
  assert.match(entry, /:\s*ExtensionFactory\s*=/, "entry must be annotated with pi's own ExtensionFactory");
  assert.match(entry, /=>\s*\{\s*\}/, "factory body must be empty");
  assert.doesNotMatch(entry, /_pi\./, "factory must not touch the pi API");
  assert.doesNotMatch(entry, /pi\.(on|events|register\w*|send\w*|ui)\b/, "must not publish or register");
});

test("T1: the npm test script covers every suite under test/", () => {
  // Auto-discovery would be nicer, but a glob that matches nothing exits 0 with zero tests:
  // a green CI that ran nothing. The script therefore names its file, and this assertion is
  // what fails when a new suite is added and the script is not updated.
  const dir = resolve(root, "test");
  const suites = readdirSync(dir).filter((f) => f.endsWith(".test.mjs"));
  assert.ok(suites.length > 0, "no suites found under test/");
  for (const s of suites) assert.ok(pkg.scripts.test.includes(s), "npm test omits " + s);
});
