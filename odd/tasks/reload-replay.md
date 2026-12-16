# reload-replay — #5: `/reload` with a cached corrected status

Branch `feat/reload-replay`; closes issue #5 in the 0.2.0 batch. Plan before the first source write.

## Specs

- **S1** — issue #5 expected (verbatim): "After a `/reload`, the row matches the pending work again
  regardless of the wrapper nesting."
- **S2** — owner instruction (verbatim): "Dale, aplicalo, la verifiCacion en vivo solo para confirmar."
  The deterministic test is the instrument; live verification is a later one-time confirmation, not a
  development or CI step.
- **S3** — the README and docs must not keep claiming the case is "not mitigated in code" or that load
  order changes the surviving row once the regression test pins the hand-back; the fixed status is
  hand-back to the host on reload, and pending work re-corrects when the bus reports it again.

## Tasks

| ID | Spec | Route | Commit / evidence |
|---|---|---|---|
| T1 | S1, S2 | inline — deterministic reload test in `test/extension.test.mjs` (both load orders, fake terminal + fake identity extension), mutation check with `release()` disabled shows RED | `feat(reload): pin reload hand-back in both wrapper orders` |
| T2 | S3 | inline — README `:54-59`, `docs/state-model.md` edge bullet, ledger; test count | `docs(reload): update the /reload row wording` |
| T3 | S1-S3 | inline — closeout gates, PR with `Closes #5`, issue closed on merge | closeout snapshot + `docs(odd): record J3 closeout adjudication for reload replay` |

## Claims

- **C1** — `/reload` teardown order: `InteractiveMode.handleReloadCommand` calls `resetExtensionUI()`
  (`M:/Programs/npm/node_modules/@earendil-works/pi-coding-agent/dist/modes/interactive/interactive-mode.js:5634`)
  before `this.session.reload()` (`:5666`). `resetExtensionUI` calls `clearExtensionWidgets()` (`:2098`),
  which iterates `extensionWidgetsAbove.values()` in insertion order and calls `widget.dispose?.()`
  (`:2072-2081`). `session_start` handlers run at reload with `reason: "reload"`
  (`M:/Programs/npm/node_modules/@earendil-works/pi-coding-agent/dist/core/agent-session.js:3192`);
  `session_shutdown` is emitted at `:3168` before `_buildRuntime` (`:3185`).
- **C2** — widget factories run synchronously during `session_start` in load order
  (`interactive-mode.js:2066-2068`), and each install wraps the current `terminal.setProgramStatus`, so
  install order == widget-map insertion order == teardown order (inner disposed first).
- **C3** — gentle-pi's identity wrapper replays pi-tui's cached `terminal.programStatus` into itself at
  install and replays its `latest` on dispose when it is still outermost
  (`M:/.pnpm-global/global/v11/2a70-18f101525e161a28-0/node_modules/.pnpm/gentle-pi@file+C++Users+cb1_8e3d1efffd15f64d665527add5d885cd/node_modules/gentle-pi/extensions/gentle-program-identity.ts:22-35`;
  exact path recorded in the ledger). pi-tui caches the last status at
  `M:/Programs/npm/node_modules/@earendil-works/pi-coding-agent/node_modules/@earendil-works/pi-tui/dist/terminal.js:96,484-486`.
- **C4** — our teardown path already exists: `release()` (`src/index.ts:112-126`) publishes the replaced
  host status through `publisher` while `rollup` is empty; `resetSession()` calls `release()` before
  `cleanup()` (`src/index.ts:129-156`); `publisher` calls `tui.terminal.setProgramStatus(status)`
  dynamically (`src/index.ts:203`), so it reaches the outermost wrapper (gentle-pi) and updates its
  `latest`; the seam restores only when it is still outermost (`src/seam.ts:80-87`).
- **C5** — reproduction (scratch script, not committed; `C:/Users/cb147/AppData/Local/Temp/repro-reload.mjs`,
  run with `node --experimental-strip-types`) models: fake terminal caching `programStatus`, a fake
  identity extension with the same install/dispose replay as C3, widget disposal in insertion order,
  `session_shutdown`, fresh extension instances, `session_start`. At HEAD `658cdd9`: order
  `[orca, identity]` and `[identity, orca]` both end reload with cache `done: host done`; a later
  `herdr:busy` + host `done` publish corrects to `working: 2 subagents` in both orders.
- **C6** — mutation evidence: the same script against a temp copy with `release()` disabled in
  `resetSession()` shows order-dependent survival: `[identity, orca]` leaves cache
  `working: 2 subagents` after reload while `[orca, identity]` leaves `done: host done`. That is the
  defect the README describes; the hand-back added in `12492c4` already mitigates it, so no new
  production code is needed (S7: no speculative fix).
- **C7** — stale docs: `README.md:56-59` still says the case is "not mitigated in code" and that load
  order matters; `odd/tasks/pi-orca-status.md:488-489` records it as "not changed";
  `docs/state-model.md:72` describes replay across `clear` but not the reload hand-back.

## Acceptance

- T1: a deterministic test in `test/extension.test.mjs` (case `(ah)`) runs both load orders through a
  reload and asserts (i) after reload the terminal cache is the host status, (ii) a subsequent pending
  work event + host publish corrects to `working` in both orders, and (iii) identities remain
  `gentle-shell`. Disabling `release()` makes the test fail in the `[identity, orca]` order.
- T2: README states that the extension hands the row back on reload and that both nesting orders keep
  identity and recover when pending work is reported; test count updated; `docs/state-model.md` edge
  bullet updated; ledger records the verification.
- T3: parent runs `npm test`, `npm run typecheck`, `npm run check:sensitive`, `npm pack --dry-run`;
  PR opens with `Closes #5`; J2 on the PR body, J3 on the closeout record, native RDD review.

## Log

- **L1** (issue #5, 2026-12-15, verbatim title/expected): "fix: the row must survive /reload when
  gentle-pi replays a cached corrected status" / "After a `/reload`, the row matches the pending work
  again regardless of the wrapper nesting."
- **L2** (owner, 2026-12-15, verbatim): "Dale, aplicalo, la verifiCacion en vivo solo para confirmar."
- **L3** (exploration, 2026-12-15): explorer `mxpdscjr-k-qkci` mapped the replay; parent built the
  scratch reproduction above and found `release()` already restores host status through the outermost
  wrapper in both orders; the failing order-dependent case only appears with `release()` disabled.
  Plan therefore delivers the regression test and doc correction, not a new mitigation.
