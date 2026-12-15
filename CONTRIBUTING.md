# Contributing

Issues and pull requests are welcome. Open an issue first for anything that changes behaviour, so the
scope is agreed before the code exists. A typo or a broken link can come straight as a pull request.

## Before you open a pull request

```bash
npm ci
npm run typecheck
npm test
npm run check:sensitive   # machine-local paths, credential shapes, secret files
npm pack --dry-run   # when the change touches package.json, the tarball or the README
```

The test suite must stay green. If you add a file under `test/`, name it in the `test` script of
`package.json`; `test/manifest.test.mjs` fails when a suite is left out.

## Commits

Conventional Commits, one logical change per commit, with the tests and the docs that describe the
behaviour in the same commit. Do not split a change by file type.

## Scope

This package targets the Orca row over gentle-shell's status path and Orca's OSC 7501 parsing. It is
terminal-agnostic: `herdr:busy` is a channel name gentle-shell emits in every session. Please keep
changes inside that scope.

No DCO, no CLA, and no issue labels are required.
