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

test("S2: package.json files lists src only", () => {
  // npm adds README.md, LICENSE and package.json to the tarball on its own. This pins the manifest list
  // so docs/ and the images never re-enter it.
  assert.deepEqual(pkg.files, ["src"]);
});

test("S4b: description names gentle-pi and its floor is a peer", () => {
  assert.match(pkg.description, /gentle-pi/);
  assert.equal(pkg.peerDependencies["gentle-pi"], ">=5.1.0");
});

test("T1: LICENSE is MIT and the manifest agrees", () => {
  assert.match(read("LICENSE"), /^MIT License/);
  assert.equal(pkg.license, "MIT");
});

test("T1: CI is typecheck plus test on Linux, Windows and macOS, with no other step", () => {
  const ci = read(".github/workflows/ci.yml");
  assert.match(ci, /ubuntu-latest/);
  assert.match(ci, /windows-latest/);
  // macOS is covered by one Node version only: it buys the case-insensitive filesystem
  // and arm64 signal, not a second copy of every job that adds queue time and no new signal.
  assert.match(ci, /macos-latest/);
  // Exactly one macOS occurrence: the include above. Putting it in the `os` list would
  // silently turn one macOS job into two (Node 22 and 24) and double the expensive minutes.
  assert.equal(ci.match(/macos-latest/g).length, 1);
  // Allowlist, not a blocklist of publish-ish spellings: a blocklist passes for
  // `uses: some/npm-publish@v3`, so it would promise a check it does not perform.
  const allowed = ["actions/checkout@v4", "actions/setup-node@v4"];
  const uses = [...ci.matchAll(/uses:\s*([^\s]+)/g)].map((m) => m[1]);
  for (const u of uses) assert.ok(allowed.includes(u), "unexpected action: " + u);
  // Exact steps in exact order: pins the wiring and the order in one assertion.
  const runs = [...ci.matchAll(/^\s*- run:\s*(.+)$/gm)].map((m) => m[1].trim());
  assert.deepEqual(runs, ["npm ci --ignore-scripts", "npm run typecheck", "npm test", "npm run check:sensitive"]);
  assert.doesNotMatch(ci, /publish|release|deploy/i);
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

test("T2: the entry exports the factory and keeps a default export", () => {
  // Text can only prove wiring: that the entry pi loads exports both the factory
  // and a default export. Behaviour is not text-provable and is not attempted here:
  // extension.test.mjs case (q) proves the default export really is a factory pi can
  // call. That distinction cost a shipping-blocking defect — a default export that
  // *returns* a factory satisfied this regex and registered nothing at all in a real
  // session, which tools/session-harness.mjs then caught.
  const entry = read(pkg.pi.extensions[0]);
  assert.match(entry, /export default/);
  assert.match(entry, /export function createOrcaStatusExtension/);
});

test("T1: the npm test script covers every suite under test/", () => {
  // Auto-discovery would be nicer, but a glob that matches nothing exits 0 with zero tests:
  // a green CI that ran nothing. The script therefore names its file, and this assertion is
  // what fails when a new suite is added and the script is not updated.
  const dir = resolve(root, "test");
  const suites = readdirSync(dir).filter((f) => f.endsWith(".test.mjs"));
  assert.ok(suites.length > 0, "no suites found under test/");
  const tokens = pkg.scripts.test.split(/\s+/);
  for (const s of suites) assert.ok(tokens.includes("test/" + s), "npm test omits " + s);
});
