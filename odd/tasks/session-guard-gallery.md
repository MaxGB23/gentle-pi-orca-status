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
| T1 | S1 | inline — session identity guard in `src/index.ts`, tests in `test/extension.test.mjs`, docs `docs/state-model.md` edge bullet | d8239f1 (follow-up 75562c7) |
| T2 | S2 | inline — README Community mention of the pi packages gallery, Gentle Hub check, close issue #9, ledger log | 2940989 |
| J1 | — | PAIR judges on this plan before the first source write (`funky-judge-protocol`, `before-code`) | 517f481 |
| J2 | — | PAIR judges on the claim-bearing change before the PR opens (`funky-judge-protocol`, `open-change`) | c757e91 |
| J3 | — | SINGLE closing audit when T1–T2 are done | the commit titled `docs(odd): record J3 closeout adjudication for session guard` (this record commit) |
| T3 | S1, S2 | inline — record commits in this document and the ledger, run `npm test`, `npm run typecheck`, `npm run check:sensitive`, `npm pack --dry-run` (README changes; `CONTRIBUTING.md:13`) | closeout snapshot `d728615` + the `docs(odd): record J3 closeout adjudication for session guard` commit |

## Evidence and acceptance

### T1 — shutdown disarms only its own session (S1)

Citations in C1, C4, C5, C8 and the acceptance target the tree at the J1 plan freeze `1fea12c` (pre-T1/T2). Post-change anchors in the frozen tree `d728615`: `src/index.ts:40` `readSessionId`, `:168` `session_start`, `:222` `session_shutdown`, `:129` `resetSession`; `test/extension.test.mjs:75/81` helpers, `:148` (l), `:197` (p), `:254` (s), `:316` (t), `:407` (y), `:425` (z); `README.md:122` now carries the pi.dev link.

Claims this plan relies on:

- **C1** — `src/index.ts:149` registers `session_start(_event, ctx)` and ignores the event; `:153` calls `resetSession()`; the seam is installed from the widget factory at `:174-194` with `dispose` at `:186-192`. `src/index.ts:201-209` registers `session_shutdown(_event, ctx)`, ignores the event, captures only `hadSeam`, and unconditionally calls `resetSession()` (`:113` releases the row through `release()` `:95-111`, clears the revert timer, detaches subscriptions, disposes the seam, clears `publisher`/`rollup`, resets the rule) before clearing the widget.
- **C2** — pi 1.10.0 event types: `SessionStartEvent` (`@earendil-works/pi-coding-agent/dist/core/extensions/types.d.ts:615-621`) carries `reason: "startup"|"reload"|"new"|"resume"|"fork"` and optional `previousSessionFile`; `SessionShutdownEvent` (`:677-682`) carries `reason: "quit"|"reload"|"new"|"resume"|"fork"` and optional `targetSessionFile`. Neither carries a session id; `ExtensionContext` (`:239-249`) exposes `sessionManager: ReadonlySessionManager`, whose `session-manager.d.ts:178` includes `getSessionId`, `getSessionFile` and `getSessionName`. Context getters assert the runner is active (`runner.js:628-652`, `assertActive` `:495-499`).
- **C3** — pi 1.10.0 ordering and instance boundary: a reload awaits shutdown on the old runner (`agent-session.js:3168`) before invalidating it (`:3169`), clears the extension cache (`resource-loader.js:378-382`, `clearExtensionCache()` when `this.loaded`), calls `_buildRuntime` at `agent-session.js:3185` — whose definition creates a new `ExtensionRunner` at `:3144` — and emits the new `session_start` at `:3192`; session replacement tears down the outgoing runtime first (`agent-session-runtime.js:120-131`) and creates the new runtime after (`:156-162`, `:180-185`, `:226-231`, `:245-250`, `:262-267`, `:315-320`). A delayed shutdown from an old runner reaches the old extension instance (its own closure state), not the new instance, so reload's reused session id does not disarm the newer instance. No observed path delivers shutdown to an instance that already saw a newer `session_start`; the hazard stays latent as the ledger records (`odd/tasks/pi-orca-status.md:491-492`, L28). Same-id stale shutdown on the *same* instance would be indistinguishable through the event payload (C2 has no correlation token) — a documented limitation, not guarded.
- **C4** — tests: `start`/`shutdown` helpers pass only `{ type: ... }` (`test/extension.test.mjs:66-76`); lifecycle cases (l) `:139`, (p) `:188`, (s) `:245`, (s2) `:267`, (t) `:307`, (u) `:322`, (y) `:398`, (z) `:416`; (q) `:205-217` asserts the handler list. No test exercises a shutdown after a newer start or supplies a session identity.
- **C5** — planned guard (minimal, fail-open, with explicit lifecycle):
  - Factory closure gains `let currentSessionId: string | undefined;`.
  - Guarded read helper: `readSessionId(ctx)` wraps the whole access — the `ctx.sessionManager` getter (which throws when the runner is inactive, `runner.js:649-652`, `assertActive` `:495-499`) and the `.getSessionId()` call — in one try/catch and returns a non-empty string or `undefined`. Both handlers call it inside that helper, so no ctx getter throw escapes a handler; in the shutdown handler the guard read happens before any other `ctx` access.
  - At `session_start`: call `resetSession()` first, then **always** assign `currentSessionId = readSessionId(ctx)` — a later start whose read fails overwrites an older id with `undefined`.
  - At `session_shutdown`: when `currentSessionId !== undefined`, read the shutdown id; if it is unreadable or differs from `currentSessionId`, return before any side effect (no `resetSession()`, no widget clear, no row release). Otherwise run today's path — `resetSession()`, then `currentSessionId = undefined`, then the best-effort widget clear when `hadSeam`. When `currentSessionId === undefined` (host without `sessionManager`, existing tests, identity-less start), keep today's unconditional reset.
  - Tradeoff (JD-B-003, JD-B-R2-03): with a recorded id, an unreadable shutdown is ignored on purpose — the newer session keeps its wrapper, and the next `session_start` calls `resetSession()` itself, while a process quit ends the extension. Cleanup on an unreadable ctx is given up in favour of S1's "a newer session keeps its wrapper". Symmetrically, when a start itself exposes no readable id, `currentSessionId` is `undefined` and shutdowns take today's unconditional reset: with the exposed event fields (C2) a stale shutdown in that state cannot be distinguished from the current session's own; the fallback keeps identity-less hosts and tests working and is documented as the boundary of the guard.
  - Widget dispose needs no guard change: `src/index.ts:186-192` already compares `disposeSeam === cleanup`; `resetSession()` clears `disposeSeam` before calling the old cleanup (`:121-128`), so a stale dispose from an older widget calls only its own old `cleanup()` through the `else` branch. That disposer is idempotent: `src/seam.ts:66-74` starts with `if (!active) return;` and only restores a later wrapper when `terminal.setProgramStatus === wrapped`. No `resetSession()` runs for a stale dispose (JD-B-002 refuted by these facts; acceptance adds a test proving it).
- **C6** — `docs/state-model.md` edge cases list receives one bullet: shutdown disarms only the session its context identifies; with a recorded session id, a shutdown with a different or unreadable id is ignored; a start with no readable id clears the record and shutdowns then reset unconditionally (documented boundary).

Acceptance for T1:

The tests pin the guard contract for a host that reuses one extension instance across sessions and exposes session ids; pi 1.10's own boundary (C3) keeps a same-id reload shutdown on the old instance, and a same-id stale shutdown on the same instance cannot be distinguished through the exposed fields — stated as the boundary, not tested as guarded.

- RED first, then GREEN in `test/extension.test.mjs` (extend the `makeCtx` fixture with an optional session id exposed as `ctx.sessionManager.getSessionId()`, including a throwing getter variant):
  - start session `s1`, start again as `s2`, then deliver shutdown with id `s1`: the newer session keeps its seam and widget — a host status published afterwards is still corrected and the widget is not cleared;
  - shutdown with id matching the current session (`s2`) still resets and clears the widget (existing (l)/(t) semantics with an identity present);
  - start with id `s1`, then a start whose context has no `sessionManager` (or throws): `currentSessionId` becomes `undefined` and a subsequent identity-less shutdown resets as today (documented boundary: a stale shutdown in this state is indistinguishable);
  - a shutdown whose context cannot read an id after a start with an id is ignored; a throwing `sessionManager` getter does not throw out of either handler;
  - a stale widget dispose of the older widget after a newer start leaves the newer seam and widget intact (ownership check);
  - existing identity-less tests keep passing unchanged.
- `docs/state-model.md` edge bullet present and verified by reading the file.
- `npm test`, `npm run typecheck`, `npm run check:sensitive` green.

### T2 — gallery listing and Gentle Hub (S2)

Claims this plan relies on:

- **C7** — repo facts: `package.json` keywords include `pi-package` (`npm view gentle-pi-orca-status keywords` output includes it), and the installed pi docs say "The `pi-package` keyword makes an npm package eligible for discovery in the Pi package gallery" (`M:/Programs/npm/node_modules/@earendil-works/pi-coding-agent/docs/packages.md`); no submission step is documented there. Parent-verified external observation (2026-12-15, not corroborable from the repo): fetching `https://pi.dev/packages/gentle-pi-orca-status` returned a page showing version `0.1.0`. JD-B-005 wording corrected: "eligible by keyword" plus the fetched page, not a repo-provable "no submission step".
- **C8** — README: `:24-26` "Status: published … on npm"; `:28-61` Install leads with the npm route; `:120-123` Community lists the Gentle Hub through the `gentle-shell-package` topic; a search finds no `pi.dev` mention in the README. The repository topics set are `gentle-pi`, `gentle-shell`, `gentle-shell-extension`, `gentle-shell-package`, `orca`, `pi-extension`, `pi-package`, `gentle-hub-project` (measured with `gh repo view`).
- **C9** — no test pins README content or links: `test/manifest.test.mjs` never reads the README (only a comment at `:32`); a grep for README across `test/` finds only that comment.
- **C10** — issue #9 body at freeze has all four checkboxes unchecked (`gh issue view 9`, JD-A-005); the evidence behind them: `0.1.0` is published (`npm view`), the gallery page exists (parent fetch, C7), README Install already uses the npm route (`:24-26`, `:28-61`), topics set (`gh repo view`). T2 updates the checkboxes with this evidence and closes the issue.
- **C11** — repository gate: `CONTRIBUTING.md:13` (echoed at `README.md:117`) requires `npm pack --dry-run` when the README changes; T2's README edit triggers it.

Acceptance for T2:

- `README.md` Community section gains the pi packages gallery link `https://pi.dev/packages/gentle-pi-orca-status` beside the Gentle Hub line; no other README change.
- Parent checks the Gentle Hub page on the web and records the result (listed vs discovery eventual); if absent, the record says it is eventual and leaves the box unchecked.
- Attend the repository gate after the README change: `npm run check:sensitive` and `npm pack --dry-run` green (C11).
- Issue #9 is updated with the verified checkboxes and closed; ledger entry in `odd/tasks/pi-orca-status.md` records the evidence.

## Adjudication — J1 round 1

- Round: `j1-session-guard-gallery` · checkpoint J1 · mode `PAIR` · purpose `refute` · artifact commit `1fea12c0aeda68eb4b71df334969b8b1020bc97b` blob `162dbd0839a1622da883c765da24250a82d2a79c` (`git rev-parse 1fea12c:odd/tasks/session-guard-gallery.md`).
- Judges: A `opencode-go/deepseek-v4.1-flash` (`jd-judge-a`), B `opencode-go/muse-spark-1.3-contributor` (`jd-judge-b`). `questions_asked: 8`; `rows_returned: A=5, B=6`.
- `verify`: decision `met`; result — parent read the cited source lines and blob before the launch (`git rev-parse HEAD:odd/tasks/session-guard-gallery.md` → `162dbd08…`, exit 0; line reads of `src/index.ts`, `types.d.ts`, `agent-session.js`, `agent-session-runtime.js`, `README.md`, `test/extension.test.mjs`). No gate certified by a judge.

| Row | Verdict | Severity | Decided by |
|---|---|---|---|
| JD-A-001, JD-B-001 | omission confirmed; disarm claim refuted for pi 1.10 | CRITICAL (plan gap) | pi reload clears the extension cache and builds a new `ExtensionRunner` (`resource-loader.js:378-381`, `agent-session.js:3139-3145`) after invalidating the old runner, so a delayed shutdown reaches the old instance only and cannot disarm the newer instance. The plan now states the same-id limitation (events expose no correlation token) and guards different/unreadable ids. |
| JD-B-002 | refuted | — | `src/index.ts:186-192` already scopes reset to `disposeSeam === cleanup`; a stale old-widget dispose runs only its old `cleanup()` (inactive seam). Acceptance adds a test proving it. |
| JD-B-003 | confirmed as intended tradeoff | WARNING | With a recorded id, an unreadable shutdown is ignored so the newer wrapper survives; the next start resets and a quit ends the process. Documented in C5. |
| JD-B-004, JD-A-002 | confirmed | WARNING | C5 now always overwrites `currentSessionId` at every start and clears it on an accepted shutdown; acceptance adds the identity-less-start-after-identified test. |
| JD-B-005 | confirmed | WARNING | C7 and C10 split repo facts from parent-verified external observations. |
| JD-B-006, JD-A-003, JD-A-004, JD-A-005 | confirmed | SUGGESTION/WARNING | Acceptance adds the docs bullet check and the stale-dispose test; T3 and T2 add `npm pack --dry-run` (`CONTRIBUTING.md:13`); C10 now states the issue checkboxes are unchecked at freeze. |

- Mapping `Qk` → rows: Q1 → no row; Q2 → no row; Q3 → JD-B-005; Q4 → JD-A-005; Q5 → JD-A-001, JD-B-001; Q6 → JD-B-006, JD-A-003, JD-A-004; Q7 → JD-A-002, JD-B-002, JD-B-003, JD-B-004; Q8 → no row. No extras.
- Corrections applied in this commit; a second judged round attacks them under rule 6.

## Adjudication — J1 round 2

- Round: `j1-session-guard-gallery-r2` · checkpoint J1 · mode `PAIR` · purpose `refute` · artifact commit `d621ce81abaf20dc91e15a033ce8dbc14ad1de2c` blob `3355c2c12b584d1b1ee99e1431ea1041871d4a13` (`git rev-parse d621ce8:odd/tasks/session-guard-gallery.md`).
- Scope (rule 6): corrections after round 1; round 1 deferred no row.
- Judges: A `opencode-go/deepseek-v4.1-flash` (`jd-judge-a`), B `opencode-go/muse-spark-1.3-contributor` (`jd-judge-b`). `questions_asked: 6`; `rows_returned: A=0, B=5`.
- `verify`: decision `met`; result — parent read the corrected lines (`src/index.ts:112-129`, `agent-session.js:3178-3195`, `resource-loader.js:376-384`, `CONTRIBUTING.md:10-16`, `README.md:115-119`) and the blob before the launch; exit 0. No gate certified by a judge.

| Row | Verdict | Severity | Decided by |
|---|---|---|---|
| JD-B-R2-01 | confirmed | WARNING | `_buildRuntime` creates the new `ExtensionRunner` at `agent-session.js:3144`; `reload()` calls `_buildRuntime` at `:3185` before emitting the start at `:3192`; `clearExtensionCache()` runs when `this.loaded` (`resource-loader.js:378-382`). C3 corrected. |
| JD-B-R2-02 | confirmed | WARNING | The throw comes from the `ctx.sessionManager` getter (`runner.js:649-652`, `:495-499`). C5 now spells out one try/catch around the whole access in `readSessionId(ctx)`, used inside both handlers before any other `ctx` access. |
| JD-B-R2-03 | confirmed as boundary | WARNING | When a start exposes no readable id, the guard necessarily falls back to unconditional reset (a stale shutdown is indistinguishable without a token). C5, C6 and the acceptance state this boundary explicitly. |
| JD-B-R2-04 | partial: wording confirmed, S1 reading corrected | WARNING | The tests exercise the guard contract for a host reusing one instance with distinguishable ids; pi 1.10's new-instance boundary covers reload's same id, and an indistinguishable same-id stale shutdown is written as a limitation. Acceptance text now says this. |
| JD-B-R2-05 | confirmed | SUGGESTION | C5 now cites the idempotent disposer (`src/seam.ts:66-74`) and `resetSession()` clearing `disposeSeam` (`src/index.ts:121-128`) behind the stale-dispose refutation. |

- Mapping `Qk` → rows: Q1 → JD-B-R2-01; Q2 → JD-B-R2-01, JD-B-R2-05; Q3 → JD-B-R2-02, JD-B-R2-03; Q4 → JD-B-R2-04, JD-B-R2-05; Q5 → no row; Q6 → no row. No extras.
- These corrections are applied without a third judged round (rule 6 cap of two rounds per artifact); each is a citation, wording or boundary statement, with no new premise beyond the cited source facts.

## Adjudication — J2 round 1

- Round: `j2-session-guard-gallery` · checkpoint J2 · mode `PAIR` · purpose `refute` · artifact `notes/pr-session-guard.md` (untracked, `commit: none`), sha256 `fa21fad5e512bdeba6b348c79403bcb345d6c6b78dfa47ee925e933193b96ade` (`sha256sum notes/pr-session-guard.md`), describing range `cbbebb4..fa655a1`.
- Judges: A `opencode-go/deepseek-v4.1-flash` (`jd-judge-a`), B `opencode-go/muse-spark-1.3-contributor` (`jd-judge-b`). `questions_asked: 10`; `rows_returned: A=1, B=0`.
- `verify`: decision `met`; result — parent ran before the launch: `npm test` (96 tests, 96 pass, 0 fail, 0 skipped), `npm run typecheck` (exit 0), `npm run check:sensitive` (`check-sensitive: 42 file(s) clean (1 skipped)`), `npm pack --dry-run` (8 files, 13.4 kB). Parent-run gates, not judge certifications.

| Row | Verdict | Severity | Decided by |
|---|---|---|---|
| JD-A-001 | confirmed | WARNING | The body's "listing is automatic" overstated the premise; reworded to state the observed page (0.1.0) and the docs' "eligible for discovery" wording with no documented submission step. |

- Mapping `Qk` → rows: Q1 → no row; Q2 → no row; Q3 → no row; Q4 → no row; Q5 → no row; Q6 → no row; Q7 → no row; Q8 → JD-A-001; Q9 → no row; Q10 → no row. No extras.
- Corrections applied without a second judged round on this prose artifact.
- Native RDD review `review-4876c8930008bdd5` approvals: R2-001 (case (ab) now checks the newer session's widget list) and R2-002 (the `currentSessionId` clear in `resetSession()` is commented) fixed in `75562c7`.

## Adjudication — J3 round 1

- Round: `j3-session-guard-gallery` · checkpoint J3 · mode `SINGLE` · purpose `cover` · artifact commit `d72861531751ccfaaa52f20ef49f222ff4e796af` blob `b249f659cb209ee2ca0bf9a9527aa06853d3fae4` (`git rev-parse d728615:odd/tasks/session-guard-gallery.md`), range `cbbebb4..d728615`. The J3 audit was pending at that freeze; this section records it.
- Judge: A `opencode-go/deepseek-v4.1-flash` (`jd-judge-a`). `questions_asked: 6`; `rows_returned: A=6`.
- `verify`: decision `met`; result — parent ran at `d728615`: `npm test` (96 tests, 96 pass, 0 fail, 0 skipped), `npm run typecheck` (exit 0), `npm run check:sensitive` (`check-sensitive: 42 file(s) clean (1 skipped)`), `npm pack --dry-run` (8 files, 13.5 kB). Parent-run gates, not judge certifications.

| Row | Verdict | Severity | Decided by |
|---|---|---|---|
| JD-A-001 | confirmed | WARNING | L6 and the ledger now say the Gentle Hub entry was not observed in the pre-publication snapshot (`synced_at 2026-12-12`); no later snapshot was fetched. |
| JD-A-002 | confirmed | WARNING | The ledger entry now states issue #7 is OPEN and closes on the merge of PR #21. |
| JD-A-003 | confirmed | WARNING | Ledger wording corrected to the observed page plus the docs' "eligible for discovery" (no documented submission step). |
| JD-A-004 | confirmed | WARNING | The J3/T3 cells now name `d728615` and this record commit (which carries the title named in the cell); this section states the audit was pending at the freeze. |
| JD-A-005 | confirmed | SUGGESTION | Gate results are now recorded against `d728615` itself; the unreachable pre-amend hash is gone. |
| JD-A-006 | confirmed | WARNING | The plan now marks C1/C4/C5/C8/acceptance as citations of the J1 freeze `1fea12c` and lists the post-change anchors in `d728615`. |

- Mapping `Qk` → rows: Q1 → JD-A-002, JD-A-004, JD-A-006; Q2 → JD-A-005; Q3 → JD-A-001, JD-A-003; Q4 → JD-A-005; Q5 → JD-A-001, JD-A-002, JD-A-004; Q6 → JD-A-003. No extras.
- Corrections applied without a second judged round on this closeout record (record and wording fixes; no new premise).

## Log

- **L1** (user, verbatim): "dale, vamos en ese orden, recuerda jueces, pero antes de jueces una exploracion para que tu plan sea lo mas acertado"
- **L2** (scope decision): the owner approved the assistant's proposal to take #7 and #9 next in one small PR, then #5; judges and native RDD stay in the loop, with an exploration before the plan.
- **L3** (evidence, 2026-12-15): explorer report `mxpaofw7-b-rj2o` supplied the code, pi 1.10.0 runtime, test and README facts cited in T1/T2.
- **L4** (J1 round 1 adjudication, 2026-12-15): 8 questions, 11 rows (A=5, B=6); one row refuted (`dispose` ownership guard), one critical claim reduced to a written limitation (pi reload's new instance boundary), the rest confirmed and corrected in the plan. Verdict files in `.judge/j1-session-guard-gallery/` (gitignored).
- **L5** (J1 round 2 adjudication, 2026-12-15): 6 questions, 5 rows (A=0, B=5), all confirmed or partial and corrected without a third round: C3 reload-build citations fixed, `readSessionId` try boundary specified, the identity-less-start boundary stated, the guard test scope worded, and the idempotent-disposer citation added. Verdict files in `.judge/j1-session-guard-gallery-r2/` (gitignored). Plan frozen for implementation.
- **L6** (T1/T2 implementation, 2026-12-15): T1 in commit `d8239f1` (worker `gentle-ai-worker`, `mxpbh071-g-e1bx`): `readSessionId(ctx)` with one try/catch over the `sessionManager` getter and `getSessionId()`, `currentSessionId` overwritten on every `session_start`, `session_shutdown` returning before any side effect when the recorded id differs or is unreadable, and `resetSession()` clearing the record; worker observed RED (4 focused failures) then GREEN (27 focused, 96 full); the parent moved the id clear into `resetSession()` (so a disposed widget or a failed start also clears it) and re-ran `npm test` (96/96), `typecheck`, `check:sensitive` (42 files clean) and `npm pack --dry-run` (8 files, 13.4 kB). T2 in commit `2940989`: README Community links `https://pi.dev/packages/gentle-pi-orca-status`; the Gentle Hub entry was not observed in the pre-publication snapshot (`/data/gentle-hub.json`, `synced_at 2026-12-12`), the hub states discovery is eventual with no promised schedule, and no later snapshot was fetched; issue #9 closed with the checklist evidence. README test count 90 → 96. Closeout gates run by the parent at `d728615`: `npm test` 96/96, `typecheck` exit 0, `check:sensitive` 42 files clean, `npm pack --dry-run` 8 files 13.5 kB.
- **L7** (J2 round 1 adjudication and RDD advisories, 2026-12-15): 10 questions, 1 row (A=1, B=0), confirmed and corrected in the PR body. Native review `review-4876c8930008bdd5` approved with two advisory suggestions; both fixed in `75562c7` (test (ab) checks the newer widget list; comment on the id clear). Verdict files in `.judge/j2-session-guard-gallery/` (gitignored).
- **L8** (J3 round 1 adjudication and closeout gates, 2026-12-15): 6 questions, 6 rows (A=6), all confirmed and corrected as recorded above; parent ran at `d728615`: `npm test` 96/96/0/0, `typecheck` exit 0, `check:sensitive` 42 files clean (1 skipped), `npm pack --dry-run` 8 files 13.5 kB. Issue #9 closed; issue #7 is OPEN and closes on the merge of PR #21. Verdict file in `.judge/j3-session-guard-gallery/` (gitignored).
