#!/usr/bin/env node
// Sensitive-data pre-commit check: machine-local paths and credentials must never enter the repository.
// Scans the tracked files (git ls-files) or the files named on the command line.
// Prints path:line:rule only — never the matched value, so the check itself cannot spill a secret.

import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync, readlinkSync } from "node:fs";
import { pathToFileURL } from "node:url";

// A placeholder such as <user>, $USER, %USERNAME% or ... is not a leak; a concrete name after /Users/ is.
const TEXT_RULES = [
  { name: "windows-home", regex: /[A-Za-z]:[\\/]+Users[\\/]+(?!<|\$|%|\.)[^\s\\/"'`]+/i },
  { name: "posix-home", regex: /(?:\/home\/|\/Users\/)(?!<|\$|%|\.)[A-Za-z0-9._-]+/ },
  { name: "github-token", regex: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{36,})\b/ },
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
  if (segments.some((segment) => /^(secrets|\.ssh)$/i.test(segment))) {
    findings.push({ path: relPath, line: 0, rule: "secret-file" });
  }
  for (const rule of SECRET_FILE_PATTERNS) {
    if (rule.regex.test(base)) findings.push({ path: relPath, line: 0, rule: rule.name });
  }
  return findings;
}

export function scanFiles(files) {
  const findings = [];
  const skipped = [];
  for (const file of files) {
    findings.push(...scanPath(file));
    let stat;
    try {
      stat = lstatSync(file);
    } catch {
      skipped.push({ path: file, reason: "unreadable" });
      continue;
    }
    if (stat.isSymbolicLink()) {
      let target;
      try {
        target = readlinkSync(file);
      } catch {
        skipped.push({ path: file, reason: "unreadable" });
        continue;
      }
      findings.push(...scanText(file, target));
      continue;
    }
    if (!stat.isFile()) {
      skipped.push({ path: file, reason: "not-file" });
      continue;
    }
    if (stat.size > 2_000_000) {
      skipped.push({ path: file, reason: "large" });
      continue;
    }
    let buffer;
    try {
      buffer = readFileSync(file);
    } catch {
      skipped.push({ path: file, reason: "unreadable" });
      continue;
    }
    if (buffer.includes(0)) {
      skipped.push({ path: file, reason: "binary" });
      continue;
    }
    findings.push(...scanText(file, buffer.toString("utf8")));
  }
  return { findings, skipped };
}

function trackedFiles() {
  return execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
    .split("\0")
    .filter(Boolean);
}

function main() {
  const args = process.argv.slice(2);
  const files = args.length > 0 ? args : trackedFiles();
  const { findings, skipped } = scanFiles(files);
  for (const finding of findings) {
    const where = finding.line > 0 ? `${finding.path}:${finding.line}` : finding.path;
    console.error(`${where}: ${finding.rule}`);
  }
  for (const entry of skipped) {
    console.error(`${entry.path}: skipped (${entry.reason})`);
  }
  const unreadable = skipped.filter((entry) => entry.reason === "unreadable").length;
  if (findings.length > 0 || unreadable > 0) {
    console.error(
      `check-sensitive: ${findings.length} finding(s), ${unreadable} unreadable file(s) in ${files.length} file(s)`,
    );
    process.exit(1);
  }
  console.log(
    `check-sensitive: ${files.length} file(s) clean${skipped.length > 0 ? ` (${skipped.length} skipped)` : ""}`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
