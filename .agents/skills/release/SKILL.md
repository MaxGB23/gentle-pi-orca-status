---
name: release
description: Ship a gentle-pi-orca-status version through a staged candidate, a human approval and a GitHub Release. Use when the owner says a version ships.
---

# Release

Ship one version of `gentle-pi-orca-status` to npm through npm's staged publishing, with the owner as the
only approver. Adapted from the release skills of the two sibling packages (`funky-forge`,
`funky-secure`); everything those two add for their own rule catalogs, self-scan or pack guards is left
out on purpose.

## Activation

Run only when the owner says a version ships. Never run `npm publish`, never move or delete a tag, never
approve or reject a stage on the owner's behalf.

## Who runs what

- Owner only: `npm login` (manual and interactive, required even when the package is already published;
  the token is temporary and may be expired), then `npm stage approve <id>` or `npm stage reject <id>`
  under 2FA.
- Agent: everything else, reporting the evidence for each step.
- On `E401`, stop and ask the owner to run `npm login` manually. Never ask for, store or type a token.

## Preconditions

- Clean tree on `main`, and `main` already contains `src/` — the branch is merged. The npm README points
  its image and its `docs/install-local.md` link at `main`, so publishing before the merge ships 404s.
- `package.json` `version` equals the tag without the `v`.
- npm >= 11.15.0 locally and in the release workflow.
- 2FA required for writes on the account; the trusted publisher on npmjs.com is configured for this
  repository and the workflow `release.yml` (`npm stage publish` only).
- Release immutability is on for the repository, and nothing was unpublished in the last 24 hours.
- The gate on that exact commit is green: CI (`npm ci --ignore-scripts`, `npm run typecheck`, `npm test`,
  `npm run check:sensitive`) and `npm pack --dry-run` — 8 files: `LICENSE`, `README.md`, `package.json`
  and the 5 files of `src/`.

This repo has no `prepublishOnly`; the gate is this step plus the CI on the branch, and `npm stage
publish` does not repeat it.

## Already published

`0.1.0` was published on 2026-12-15; the trusted publisher for this repository and `release.yml` is
configured and the placeholder stage was rejected. Later releases start at Steps. Publishing a later
version still needs the owner's fresh manual `npm login` before reviewing and approving the stage
(the npm token is temporary). Never stage a placeholder version again.

## Steps

1. **Tag the gated commit.** `git tag vX.Y.Z && git push origin vX.Y.Z`.
2. **CI stages.** `.github/workflows/release.yml` triggers on `push: tags: ['v*']`, holds `id-token:
   write` and no npm token, checks that the tag equals the `package.json` version, gates the packed set
   (the 8 files above), picks the npm dist-tag (`next` for a prerelease tag, `latest` otherwise), and runs
   `npm stage publish --access public --tag <dist-tag> --json`. It never publishes for real. If it fails,
   read `npm stage list` before anything else: a failed report does not undo a stage, so do not re-push
   the tag.
3. **Review the staged candidate** with the owner's live login: `npm stage list`, `npm stage view <id>`,
   `npm stage download <id>` into a scratch directory, `tar -tzf` the tarball, and compare its `sha1`
   with the `shasum` printed by `npm stage list`. The packed set must be the 8 files of the gate.
4. **Owner approves or rejects under 2FA**, only once the stage reads `staged` — not `validating`. An
   unapproved candidate still occupies the semver slot. If `npm whoami` or the stage commands return
   `E401`, the owner runs `npm login` manually first; the login is per-session and its token is temporary.
5. **Verify.** `npm view gentle-pi-orca-status@X.Y.Z version dist.integrity dist.attestations`. There is
   no `bin` to probe: install a scratch session with `gentle-shell install gentle-pi-orca-status`
   (standalone) or `pi install gentle-pi-orca-status` (Gentle Shell on top of your main pi), or inspect
   the downloaded tarball.
6. **GitHub Release, only after approval.** Write `RELEASE_NOTES.md` from `git log <last-tag>..HEAD`
   (Added / Changed / Fixed / Docs), run
   `gh release create vX.Y.Z --title "vX.Y.Z" --notes-file RELEASE_NOTES.md`, then delete the file.
   Record the commit and `dist.integrity` in the notes.

## Waiting on CI and the release workflow

- Never wrap a wait in an unbounded `until`/`while`/`sleep` loop. Every wait carries a hard deadline
  (`timeout 900 gh run watch "$RUN" --exit-status`) and exits non-zero when it expires; a background
  job that never exits is a bug and is stopped with `job_stop`.
- `gh run list --commit` matches a full SHA: a short SHA returns nothing, and an `until` loop around
  it never ends. Resolve the full SHA with `git rev-parse HEAD`, or take the newest run of the
  workflow, and verify its `headSha` equals that full SHA before watching.
- If the run has not appeared yet, retry a bounded number of times (`for i in $(seq 1 20)`) and fail
  if still empty; never retry forever.
- CI for the release commit: resolve the run id, confirm `headSha`, then
  `timeout 900 gh run watch "$RUN" --exit-status`.
- Release run after the tag push: `gh run list --workflow release.yml --limit 1 --json databaseId,headSha,status`,
  confirm the `headSha` is the tag commit, then `timeout 1200 gh run watch "$RUN" --exit-status`.

## Failure and rollback

- A published version is immutable. A defect is fixed in the next patch, never unpublished; `npm
  deprecate` marks a version, it does not remove it.
- A prerelease publishes under `--tag next` and gets a `--prerelease` GitHub Release.
- Never move a tag. A new attempt is a new version.

## Hard rules

- `npm stage publish --access public`, never `npm publish` (outside the first-publication bootstrap).
- No `--provenance`: both sibling packages decided against it, and this one follows them.
- Do not add publish or release steps to `.github/workflows/ci.yml`: `test/manifest.test.mjs` pins that
  workflow to two actions and the four commands `npm ci --ignore-scripts`, `npm run typecheck`,
  `npm test`, `npm run check:sensitive`.
- The packed set is `["src"]` plus npm's always-included `README.md`, `LICENSE` and `package.json`;
  anything else in the tarball fails the gate.
