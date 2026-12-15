#!/usr/bin/env node
// Sensitive-data pre-commit check: machine-local paths and credentials must never enter the repository.
// Scans the tracked files (git ls-files) or the files named on the command line.
// Prints path:line:rule only — never the matched value, so the check itself cannot spill a secret.

import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { pathToFileURL } from "node:url";

// A placeholder such as <user>, $USER, %USERNAME% or ... is not a leak; a concrete name after /Users/ is.
const TEXT_RULES = [
  { name: "windows-home", regex: /[A-Za-z]:[\\/]+Users[\\/]+(?!<|\$|%|\.)[^\s\\/"'`]+/i },
  { name: "posix-home", regex: /(?:\/home\/|\/Users\/)(?!<|\$|%|\.)[A-Za-z0-9._-]+/i },
  { name: "github-token", regex: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/ },
  { name: "npm-token", regex: /\bnpm_[A-Za-z0-9]{36,}\b/ },
  { name: "aws-access-key", regex: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: "private-key", regex: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: "api-secret-key", regex: /\bsk-[A-Za-z0-9_-]{20,}\b/ },
];

const SECRET_FILE_PATTERNS = [
  { name: "secret-file", regex: /^\.env($|\.(?!example$))/i },
  { name: "secret-file", regex: /\.(pem|key|p12|pfx)$/i },
  { name: "secret-file", regex: /^(auth\.json|id_rsa|id_ed25519|credentials)$/i },
];

export function scanText(relPath, text) {
  const findings = [];
  const lines = text.split(/\r?\n/);
  lines.forEach((line, index) => {
    for (const rule of TEXT_RULES) {
      if (rule.regex.test(line)) findings.push({ path: relPath, line: index + 1, rule: rule.name });
    }
  });
  return findings;
}

export function scanPath(relPath) {
  const segments = relPath.split(/[\\/]/);
  const base = segments[segments.length - 1];
  const findings = [];
  if (segments.includes("secrets") || segments.includes(".ssh")) {
    findings.push({ path: relPath, line: 0, rule: "secret-file" });
  }
  for (const rule of SECRET_FILE_PATTERNS) {
    if (rule.regex.test(base)) findings.push({ path: relPath, line: 0, rule: rule.name });
  }
  return findings;
}

function isBinary(path) {
  const buffer = readFileSync(path);
  return buffer.includes(0);
}

export function scanFiles(files) {
  const findings = [];
  for (const file of files) {
    findings.push(...scanPath(file));
    try {
      if (statSync(file).size > 2_000_000 || isBinary(file)) continue;
      findings.push(...scanText(file, readFileSync(file, "utf8")));
    } catch {
      // A path that git lists but cannot be read (deleted in the working tree) is not a leak.
    }
  }
  return findings;
}

function trackedFiles() {
  return execFileSync("git", ["ls-files"], { encoding: "utf8" })
    .split(/\r?\n/)
    .filter(Boolean);
}

function main() {
  const args = process.argv.slice(2);
  const files = args.length > 0 ? args : trackedFiles();
  const findings = scanFiles(files);
  for (const finding of findings) {
    const where = finding.line > 0 ? `${finding.path}:${finding.line}` : finding.path;
    console.error(`${where}: ${finding.rule}`);
  }
  if (findings.length > 0) {
    console.error(`check-sensitive: ${findings.length} finding(s) in ${files.length} file(s)`);
    process.exit(1);
  }
  console.log(`check-sensitive: ${files.length} file(s) clean`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
