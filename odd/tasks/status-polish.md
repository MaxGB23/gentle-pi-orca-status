# Status polish: counts in the working message and no blank line (#8, #6)

Feature document for the first two 0.2.0 issues, implemented inline on `feat/status-polish`.
No published deliverable in this feature, so there is no J4 row.

## Specs

- **S1** — issue #8, verbatim:

  > feat: keep the counts in the working message while work is pending
  >
  > Today the rule corrects only terminal states (`done`/`idle` → `working` with counts). A `working` status published by the host mid-turn carries `getSessionName()` (the directory name), so the counts are only visible once the turn settles.
  >
  > ## Proposal
  >
  > An additive rule (the S14 option recorded in the ledger) that keeps the counts in the message while the state is `working` and work is pending: no identity change, no new state.
  >
  > ## Notes
  >
  > Enhancement. Part of the 0.2.0 batch.

- **S2** — issue #6, verbatim:

  > fix: the extension draws a blank line above the editor
  >
  > The extension registers its wrapper from a `ui.setWidget` factory whose render returns `[]`. Because it registers at the default placement, pi's widget container inserts a `Spacer(1)` and one blank line shows above the editor while the extension is loaded (judge B-007 in the J3 attack round).
  >
  > ## Expected
  >
  > No extra blank line above the editor while the extension is loaded, or an explicit decision that the line is accepted.
  >
  > ## Notes
  >
  > Cosmetic. Part of the 0.2.0 batch.

## Tasks

| ID | Specs | Route | Commit |
|---|---|---|---|
| T1 | S1 | inline — rule change in `src/rule.ts`, tests in `test/rule.test.mjs` and `test/extension.test.mjs`, docs `README.md`, `docs/state-model.md`, ledger log | 3a30596 (ledger in 67774bc) |
| T2 | S2 | inline — evidence-backed acceptance decision (no source change): ledger log, `docs/architecture.md` note, close issue #6 with the pi source citations | cb49f72 (issue #6 closed; ledger in 67774bc) |
| J1 | — | PAIR judges on this plan before the first source write (`funky-judge-protocol`, `before-code`) | 39c16b0 |
| J2 | — | PAIR judges on the claim-bearing change before the PR opens (`funky-judge-protocol`, `open-change`) | 7314c9d |
| J3 | — | SINGLE closing audit when T1–T2 are done | the commit titled `docs(odd): record J3 closeout adjudication` (see `git log -- odd/tasks/status-polish.md`) |
| T3 | S1, S2 | inline — record commits in this document, update the ledger and issues #6/#8, run `npm test`, `npm run typecheck`, `npm run check:sensitive` | 9051125 (Tasks cells) and the `docs(odd): record J3 closeout adjudication` commit (ledger, T3/J3 evidence) |

## Evidence and acceptance

### T1 — counts in the `working` message (S1)

Claims this plan relies on (C1–C5 cite the tree at the J1 freeze `f79f636`, before T1 `3a30596`; post-T1 anchors: `isReplaceable` `src/rule.ts:58`, `correctionFor` `74`, `replaced = { ...status }` `92`, the reconcile gate `103`, and the restated tests at `test/rule.test.mjs:65`, `96`, `119`):

- **C1** — `src/rule.ts:57-58`: `isTerminal` is `state === "done" || state === "idle"`. `decide` (`src/rule.ts:80-93`) corrects only when `isTerminal(status.state) && hasPendingWork(rollup)` (`src/rule.ts:84`), so a host `working` with pending work is forwarded unchanged and its message stays the session name (`docs/state-model.md:91-92`).
- **C2** — `src/rule.ts:73-77`: `correctionFor` builds `{ ...status, state: "working", message: describeRollup(rollup) }`; `describeRollup` is `src/rollup.ts:122-128` (e.g. `"2 subagents, 1 job"`). Extending the replaceable whitelist to `working` reuses this payload with the state unchanged — no new state, no identity change (`src/seam.ts:53-59` copies only `state` and `message`).
- **C3** — provenance: `decide` stores `lastHost = { ...status }` (`src/rule.ts:82`) and, when it corrects, `replaced = { ...status }` (`src/rule.ts:91`); the revert republishes `replaced` when work drains (`src/rule.ts:113-118`); `takeReplaced` (`src/rule.ts:126-131`) hands it back on shutdown/reload; `reset` (`src/rule.ts:121-124`) clears both. With `working` replaceable, draining republishes the host's own last status. A host status the rule does not correct clears the provenance (`src/rule.ts:84-89`): under the extended whitelist a host `working` while work is pending **is** corrected and becomes the stored provenance — including a host payload identical to our correction; draining then republishes that host payload, never an older `done`/`idle`, and a non-replaceable state (`blocked`, `error`, `clear`) still clears the provenance so nothing is reverted. This keeps guard 1 provenance-based: value equality still never enters the comparison.
- **C4** — `reconcile` (`src/rule.ts:95-119`): the late-raise branch gates on `!replaced && lastHost && isTerminal(lastHost.state)` (`src/rule.ts:101`). It must also accept a `working` `lastHost`, otherwise a raise arriving mid-turn after a host `working` publish is not corrected until the next host publish.
- **C5** — invariants preserved: `error`, `blocked` and `clear` still pass through untouched (`test/rule.test.mjs:52-57`, `test/rule.test.mjs:103-109`); a host status with nothing pending still passes through; `decide` stays pure and does not mutate the host status (`test/rule.test.mjs:64-70`).
- **C6** — the issue's phrase "the S14 option recorded in the ledger" has no source in the pre-existing tree at the J1 freeze `f79f636`: the explorer searched `odd/tasks/pi-orca-status.md`, `odd/tasks/release-prep.md` and `docs/*.md` and found none. At the implementation closeout a tree-wide grep for that phrase only matches inside this document (the S1 verbatim quote and later notes) and in the ledger heading added by T3 (`odd/tasks/pi-orca-status.md:497`). The issue text itself is the requirement; the plan does not cite S14 wording.

Acceptance for T1:

- RED first, then GREEN in `test/rule.test.mjs`:
  - a host `working` with pending work is corrected to `working` with the counts message (state unchanged, identity preserved);
  - a host `working` with `EMPTY_ROLLUP` still passes through untouched;
  - `blocked`, `error`, `clear` with pending work still pass through;
  - a newer host `working` while busy replaces the stored provenance (`test/rule.test.mjs:94-100` restated: draining republishes the host `working` status, never the earlier `done`);
  - a host echo identical to the correction (`test/rule.test.mjs:83-92` restated): draining republishes the host's own payload, not the earlier `done`; separately, a `blocked` host status after a correction still clears provenance so draining publishes nothing;
  - a late raise with a `working` `lastHost` publishes the correction;
  - draining restores the host's `working` message; `takeReplaced` returns the replaced `working` status.
- `test/extension.test.mjs`: an integration case where the host publishes `working` mid-turn with pending work forwards the counts message and restores the host message on drain.
- Existing tests whose premise changes under the new whitelist: `test/rule.test.mjs:52-57`, `:83-92` and `:94-100` (all three listed; the first frozen acceptance missed two of them, see adjudication).
- Docs: `README.md` "What it changes" table gains the mid-turn row; `docs/state-model.md` replaceable-state bullet and publish description updated.

### T2 — the blank line above the editor (S2)

Claims this plan relies on:

- **C7** — `src/index.ts:174` calls `ctx.ui.setWidget(WIDGET_KEY, (tui) => { ... })` with no options argument; the default placement is `aboveEditor` (`@earendil-works/pi-coding-agent@1.10.0/dist/core/extensions/types.d.ts:53-58`), while the installed overload accepts an options third argument (`types.d.ts:119-121`).
- **C8** — pi 1.10.0 interactive mode: `renderWidgets` (`.../dist/modes/interactive/interactive-mode.js:2119-2124`) renders the above-editor container with `spacerWhenEmpty=true, leadingSpacer=true` and the below-editor container with `(false, false)`; `renderWidgetContainer` (`:2126-2138`) adds `new Spacer(1)` when the above container is empty, and a leading `Spacer(1)` when it has widgets. `init` calls `renderWidgets()` once at `:779` ("Initialize with default spacer"). Consequence: the above-editor container carries **one blank row either way** — empty (default spacer) or holding a widget that renders `[]` (leading spacer + zero lines). Moving the extension widget to `belowEditor` therefore does **not** remove the blank line above the editor (JD-A-001).
- **C9** — no test asserts the widget placement/options: the test UI mock's `setWidget(key, content)` ignores a third argument (`test/extension.test.mjs:56`) and only the key is asserted (`test/extension.test.mjs:114-117`). The TUI factory path stays the only route to `tui.terminal` (`README.md:51-52`, `docs/architecture.md:45`).
- **C10** — the blank-line record: `odd/tasks/pi-orca-status.md:489-490` (L28) notes the `render: () => []` widget costs a blank line above the editor; no literal judge identifier for that note exists in the pre-existing tree: a tree-wide case-insensitive grep for the identifier matches only the unrelated finding `JD-B-007` at `odd/tasks/release-prep.md:117` and occurrences inside this document (the S2 verbatim quote and this claim).

Acceptance for T2 (revised after J1 round 1):

- S2's Expected allows "or an explicit decision that the line is accepted". Since the blank row is pi's default above-editor spacer (`interactive-mode.js:779, 2122, 2128-2136`), present with or without the extension, and no extension API removes it, the decision is **accept the line**.
- Deliverables: append the evidence and the acceptance decision to the ledger log (`odd/tasks/pi-orca-status.md`); add the note beside the widget route in `docs/architecture.md`; close issue #6 with these citations.
- No change to `src/index.ts`: passing `{ placement: "belowEditor" }` would change nothing observable and would be dead configuration; no new test asserts a negative the repo cannot observe.

## Adjudication — J1 round 1

- Round: `j1-status-polish` · checkpoint J1 · mode `PAIR` · purpose `refute` · artifact commit `b45c73d243422f939590ca4a5e67c3c40e8b7f66` blob `a14cdd8e0ee5d9d48719229b175a576d51e5afca` (`git rev-parse b45c73d:odd/tasks/status-polish.md`).
- Judges: A `opencode-go/deepseek-v4.1-flash` (`jd-judge-a`), B `opencode-go/muse-spark-1.3-contributor` (`jd-judge-b`), global agent registry. `questions_asked: 8`; `rows_returned: A=6, B=4`.
- `verify`: decision `met` (plan carries citations and a test contract); result — parent ran, before the launch, `git rev-parse b45c73d:odd/tasks/status-polish.md` (output `a14cdd8e…`, exit 0) and read the cited source lines (`sed`/`awk`, exit 0). No gate was certified by a judge; the suite runs in T3.

| Row | Verdict | Severity | Decided by |
|---|---|---|---|
| JD-A-001 | confirmed | CRITICAL | pi 1.10.0 `interactive-mode.js:2122, 2128-2136, 779`: above-editor container always adds `Spacer(1)`; moving to `belowEditor` does not remove the line. T2 rewritten as explicit acceptance (S2 allows it), no source change. |
| JD-A-002, JD-B-001 | confirmed (omission); guard-1 claim partial | CRITICAL | `test/rule.test.mjs:83-92` premise flips under the working whitelist (deterministic: `published.length` becomes 1, not 0). Guard 1 stays provenance-based: a replaceable host `working` becomes the provenance, so a drain restores the host's own payload; a non-replaceable state still clears it. The post-drain `working` state is unchanged from pre-existing pass-through for that host input; no new state. Acceptance now lists all three tests. |
| JD-A-004, JD-B-002 | confirmed | WARNING | expression `isTerminal(lastHost.state)` is at `src/rule.ts:101`, not `:103-104`. C4 corrected. |
| JD-A-003, JD-B-003 | confirmed | WARNING | ranges corrected: `replaced = { ...status }` at `src/rule.ts:91`; `takeReplaced` `126-131`; `correctionFor` `73-77`; `describeRollup` `src/rollup.ts:122-128`; mutation test `test/rule.test.mjs:64-70`. |
| JD-A-005 | confirmed | SUGGESTION | `decide` spans `src/rule.ts:80-93`; corrected in C1/C2. |
| JD-A-006, JD-B-004 | confirmed | SUGGESTION | self-referential sweep wording; C6/C10 reworded to "outside this document's own quote and notes". |

- Mapping `Qk` → rows: Q1 → JD-A-003, JD-A-004, JD-A-005, JD-B-002, JD-B-003; Q2 → JD-A-005; Q3 → JD-A-002, JD-A-006, JD-B-004; Q4 → no row; Q5 → JD-A-001; Q6 → JD-A-001, JD-A-002, JD-B-001; Q7 → JD-B-001; Q8 → no row. No row was deferred; no extra row was returned.

## Adjudication — J1 round 2

- Round: `j1-status-polish-r2` · checkpoint J1 · mode `PAIR` · purpose `refute` · artifact commit `f79f636f687a2d88a2539221af7a38627038d8a0` blob `a45d5c97e5df50a889243af61d443168efa68123` (`git rev-parse f79f636:odd/tasks/status-polish.md`).
- Scope (rule 6): corrections made after round 1; round 1 deferred no row.
- Judges: A `opencode-go/deepseek-v4.1-flash` (`jd-judge-a`), B `opencode-go/muse-spark-1.3-contributor` (`jd-judge-b`). `questions_asked: 6`; `rows_returned: A=3, B=0`.
- `verify`: decision `met`; result — parent re-read the corrected citation lines and the blob before the launch (`git rev-parse HEAD:odd/tasks/status-polish.md` → `a45d5c97…`, exit 0; `sed` line reads, exit 0). No gate certified by a judge.

| Row | Verdict | Severity | Decided by |
|---|---|---|---|
| JD-A-001 | confirmed | WARNING | C10's sweep matched the claim's own line; reworded to name both in-document occurrences (S2 quote and the claim itself). |
| JD-A-002 | confirmed | WARNING | L4 miscounted duplicate pairs and flattened a compound verdict; reworded below (four duplicate pairs, six distinct findings, guard-1 part partial). |
| JD-A-003 | confirmed | SUGGESTION | C6 wording omitted the L3 log occurrence; corrected to name the three in-document lines. |

- Mapping `Qk` → rows: Q1 → no row; Q2 → no row; Q3 → no row; Q4 → no row; Q5 → JD-A-002; Q6 → JD-A-001, JD-A-003. No deferred rows; no extras.
- These round-2 corrections are applied without a third judged round (funky-judge-protocol rule 6 cap of two rounds per artifact); each is a wording/record fix with no new premise.

## Adjudication — J2 round 1

- Round: `j2-status-polish` · checkpoint J2 · mode `PAIR` · purpose `refute` · artifact `notes/pr-status-polish.md` (untracked working file, `commit: none`), sha256 `dab0afd2880d4643c1301b9c551fcc4ad255e787b4a1a0d275f60f212d43416f` (`sha256sum notes/pr-status-polish.md`), describing range `21aac3e..67774bc`.
- Judges: A `opencode-go/deepseek-v4.1-flash` (`jd-judge-a`), B `opencode-go/muse-spark-1.3-contributor` (`jd-judge-b`). `questions_asked: 10`; `rows_returned: A=1, B=4`.
- `verify`: decision `met`; result — parent ran before the launch: `npm test` (90 tests, 90 pass, 0 fail, 0 skipped), `npm run typecheck` (exit 0), `npm run check:sensitive` (`check-sensitive: 41 file(s) clean (1 skipped)`). These are parent-run gates, not judge certifications.

| Row | Verdict | Severity | Decided by |
|---|---|---|---|
| JD-B-001 | confirmed | WARNING | "state and identity are unchanged" was false as written; the body now scopes the unchanged state to the `working` input and keeps the terminal → `working` correction as before. |
| JD-B-002 | confirmed | WARNING | The two inverted guard-1 expectations (`published.length` 0 → 1 for the host echo and a newer host `working`) are now stated in the body. |
| JD-B-003 | confirmed | SUGGESTION | `reconcile` on a `working` `lastHost` is a new publish path; the stale `src/rule.ts` comment was corrected in code (`4e8a847`) and the body states the new path. |
| JD-B-004 | confirmed | SUGGESTION | `Closes #8` now reads "on merge"; the J2/J3 commit cells are filled by the record commits that carry their adjudication — the J2 cell in `9051125`, the J3 cell in the `docs(odd): record J3 closeout adjudication` commit. |
| JD-A-001 | confirmed | SUGGESTION | The T1 docs line now names the `docs/architecture.md` Decider row that T1 changed. |

- Mapping `Qk` → rows: Q1 → no row; Q2 → JD-B-004; Q3 → JD-B-003; Q4 → JD-B-001; Q5 → JD-A-001; Q6 → no row; Q7 → no row; Q8 → no row; Q9 → no row; Q10 → JD-B-002, JD-B-003, JD-B-004. No deferred rows; no extras.
- Corrections applied without a second judged round on this prose artifact (no new premise introduced).

## Adjudication — J3 round 1

- Round: `j3-status-polish` · checkpoint J3 · mode `SINGLE` · purpose `cover` · artifact commit `90511251d2a2f793c8d8950a316f5fb39678aa68` blob `e29429adb2c4f8bd5257d13993187c59d4b2a8dd` (`git rev-parse 9051125:odd/tasks/status-polish.md`), range `21aac3e..9051125`.
- Judge: A `opencode-go/deepseek-v4.1-flash` (`jd-judge-a`). `questions_asked: 6`; `rows_returned: A=8`.
- `verify`: decision `met`; result — parent ran at `9051125`: `npm test` (90 tests, 90 pass, 0 fail, 0 skipped), `npm run typecheck` (exit 0, `tsc --noEmit`), `npm run check:sensitive` (`check-sensitive: 41 file(s) clean (1 skipped)`). Parent-run gates, not judge certifications.

| Row | Verdict | Severity | Decided by |
|---|---|---|---|
| JD-A-001 | confirmed | WARNING | Ledger commit `67774bc` is now named in the T1/T2 commit cells. |
| JD-A-002 | confirmed | WARNING | T3's cell now names `9051125` and the J3 closeout record commit; this record and the ledger carry the T3/J3 evidence. |
| JD-A-003 | confirmed | WARNING | The T1 claims are now marked as pre-T1 citations at J1 freeze `f79f636`, with post-T1 anchors listed. |
| JD-A-004 | confirmed | WARNING | C6 and L3 reworded: the pre-existing tree at `f79f636` had no S14; at closeout the occurrences are this document's and the ledger heading at `odd/tasks/pi-orca-status.md:497`. |
| JD-A-005 | confirmed | WARNING | JD-B-004's fact now names the commits that fill the J2/J3 cells (`9051125` and the J3 closeout record commit). |
| JD-A-006 | confirmed | WARNING | L6 names the worker and parent runs; L8 records the parent-run gates at `9051125` (after `4e8a847`). |
| JD-A-007 | confirmed | SUGGESTION | J2 mapping now assigns Q5 → JD-A-001. |
| JD-A-008 | confirmed | WARNING | The ledger gains a closeout/J3 entry and records issue #8 as open until the PR merges. |

- Mapping `Qk` → rows: Q1 → JD-A-001; Q2 → JD-A-004; Q3 → no row; Q4 → JD-A-006; Q5 → JD-A-007; Q6 → JD-A-001, JD-A-002, JD-A-005, JD-A-008. No extras.
- Corrections applied without a second judged round on this closeout record (wording and record fixes; no new premise).

## Log

- **L1** (user, verbatim): "dale, arranca con esos, pero apoyate de funky judge, para revisar el plan antes de implementar y atacar afirmaciones falsas, ademas de subagentes verify cuando sea necesario y rdd, esto es nativo de odd, los jueces son adiciones mias"
- **L2** (scope decision): the owner approved the assistant's proposal to start the 0.2.0 batch with issues #8 and #6 in one small PR (then #7, #5, and #15 separately).
- **L3** (evidence, 2026-12-15): explorer report `mxp8rp2p-2-ltpi` mapped the pipeline facts and pi sources now cited in T1/T2; it found no `S14` occurrence in the pre-existing files (the ledger heading added later by T3 and this document's own text are the only occurrences).
- **L4** (J1 round 1 adjudication, 2026-12-15): 10 rows across 8 questions; four cross-judge duplicate pairs (JD-A-002/JD-B-001, JD-A-003/JD-B-003, JD-A-004/JD-B-002, JD-A-006/JD-B-004), six distinct findings; the guard-1 part of JD-A-002/JD-B-001 was judged partial, the rest confirmed. T2 rewritten from a `belowEditor` placement change to an evidence-backed acceptance because pi's above-editor container adds the blank row even when empty; T1 acceptance now lists `test/rule.test.mjs:83-92` and restates guard 1; citation ranges and two self-referential sweeps corrected. Verdict files were written to `.judge/j1-status-polish/` (gitignored) after both judges returned.
- **L5** (J1 round 2 adjudication, 2026-12-15): 6 questions, 3 rows (A=3, B=0), all confirmed: C10 and C6 self-matching sweep wording and L4 duplicate count corrected directly under the two-round cap. Verdict files in `.judge/j1-status-polish-r2/` (gitignored). Plan froze for implementation at the round-2-corrected commit.
- **L6** (T1/T2 implementation, 2026-12-15): T1 in commit `3a30596` (worker `gentle-ai-worker`, `mxp9o8e1-7-cl6q`): `isTerminal` → `isReplaceable` (`done`/`idle`/`working`) in `src/rule.ts`; the worker observed RED (7 failing cases, 42 focused tests) then GREEN, and reported `npm test` 90/90 and `npm run typecheck` exit 0; the parent re-ran `npm test` (90/90), `typecheck` and `check:sensitive` (41 files clean) on that tree. T2 in commit `cb49f72`: evidence-backed acceptance of pi's default above-editor spacer in `docs/architecture.md`; issue #6 closed with the pi citations. Ledger and Tasks evidence in `67774bc`.
- **L7** (J2 round 1 adjudication, 2026-12-15): 10 questions, 5 rows (A=1, B=4), all confirmed and corrected: body scope of "unchanged" fixed, inverted guard-1 expectations and the new reconcile publish path stated, `docs/architecture.md` Decider row named under T1, `Closes #8` marked as closing on merge, and the stale `src/rule.ts` late-raise comment fixed in `4e8a847`. Verdict files in `.judge/j2-status-polish/` (gitignored).
- **L8** (J3 round 1 adjudication and T3 gates, 2026-12-15): 6 questions, 8 rows (A=8), all confirmed and corrected as recorded above; parent ran at `9051125`: `npm test` 90/90/0/0, `npm run typecheck` exit 0, `npm run check:sensitive` → `check-sensitive: 41 file(s) clean (1 skipped)`. Issue #6 closed after T2; issue #8 is open and closes on the PR merge. Verdict file in `.judge/j3-status-polish/` (gitignored).
