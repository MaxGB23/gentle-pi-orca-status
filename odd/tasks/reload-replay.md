# reload-replay — #5: `/reload` with a cached corrected status

Branch `feat/reload-replay`; closes issue #5 in the 0.2.0 batch. Plan before the first source write.

## Specs

- **S1** — issue #5 expected (verbatim): "After a `/reload`, the row matches the pending work again
  regardless of the wrapper nesting."
- **S2** — owner instruction (verbatim): "Dale, aplicalo, la verifiCacion en vivo solo para confirmar."
  The deterministic test is the instrument; live verification is a later one-time confirmation, not a
  development or CI step.
- **S3** — shipped docs must stop claiming the reload case is "not mitigated in code" or that load
  order changes the surviving row/identity once the regression test plus hand-back fix cover both
  orders: `README.md`, `docs/state-model.md`, `docs/architecture.md`, `docs/claim-audit.md`,
  `docs/verification.md`, and the ledger.
- **S4** — existing ledger S5 (verbatim): "The extension must preserve `status.app` exactly as the
  host set it and change only `state` and `msg`. A gentle-shell pane must keep appearing as
  `gentle-shell`, never as a new `agentType` invented by this package."

## Tasks

| ID | Spec | Route | Commit / evidence |
|---|---|---|---|
| T1 | S1, S2, S3, S4 | inline — one work-unit commit: identity-preserving release in `src/index.ts` + reload regression test in `test/extension.test.mjs` + README/docs wording (`CONTRIBUTING.md:21-22`: tests and docs in the same commit) | `685916c` — `fix(reload): hand back the host row with its identity in both orders` |
| T2 | S1-S4 | inline — closeout gates, PR with `Closes #5`, issue closed on merge, ledger record, native RDD assessment before merge | closeout snapshot `61de532` + `docs(odd): record J3 closeout adjudication for reload replay` |
| J1 | — | PAIR plan checkpoints (rounds 1 and 2) | plan `6666dc5`, revised `10a419c`, round 2 record `614801e` |
| J2 | — | PAIR PR #22 body | body freeze `05f5dbce…` (`685916c` head); corrected copy `ab3894bc…` |
| J3 | — | SINGLE closing audit on `61de532` | `docs(odd): record J3 closeout adjudication for reload replay` (this record commit) |

## Claims

- **C1** — `/reload` teardown order: `InteractiveMode.handleReloadCommand` calls `resetExtensionUI()`
  (`M:/Programs/npm/node_modules/@earendil-works/pi-coding-agent/dist/modes/interactive/interactive-mode.js:5634`)
  before `this.session.reload()` (`:5666`). `resetExtensionUI` calls `clearExtensionWidgets()` (`:2098`),
  which iterates `extensionWidgetsAbove.values()` in insertion order and calls `widget.dispose?.()`
  (`:2073-2075`). `session_start` handlers run at reload with `reason: "reload"`
  (`M:/Programs/npm/node_modules/@earendil-works/pi-coding-agent/dist/core/agent-session.js:3192`);
  `session_shutdown` is emitted at `:3168` before `_buildRuntime` (`:3185`).
- **C2** — widget factories run synchronously at `session_start`
  (`interactive-mode.js:2066`), and `snapshotEventHandlers(this.extensions, event.type)` iterates
  extensions in load order (`M:/Programs/npm/node_modules/@earendil-works/pi-coding-agent/dist/core/extensions/runner.js:88-90,828-834`),
  so install order == widget-map insertion order == teardown order (inner disposed first).
- **C3** — gentle-pi's identity wrapper replays pi-tui's cached `terminal.programStatus` into itself at
  install and replays its `latest` on dispose when it is still outermost
  (`M:/.pnpm-global/global/v11/2a70-18f101525e161a28-0/node_modules/.pnpm/gentle-pi@file+C++Users+cb1_8e3d1efffd15f64d665527add5d885cd/node_modules/gentle-pi/extensions/gentle-program-identity.ts:22-35`).
  pi-tui caches the last status at
  `M:/Programs/npm/node_modules/@earendil-works/pi-coding-agent/node_modules/@earendil-works/pi-tui/dist/terminal.js:96,484-486`.
  The host's raw status carries `app: "pi"` (`config.js:490` APP_NAME; reporter at
  `program-status-reporter.js:100`), and gentle-pi's wrapper stamps `gentle-shell` on the way to the
  terminal.
- **C4** — (citations are pre-T1 line numbers at the plan freeze `6666dc5`; post-change anchors at the
  `61de532` snapshot are listed below C7) current teardown path: `release()` is `src/index.ts:111-126`;
  `resetSession()` calls `release()` before `cleanup()` (`src/index.ts:129-148`, `release()` at
  `:130`, `cleanup?.()` at `:147`); `publisher` calls `tui.terminal.setProgramStatus(status)`
  dynamically (`src/index.ts:203`); the seam restores only when it is still outermost
  (`src/seam.ts:67-75`, guard at `:73`). In the `[identity, orca]` load order gentle-pi is the inner
  wrapper and `clearExtensionWidgets` disposes it first (`interactive-mode.js:2073-2075`), so its
  wrapper is already inactive (`gentle-program-identity.ts:13,28-35`) when our outer seam's `release()`
  runs.
- **C5** — reproduction with a realistic host status (`app: "pi"`), fake terminal caching
  `programStatus`, fake identity extension with the same install/dispose replay as C3, widget disposal
  in insertion order, `session_shutdown`, fresh extensions, `session_start` (scratch scripts in the
  session temp dir, not committed):
  - order `[orca, identity]` (ours inner, gentle-pi outer): reload calls are
    `gentle-shell/working/2 subagents` then three `gentle-shell/done/host done` calls (release
    through the active outer identity wrapper, that wrapper's dispose replay of its updated
    `latest`, and the fresh identity install replaying the cache); cache gentle-shell;
  - order `[identity, orca]` (gentle-pi inner, ours outer): reload calls end
    `gentle-shell/working/2 subagents` → **`pi/done/host done`** (our release passes through the
    inactive inner identity wrapper) → `gentle-shell/done/host done` (fresh identity replay reads the
    cache we just wrote). Both orders end with host status in the cache, but one emits a transient raw
    `app: "pi"` identity through our extension's release.
- **C6** — a prototype patch in the session temp tree fixes the leak: in the widget factory record
  `terminalRef = tui.terminal`; on `release()`, read the terminal's cached identity with a guarded
  helper (same structural read `gentle-program-identity.ts:22-25` uses) and publish
  `{ ...replaced, app: cachedApp }` when a cached string app exists, falling back to `{ ...replaced }`.
  With the prototype, both orders emit only `app: "gentle-shell"` calls during reload:
  `[orca, identity]` → `gentle-shell/working/2 subagents | gentle-shell/done/host done | ...`;
  `[identity, orca]` → `gentle-shell/working/2 subagents | gentle-shell/done/host done |
  gentle-shell/done/host done`, and cache after reload is host done in both orders.
  A temp copy with `release()` disabled (and the prototype's identity overlay absent) still shows
  order-dependent survival: `[identity, orca]` leaves `working: 2 subagents` cached after reload while
  `[orca, identity]` leaves host done — so the regression test must fail when `release()` is disabled.
- **C7** — stale docs sweep (pre-T1 line numbers at `6666dc5`; post-change anchors at `61de532`:
  `src/index.ts:134` `release`, `:145` cached-app overlay, `:153` `resetSession`, `:228` `publisher`;
  `README.md:54-58`; `docs/state-model.md:71` clear, `:72` reload bullet, `:73` plain pi;
  `docs/architecture.md:45`; `docs/claim-audit.md:100`; `docs/verification.md:91-95`;
  `odd/tasks/pi-orca-status.md` reload section): `README.md:54-59` says load order matters and the case
  is "not mitigated in code"; `docs/state-model.md:71` is the `clear`/replay bullet (line 72 is the
  plain-pi bullet); `docs/architecture.md:45` says the wrapper "must be installed after gentle-pi's own
  extension"; `docs/claim-audit.md:100` carries the same "must be installed after gentle-pi's
  extension" sentence; `docs/verification.md:91-93` notes the install-order assumption;
  `odd/tasks/pi-orca-status.md:488-489` records it as "not changed".

## Acceptance

- T1: a deterministic test in `test/extension.test.mjs` (case `(ah)`) runs both load orders through a
  reload with realistic raw host app `"pi"` and asserts (i) every `setProgramStatus` call reaching the
  terminal after the reload begins carries `app: "gentle-shell"`, (ii) after reload the terminal cache
  is the host status, (iii) a subsequent pending-work event redirects a host publish to `working` in
  both orders. Disabling `release()` makes the test fail in the `[identity, orca]` order. The same
  commit updates the docs listed in S3/C7 and the README test count.
- T2: parent runs `npm test`, `npm run typecheck`, `npm run check:sensitive`, `npm pack --dry-run`;
  PR opens with `Closes #5`; J2 on the PR body, J3 on the closeout record, native RDD assessment (it
  returned `reviewDue:false` under the on-mode budget after this record, so no review lineage was
  started; see L8).

## Adjudication — J1 round 1

- Round: `j1-reload-replay` · checkpoint J1 · mode `PAIR` · artifact `6666dc5:odd/tasks/reload-replay.md`
  blob `55c96a66615fabb7218b3c9dabe0fc67dc34d857`; questions asked 7; rows returned A=10, B=1.
- Every row verified by the parent against the tree and scratch runs before correction; all confirmed.
  JD-A-001 and JD-B-001 name the same wrong seam range; both fixed to `:67-75` (guard `:73`).
  JD-A-002 fixed (`docs/state-model.md:71`); JD-A-003 fixed (release `:111-126`, resetSession
  `:129-148`); JD-A-004/A-008 confirmed by the realistic-app scratch run and fixed by adding the T1
  identity-preserving release fix and a test asserting every emitted status has `app: "gentle-shell"`;
  JD-A-005 removed the wrong S7 attribution; JD-A-006 removed the false "exact path recorded in the
  ledger" clause; JD-A-007 added `docs/architecture.md:45`, `docs/claim-audit.md:100` and
  `docs/verification.md:91-93` to S3/T1/C7; JD-A-009 merged T1/T2 into one work-unit commit; JD-A-010
  added the `runner.js:88-90,828-834` citation.
- No row deferred. Round 2 attacks these corrections only.

## Adjudication — J1 round 2

- Round: `j1-reload-replay-r2` · checkpoint J1 · mode `PAIR` · artifact
  `10a419c:odd/tasks/reload-replay.md` blob `552c240c6857b647b99d333435870409377db1b4`; questions
  asked 5; rows returned A=1, B=0.
- JD-A-R2-01 confirmed by re-reading the scratch output and the cited wrapper code: `[orca, identity]`
  emits working plus **three** done calls, not two. Corrected in C5 (parent-verified count; no third
  judged round, per protocol cap; the correction changes only a measured count, not design).
- No rows deferred.

## Adjudication — J3 closing audit

- Round: `j3-reload-replay` · checkpoint J3 · mode `SINGLE` · artifact `61de532:odd/tasks/reload-replay.md`
  blob `1ab76bd3056ee8348cc940bcf8fe51709bb5e18b`; questions asked 6; rows returned A=6.
- All rows confirmed by the parent and corrected: JD-A-001 added J1/J2/J3 checkpoint rows to the task
  table; JD-A-002 marked C4/C7 citations as `6666dc5` pre-T1 with `61de532` post-change anchors;
  JD-A-003 gates pinned to the frozen snapshot `61de532` in ledger/PR body (the uncommitted human edit
  to `docs/install-local.md` is disclosed and excluded); JD-A-004 replaced the ledger placeholder with
  A=4, B=2; JD-A-005 disclosed the uncommitted `docs/install-local.md` edit (not part of this PR);
  JD-A-006 states the native RDD review is pending at the snapshot and runs before merge.
- No row deferred. `docs/install-local.md` remains the human's uncommitted edit, untouched by this
  branch.

## Log

- **L1** (issue #5, 2026-12-15, verbatim title/expected): "fix: the row must survive /reload when
  gentle-pi replays a cached corrected status" / "After a `/reload`, the row matches the pending work
  again regardless of the wrapper nesting."
- **L2** (owner, 2026-12-15, verbatim): "Dale, aplicalo, la verifiCacion en vivo solo para confirmar."
- **L3** (exploration, 2026-12-15): explorer `mxpdscjr-k-qkci` mapped the replay; parent built the
  scratch reproduction and found `release()` restores host status through the active outer identity
  wrapper in the `[orca, identity]` order, but passes raw `app: "pi"` in `[identity, orca]`, where the
  inner identity wrapper is already inactive.
- **L4** (J1 round 1, 2026-12-15): 10+1 rows, all confirmed; plan revised with the identity-preserving
  release fix, corrected citations and doc sweep. Working records in `.judge/j1-reload-replay/`.
- **L5** (J1 round 2, 2026-12-15): A=1 row (count of done calls in C5), B=0 rows; row confirmed and
  corrected (three done calls in `[orca, identity]`). Working records in `.judge/j1-reload-replay-r2/`.
- **L6** (implementation and J2, 2026-12-15): T1 landed in commit `685916c` (code + test `(ah)` +
  README/docs in one commit); red before the fix on `identity,orca` emitting `pi`, green after; mutation
  disabling `release()` fails 5 tests (`(t)`, `(u)`, `(y)`, `(ac)`, `(ah)`). Ledger and plan record in
  `a72bda2`. J2 PAIR on PR #22 body (freeze `sha256:05f5dbce…`) returned A=4, B=2 rows, all confirmed
  and corrected (ledger sweep + `a72bda2`, fake identity-extension qualifier, live-pane caveat, and
  parent-run attribution). Review `odd/tasks/reload-replay.md` / `.judge/j2-reload-replay/`.
- **L7** (J3 closing audit, 2026-12-15): 6 questions, 6 rows (A=6), all confirmed and corrected as
  recorded above; parent gates at `61de532`: `npm test` 97/97/0/0, `typecheck` exit 0,
  `check:sensitive` 43 files clean (1 skipped), `npm pack --dry-run` 8 files 13.9 kB (run with the
  human's uncommitted `docs/install-local.md` edit present in the worktree; that file is not part of
  this PR). Issue #5 is OPEN and closes on the merge of PR #22; native RDD review pending.
- **L8** (native RDD assessment and final gates, 2026-12-15): after the J3 record commit `22b23b7`,
  `gentle_review_run` on the committed range `main..22b23b7` (baseRef `main`, committedOnly) returned
  `reviewDue:false`, `reviewDueReason:under_budget`, risk medium, 9 changed paths / 372 changed lines,
  candidate base ref `658cdd9c3460e69389e4df62832b0c174ebd784e`; no review lineage was started (entry
  rule: do not start when not due). Parent gates re-run at `22b23b7`: `npm test` 97/97/0/0,
  `typecheck` exit 0, `check:sensitive` 43 files clean (1 skipped), `npm pack --dry-run` 8 files
  13.9 kB. Issue #5 closes on the merge of PR #22.
