// Regression probes for the sensitive-data check: machine-local paths, credential shapes, secret files.
// Fixtures are assembled at runtime so this file does not match its own rules.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { scanText, scanPath } from "../scripts/check-sensitive.mjs";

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
  assert.deepEqual(scanText("a.txt", token("npm_", 36)).map((f) => f.rule), ["npm-token"]);
  assert.deepEqual(scanText("a.txt", "AKIA" + "A".repeat(16)).map((f) => f.rule), ["aws-access-key"]);
  assert.deepEqual(scanText("a.txt", "-----BEGIN " + "PRIVATE KEY-----").map((f) => f.rule), ["private-key"]);
  assert.deepEqual(scanText("a.txt", token("sk-", 24)).map((f) => f.rule), ["api-secret-key"]);
});

test("S: a secret file path is a finding, an example env file is not", () => {
  assert.deepEqual(scanPath("config/" + ".env").map((f) => f.rule), ["secret-file"]);
  assert.deepEqual(scanPath("secrets/token.txt").map((f) => f.rule), ["secret-file"]);
  assert.deepEqual(scanPath("certs/server.key").map((f) => f.rule), ["secret-file"]);
  assert.deepEqual(scanPath("config/" + ".env" + ".example"), []);
});

test("S: the CLI exits 1 and prints the rule but never the value", () => {
  const dir = mkdtempSync(join(tmpdir(), "sensitive-"));
  const file = join(dir, "leak.txt");
  const value = "C:" + bs + "Users" + bs + "alice" + bs + "work";
  writeFileSync(file, "opened " + value + "\n");
  const result = spawnSync(process.execPath, ["scripts/check-sensitive.mjs", file], { cwd: root, encoding: "utf8" });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /windows-home/);
  assert.doesNotMatch(result.stderr, /alice/);
});

test("S: the repository has no finding", () => {
  const out = execFileSync(process.execPath, ["scripts/check-sensitive.mjs"], { cwd: root, encoding: "utf8" });
  assert.match(out, /clean/);
});
