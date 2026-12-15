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
| T1 | S1 | inline — rule change in `src/rule.ts`, tests in `test/rule.test.mjs` and `test/extension.test.mjs`, docs `README.md`, `docs/state-model.md`, ledger log | — |
| T2 | S2 | inline — widget registration in `src/index.ts`, options assertion in `test/extension.test.mjs`, docs note | — |
| J1 | — | PAIR judges on this plan before the first source write (`funky-judge-protocol`, `before-code`) | — |
| J2 | — | PAIR judges on the claim-bearing change before the PR opens (`funky-judge-protocol`, `open-change`) | — |
| J3 | — | SINGLE closing audit when T1–T2 are done | — |
| T3 | S1, S2 | inline — record commits in this document, update the ledger, run `npm test`, `npm run typecheck`, `npm run check:sensitive` | — |

## Evidence and acceptance

### T1 — counts in the `working` message (S1)

Claims this plan relies on:

- **C1** — `src/rule.ts:57-58`: `isTerminal` is `state === "done" || state === "idle"`; `decide` (`src/rule.ts:78-94`) corrects only `isTerminal(status.state) && hasPendingWork(rollup)`, so a host `working` with pending work is forwarded unchanged (its message stays `getSessionName()`, `docs/state-model.md:91-92`).
- **C2** — `src/rule.ts:71-76`: `correctionFor` builds `{ ...status, state: "working", message: describeRollup(rollup) }`; `describeRollup` is `src/rollup.ts:122-127` (e.g. `"2 subagents, 1 job"`). Extending the replaceable whitelist to `working` reuses this payload with the state unchanged — no new state, no identity change (`src/seam.ts:57-59` copies only `state` and `message`).
- **C3** — provenance (`src/rule.ts:62-68`): `decide` stores `replaced = { ...status }` before correcting. With `working` replaceable, draining work republishes the host's own `working` message; `takeReplaced` (`src/rule.ts:129-133`) hands it back on shutdown/reload; `reset` clears it. A newer host `working` while busy replaces the stored provenance, so a later drain restores that newer host status, never an older one (guard 1 stays provenance-based).
- **C4** — `reconcile` (`src/rule.ts:98-118`): the late-raise branch corrects only when `lastHost` is terminal (`isTerminal(lastHost.state)` at `src/rule.ts:103-104`); it must also accept a `working` `lastHost`, otherwise a raise arriving mid-turn after a host `working` publish is not corrected until the next host publish.
- **C5** — invariants preserved: `error`, `blocked` and `clear` still pass through untouched (`test/rule.test.mjs:52-57`, `test/rule.test.mjs:103`); a host status with nothing pending still passes through; `decide` stays pure and does not mutate the host status (`test/rule.test.mjs:66-72`).
- **C6** — the issue's phrase "the S14 option recorded in the ledger" is **not** verifiable in this tree: the explorer searched `odd/tasks/pi-orca-status.md`, `odd/tasks/release-prep.md` and `docs/*.md` before this document existed and found no `S14` occurrence; the only `S14` text in the tree at this commit is the verbatim issue quote in S1. The issue text itself is the requirement; the plan does not cite S14 wording.

Acceptance for T1:

- RED first, then GREEN in `test/rule.test.mjs`:
  - a host `working` with pending work is corrected to `working` with the counts message (state unchanged, identity preserved);
  - a host `working` with `EMPTY_ROLLUP` still passes through untouched;
  - `blocked`, `error`, `clear` with pending work still pass through;
  - a newer host `working` while busy replaces the stored provenance and draining restores that host `working` status;
  - a late raise with a `working` `lastHost` publishes the correction;
  - draining restores the host's `working` message; `takeReplaced` returns the replaced `working` status.
- `test/extension.test.mjs`: an integration case where the host publishes `working` mid-turn with pending work forwards the counts message and restores the host message on drain.
- Existing tests updated only where the new rule changes their premise (`test/rule.test.mjs:52-57` and `:94-100`).
- Docs: `README.md` "What it changes" table gains the mid-turn row; `docs/state-model.md` replaceable-state bullet and publish description updated.

### T2 — no blank line above the editor (S2)

Claims this plan relies on:

- **C7** — `src/index.ts:174` calls `ctx.ui.setWidget(WIDGET_KEY, (tui) => { ... })` with no options argument; the default placement is `aboveEditor` (`@earendil-works/pi-coding-agent/dist/core/extensions/types.d.ts:55-58`), while the installed overload accepts an options third argument (`types.d.ts:119-121`).
- **C8** — pi's interactive mode renders the above-editor container with `spacerWhenEmpty=true, leadingSpacer=true` (`.../dist/modes/interactive/interactive-mode.js:2122`) and the below-editor container with `(false, false)` (`:2123`). `renderWidgetContainer` adds `new Spacer(1)` when empty and a leading spacer when widgets exist (`:2128-2136`), so the above-editor container always adds one blank row; a widget at `belowEditor` that renders `[]` adds no row.
- **C9** — no existing test asserts the widget placement/options: the test UI mock's `setWidget(key, content)` ignores a third argument (`test/extension.test.mjs:56`) and only the key is asserted (`test/extension.test.mjs:114-117`). The TUI factory path must stay the same: it is the only route to `tui.terminal` (`README.md:51-53`, `docs/architecture.md:45`).
- **C10** — the blank-line record: `odd/tasks/pi-orca-status.md:489-490` (L28) notes the `render: () => []` widget costs a blank line above the editor; no literal `B-007` entry exists for it in this tree (the only `B-007` match is the unrelated `JD-B-007` in `odd/tasks/release-prep.md:117`).

Acceptance for T2:

- `src/index.ts:174` passes `{ placement: "belowEditor" }` as the third argument; the seam installation, publisher wiring, dispose and shutdown-clear paths are otherwise unchanged.
- `test/extension.test.mjs` mock records the third argument and case (j) asserts `{ placement: "belowEditor" }`; cases (j), (k), (l), (t), (u) keep passing.
- The visual result follows from the pi source cited in C8; a real-pane confirmation on a running gentle-shell + Orca session stays the owner's check and is recorded as such in the ledger note.

## Log

- **L1** (user, verbatim): "dale, arranca con esos, pero apoyate de funky judge, para revisar el plan antes de implementar y atacar afirmaciones falsas, ademas de subagentes verify cuando sea necesario y rdd, esto es nativo de odd, los jueces son adiciones mias"
- **L2** (scope decision): the owner approved the assistant's proposal to start the 0.2.0 batch with issues #8 and #6 in one small PR (then #7, #5, and #15 separately).
- **L3** (evidence, 2026-12-15): explorer report `mxp8rp2p-2-ltpi` mapped the pipeline facts and pi sources now cited in T1/T2; it found no `S14` occurrence in the tree.
