# Session guard and gallery listing (#7, #9)

Feature document for the next two 0.2.0 issues, implemented inline on `feat/session-guard-gallery`.
No published deliverable in this feature, so there is no J4 row.

## Specs

- **S1** — issue #7, verbatim:

  > harden: session_shutdown is session-blind
  >
  > `session_shutdown` resets the rule without checking which session it belongs to: if a host ever delivers a shutdown after a newer `session_start`, the newer session is disarmed (judge A-004 in the J3 attack round). Latent today because pi orders shutdown before the next start.
  >
  > ## Expected
  >
  > A shutdown disarms only the session it belongs to; a newer session keeps its wrapper.
  >
  > ## Notes
  >
  > Hardening; not reproducible with the current pi ordering. Part of the 0.2.0 batch.

- **S2** — issue #9, verbatim:

  > chore: list the package in the pi packages marketplace after publication
  >
  > The package carries the `pi-package` keyword and the `pi.extensions` entry, so it is ready for the pi packages marketplace once 0.1.0 is published on npm. The Gentle Hub listing rides on repository topics (`gentle-shell-package`, `gentle-shell-extension`, already set).
  >
  > ## Tasks
  >
  > - [ ] wait for the 0.1.0 npm publication
  > - [ ] list the package in the pi packages marketplace (pi.dev/packages)
  > - [ ] confirm the Gentle Hub entry appears (topics already set; discovery is eventual)
  > - [ ] switch the README Install section from "not published on npm yet" to the npm route

## Tasks

| ID | Specs | Route | Commit |
|---|---|---|---|
| T1 | S1 | inline — session identity guard in `src/index.ts`, tests in `test/extension.test.mjs`, docs `docs/state-model.md` | — |
| T2 | S2 | inline — README Community mention of the pi packages gallery, Gentle Hub check, close issue #9, ledger log | — |
| J1 | — | PAIR judges on this plan before the first source write (`funky-judge-protocol`, `before-code`) | — |
| J2 | — | PAIR judges on the claim-bearing change before the PR opens (`funky-judge-protocol`, `open-change`) | — |
| J3 | — | SINGLE closing audit when T1–T2 are done | — |
| T3 | S1, S2 | inline — record commits in this document and the ledger, run `npm test`, `npm run typecheck`, `npm run check:sensitive` | — |

## Evidence and acceptance

### T1 — shutdown disarms only its own session (S1)

Claims this plan relies on:

- **C1** — `src/index.ts:149` registers `session_start(_event, ctx)` and ignores the event; `:153` calls `resetSession()`; the seam is installed from the widget factory at `:174-194` with `dispose` at `:186-192`. `src/index.ts:201-209` registers `session_shutdown(_event, ctx)`, ignores the event, captures only `hadSeam`, and unconditionally calls `resetSession()` (`:113` releases the row through `release()` `:95-111`, clears the revert timer, detaches subscriptions, disposes the seam, clears `publisher`/`rollup`, resets the rule) before clearing the widget.
- **C2** — pi 1.10.0 event types: `SessionStartEvent` (`@earendil-works/pi-coding-agent/dist/core/extensions/types.d.ts:615-621`) carries `reason: "startup"|"reload"|"new"|"resume"|"fork"` and optional `previousSessionFile`; `SessionShutdownEvent` (`:677-682`) carries `reason: "quit"|"reload"|"new"|"resume"|"fork"` and optional `targetSessionFile`. Neither carries a session id; `ExtensionContext` (`:239-249`) exposes `sessionManager: ReadonlySessionManager`, whose `session-manager.d.ts:178` includes `getSessionId`, `getSessionFile` and `getSessionName`. Context getters assert the runner is active (`runner.js:628-652`, `assertActive` `:495-499`).
- **C3** — pi 1.10.0 ordering: a reload awaits shutdown on the old runner (`agent-session.js:3168`) before invalidating it (`:3169`) and emitting the new `session_start` (`:3192`); session replacement tears down the outgoing runtime first (`agent-session-runtime.js:120-131`) and creates the new runtime after (`:156-162`, `:180-185`, `:226-231`, `:245-250`, `:262-267`, `:315-320`). No observed path delivers shutdown to a runner that already saw a newer `session_start`; the hazard stays latent as the ledger records (`odd/tasks/pi-orca-status.md:491-492`, L28).
- **C4** — tests: `start`/`shutdown` helpers pass only `{ type: ... }` (`test/extension.test.mjs:66-76`); lifecycle cases (l) `:139`, (p) `:188`, (s) `:245`, (s2) `:267`, (t) `:307`, (u) `:322`, (y) `:398`, (z) `:416`; (q) `:205-217` asserts the handler list. No test exercises a shutdown after a newer start or supplies a session identity.
- **C5** — planned guard (minimal, fail-open):
  - At `session_start`, capture the session id with a guarded read: `ctx.sessionManager.getSessionId()` inside try/catch; store it in the factory closure (`currentSessionId`). A host or test that exposes no `sessionManager` leaves it `undefined`.
  - At `session_shutdown`, read the id the same way. If `currentSessionId` is set and the shutdown's id is not readable or differs from it, return before any side effect (no `resetSession()`, no widget clear, no row release) — the newer session keeps its wrapper. If `currentSessionId` is `undefined` (host without `sessionManager`, existing tests) or the ids match, keep today's unconditional reset and widget clear.
  - A later `session_start` still calls `resetSession()` first (`src/index.ts:153`), so an ignored shutdown leaves no state beyond the next start.
- **C6** — `docs/state-model.md` edge cases list receives one bullet: shutdown disarms only the session its context identifies; a shutdown with a different or unreadable id is ignored.

Acceptance for T1:

- RED first, then GREEN in `test/extension.test.mjs` (extend the `makeCtx` fixture with an optional session id exposed as `ctx.sessionManager.getSessionId()`):
  - start session `s1`, start again as `s2` (the existing re-entry path resets), then deliver shutdown with id `s1`: the newer session keeps its seam and widget — a host status published afterwards is still corrected and the widget is not cleared;
  - shutdown with id matching the current session (`s2`) still resets and clears the widget (existing (l)/(t) semantics with an identity present);
  - a shutdown whose context cannot read an id (getter throws or no `sessionManager`) after a start with an id is ignored, while the existing identity-less tests keep passing unchanged;
  - attempts to read a throwing `sessionManager` getter do not throw out of either handler.
- `npm test` and `npm run typecheck` green.

### T2 — gallery listing and Gentle Hub (S2)

Claims this plan relies on:

- **C7** — the pi packages gallery is populated from npm automatically: `package.json` keywords include `pi-package` (measured via `npm view gentle-pi-orca-status keywords`), the pi docs say "The `pi-package` keyword makes an npm package eligible for discovery in the Pi package gallery" (`M:/Programs/npm/node_modules/@earendil-works/pi-coding-agent/docs/packages.md`), and the page `https://pi.dev/packages/gentle-pi-orca-status` exists showing version `0.1.0` (verified by the parent on 2026-12-15). There is no submission step.
- **C8** — README: `:24-26` "Status: published … on npm"; `:28-61` Install leads with the npm route; `:120-123` Community lists the Gentle Hub through the `gentle-shell-package` topic; a search finds no `pi.dev` mention in the README. The repository topics set are `gentle-pi`, `gentle-shell`, `gentle-shell-extension`, `gentle-shell-package`, `orca`, `pi-extension`, `pi-package`, `gentle-hub-project` (measured with `gh repo view`).
- **C9** — no test pins README content or links: `test/manifest.test.mjs` never reads the README (only a comment at `:32`); a grep for README across `test/` finds only that comment.
- **C10** — issue #9 checklist at freeze: 0.1.0 published (done), pi.dev listing present (verified, automatic), README Install switched to npm (done in PR #11), Gentle Hub confirmation (topics set; discovery eventual).

Acceptance for T2:

- `README.md` Community section gains the pi packages gallery link `https://pi.dev/packages/gentle-pi-orca-status` beside the Gentle Hub line; no other README change.
- Parent checks the Gentle Hub page on the web and records the result (listed vs discovery eventual); if absent, the record says it is eventual and leaves the box unchecked.
- Issue #9 is updated with the verified checkboxes and closed; ledger entry in `odd/tasks/pi-orca-status.md` records the evidence.

## Log

- **L1** (user, verbatim): "dale, vamos en ese orden, recuerda jueces, pero antes de jueces una exploracion para que tu plan sea lo mas acertado"
- **L2** (scope decision): the owner approved the assistant's proposal to take #7 and #9 next in one small PR, then #5; judges and native RDD stay in the loop, with an exploration before the plan.
- **L3** (evidence, 2026-12-15): explorer report `mxpaofw7-b-rj2o` supplied the code, pi 1.10.0 runtime, test and README facts cited in T1/T2.
