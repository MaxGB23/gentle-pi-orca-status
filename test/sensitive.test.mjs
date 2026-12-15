// Regression probes for the sensitive-data check: machine-local paths, credential shapes, secret files.
// Fixtures are assembled at runtime so this file does not match its own rules.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { scanText, scanPath, scanFiles } from "../scripts/check-sensitive.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const bs = String.fromCharCode(92);

test("S: a machine-local Windows or POSIX home path is a finding", () => {
  const windows = "at C:" + bs + "Users" + bs + "alice" + bs + "work";
  const posix = "at " + "/" + "home/" + "alice/work";
  const mac = "at " + "/" + "Users/" + "alice/work";
  assert.deepEqual(scanText("a.txt", windows).map((f) => f.rule), ["windows-home"]);
  assert.deepEqual(scanText("a.txt", posix).map((f) => f.rule), ["posix-home"]);
  assert.deepEqual(scanText("a.txt", mac).map((f) => f.rule), ["posix-home"]);
});

test("S: a lowercase route segment named users is not a home path", () => {
  const route = "see " + "/" + "users/" + "alice/profile";
  assert.deepEqual(scanText("a.txt", route), []);
});

test("S: placeholders are not findings", () => {
  for (const text of [
    "C:" + bs + "Users" + bs + "<user>" + bs + "x",
    "C:/Users/<user>/x",
    "at " + "/" + "home/" + "<user>/x",
    "probe at $TEMP and ~/.pi",
  ]) {
    assert.deepEqual(scanText("a.txt", text), [], text);
  }
});

test("S: credential shapes are findings", () => {
  const token = (prefix, n) => prefix + "a".repeat(n);
  assert.deepEqual(scanText("a.txt", token("ghp_", 36)).map((f) => f.rule), ["github-token"]);
  assert.deepEqual(scanText("a.txt", token("github_pat_", 36)).map((f) => f.rule), ["github-token"]);
  assert.deepEqual(scanText("a.txt", token("npm_", 36)).map((f) => f.rule), ["npm-token"]);
  assert.deepEqual(scanText("a.txt", "AKIA" + "A".repeat(16)).map((f) => f.rule), ["aws-access-key"]);
  assert.deepEqual(scanText("a.txt", "-----BEGIN " + "PRIVATE KEY-----").map((f) => f.rule), ["private-key"]);
  assert.deepEqual(scanText("a.txt", token("sk-", 24)).map((f) => f.rule), ["api-secret-key"]);
});

test("S: a secret file path is a finding, an example env file is not", () => {
  assert.deepEqual(scanPath("config/" + ".env").map((f) => f.rule), ["secret-file"]);
  assert.deepEqual(scanPath("secrets/token.txt").map((f) => f.rule), ["secret-file"]);
  assert.deepEqual(scanPath("certs/server.key").map((f) => f.rule), ["secret-file"]);
  assert.deepEqual(scanPath("Secrets/token.txt").map((f) => f.rule), ["secret-file"]);
  assert.deepEqual(scanPath("config/" + ".env" + ".example"), []);
});

test("S: a tracked symlink is scanned through its target text, not followed", () => {
  const dir = mkdtempSync(join(tmpdir(), "sensitive-link-"));
  const link = join(dir, "link");
  const windows = process.platform === "win32";
  const target = windows ? "C:" + bs + "Users" + bs + "alice" + bs + "work" : "/" + "home/" + "alice/work";
  symlinkSync(target, link, windows ? "junction" : "file");
  const { findings } = scanFiles([link]);
  assert.deepEqual(findings, [{ path: link, line: 1, rule: windows ? "windows-home" : "posix-home" }]);
});

test("S: an unreadable explicit path fails instead of reporting clean", () => {
  const missing = join(mkdtempSync(join(tmpdir(), "sensitive-")), "missing.txt");
  const result = spawnSync(process.execPath, ["scripts/check-sensitive.mjs", missing], { cwd: root, encoding: "utf8" });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /unreadable/);
  assert.doesNotMatch(result.stdout, /clean/);
});

test("S: a skipped binary file is reported, not silently clean", () => {
  const dir = mkdtempSync(join(tmpdir(), "sensitive-"));
  const file = join(dir, "blob.bin");
  writeFileSync(file, Buffer.from([0, 1, 2, 3]));
  const result = spawnSync(process.execPath, ["scripts/check-sensitive.mjs", file], { cwd: root, encoding: "utf8" });
  assert.equal(result.status, 0);
  assert.match(result.stderr, /skipped \(binary\)/);
});

test("S: a tracked file with a non-ASCII path is scanned, not skipped", () => {
  const dir = mkdtempSync(join(tmpdir(), "sensitive-git-"));
  const script = join(root, "scripts", "check-sensitive.mjs");
  execFileSync("git", ["init", "-q"], { cwd: dir });
  writeFileSync(join(dir, "caf\u00e9.txt"), "opened C:" + bs + "Users" + bs + "alice" + bs + "work\n");
  execFileSync("git", ["add", "-A"], { cwd: dir });
  const result = spawnSync(process.execPath, [script], { cwd: dir, encoding: "utf8" });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /windows-home/);
});

test("S: the CLI exits 1 and prints the rule but never the value", () => {
  const dir = mkdtempSync(join(tmpdir(), "sensitive-alice-"));
  const file = join(dir, "leak.txt");
  const value = "C:" + bs + "Users" + bs + "alice" + bs + "work";
  writeFileSync(file, "opened " + value + "\n");
  const result = spawnSync(process.execPath, ["scripts/check-sensitive.mjs", file], { cwd: root, encoding: "utf8" });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /windows-home/);
  assert.ok(!result.stderr.includes(value), "stderr must not contain the secret value");
});

test("S: the repository has no finding", () => {
  const out = execFileSync(process.execPath, ["scripts/check-sensitive.mjs"], { cwd: root, encoding: "utf8" });
  assert.match(out, /clean/);
});
