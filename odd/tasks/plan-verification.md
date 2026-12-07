# Plan verification campaign — gentle-pi-orca-status

Verify every claim in the 7 planning artifacts against the real sources on this machine, correct what the evidence refutes, move the artifacts into this repository, freeze them in a commit, and only then judge the plan with `funky-judge`. User decision: verify → correct → move → freeze → judge.

## Specs

- **S1** — Every claim in the 7 artifacts must be backed by evidence gathered by exploration from the real source, not by memory. User: "antes, quiero que delegues varias exploraciones a buscar que todo sea veridico".
- **S2** — Judges run only after every document is verified with exploration evidence. User: "despues que todos los docs estén verificados con evidencia de exploraciones, ya ahi podemos lanzar jueces sobre el plan".
- **S3** — Campaign scope, user decision: "Verificar, corregir, mover y congelar". The user selected this frame: "Salida: este repo con `README.md`, `docs/*.md`, `odd/tasks/pi-orca-status.md` commiteados." / "Los jueces reciben `commit:path` + blob hash (regla 10)." / "Incluye los rows J1/J2/J3 en el ledger."
- **S4** — Q1-Q4 are not resolved before the evidence exists. User decision: "Decidir cuando llegue la evidencia", framed as "Primero las 4 exploraciones; después vemos qué parte de Q1-Q4 quedó cubierta por lectura."
- **S5** — The artifacts are moved, not rewritten. Only claims the evidence refutes are edited; the plan is not re-planned. Source of the rule: global memory `gentle-pi-orca-status/doc-locations`, "Mover, no reescribir".
- **S6** — This campaign is the plan's `J1` checkpoint (a feature document exists and no source has landed). Its adjudication is recorded where the artifact lives, per `funky-judge-protocol` rules 7 and 12.

## Tasks

| ID | Spec | Task | Route | Commit |
|---|---|---|---|---|
| T1 | S1 S3 | Verify Orca-source claims (status DB schema, closed 4-state enum, `subagents[]` projection, plugin API v2 contribution points) | `funky-lakra` read-only | `aeccce7` |
| T2 | S1 S3 | Verify pi-core claims (OSC 7501 emission, `Terminal.setProgramStatus` seam, what `agent_settled` publishes) | `funky-lakra` read-only | `aeccce7` |
| T3 | S1 S3 | Verify gentle-pi claims (jobs `JobKind`/`JobStatus`, `gentle-ai:jobs-sidebar`, `gentle-agents\tasks\*.json`, `FINISHED_STATUSES`, `herdr:busy`, `gentle-program-identity.ts`, herdr-first reporting) | `funky-lakra` read-only | `aeccce7` |
| T4 | S1 S5 | Verify migration and structure claims (internal links, declared line and byte volumes, mermaid counts, untracked state, absence of code/tests/CI) | `funky-lakra` read-only | `aeccce7` |
| T5 | S1 S2 | Consolidate evidence into `docs/references.md` as claim → evidence → verdict; every unsupported claim marked | parent | `aeccce7` |
| T6 | S3 S5 | Correct every refuted claim in place, one Log row per correction with its evidence | parent | `aeccce7` |
| T7 | S3 | Add the `J1`/`J2`/`J3` rows to `odd/tasks/pi-orca-status.md` `## Tasks` | parent | `c2cf9c1` |
| T8 | S3 S5 | Move the 7 artifacts into this repository at their mapped destinations | parent | `aeccce7` |
| T9 | S3 | Freeze: commit the artifacts, record every blob hash and its derivation | parent | `e4cb2fb, aeccce7` (hashes recorded at `5b21293`) |
| T10 | S4 | Decide Q1-Q4 from the gathered evidence; anything left open is written as open, with its recipe | parent + user | `c2cf9c1` (Q1/Q2/Q4), `3c3abbf` (Q3) |
| T11 | S2 | `funky-judge` `PAIR` round over the frozen plan, adjudicated and recorded | `jd-judge-a` + `jd-judge-b` | — |
| T12 | S2 | Second round limited to the correction and every row T11 deferred | `jd-judge-a` + `jd-judge-b` | — |

Delivered in commits `e4cb2fb` (`.judge/` ignore rule), `aeccce7` (verified plan, corrections, claim audit,
ledger rows) and `c2cf9c1` (this file). The evidence freeze is `aeccce7`; the judge freeze is a later
commit, taken after the Q5-Q8 decisions.

## Log

- **L1** — User, verbatim: "la idea es dejar el plan lo mas pulido posible, tenemos una skill de funky judge, la cual sirve para juzgar planes y afirmaciones en implementaciones, pero antes, quiero que delegues varias exploraciones a buscar que todo sea veridico, despues que todos los docs estén verificados con evidencia de exploraciones, ya ahi podemos lanzar jueces sobre el plan, te parece bien mi estrategia, o quieres comentarme algo antes?"
- **L2** — Parent assessment given before any dispatch: evidence-before-judges is required by the two-round cap of `funky-judge-protocol` rule 6, not merely preferable; partition by evidence source rather than by document; instrument must be `funky-lakra` because the artifacts and sources sit outside this session's clone and `gentle-ai-explore` has no shell; claims split into factual (explorable), runtime behavioural (needs a run), and decision/rationale (judge territory).
- **L3** — User decision, verbatim option label: "Verificar, corregir, mover y congelar".
- **L4** — User decision, verbatim option label: "Decidir cuando llegue la evidencia".
- **L5** — Observation from the parent's single probe of current state: this repository is on branch `main` with zero tracked files, so the migration has not happened yet; `M:\.pnpm-global\global\v11\11ec6990b19af348b94806a1a05900cf2610d27b622bc1f7b11f2e7c514317d6\node_modules\gentle-pi` still exists; `%APPDATA%\orca\agent-hooks\` holds `last-status.db` with a 593 KB `-wal`.
- **L6** — Evidence result, 2026-12-07. Five read-only passes. The plan's spine held: OSC 7501 is public and already emitted, `Terminal.setProgramStatus` is the single typed seam, the row's terminal transition is `done`/`error`/`idle`, `agentType` comes from the OSC `app` field, `pi` core has no job subsystem, and the store is `meta` + `rows(key, seq, value)` with the payload inside `value`. Eight claims were refuted and corrected: Orca build (1.4.274 → 1.4.292), contribution points (16 → 17), `orca.d.ts:106` (→ 113), the projector comment (absent from every shipped artifact), `isRowHoldingChild` (not an identifier in the build), `paneKey` (`<tabId>:<leafId>`), the wrapper install point (`session_start` → a UI factory), and the ledger's six staging links. Q1 answered without a measurement (deterministic ordering: extensions first, reporter second, so only a wrapper wins), Q2 answered (`working` and `waiting` hold), Q3 blocked (pi emits the root record only), Q4 answered and worse than documented (Orca's managed extension *does* load here).
- **L7** — Environment finding, outside the plan: the installed Orca is incomplete. 3542 of its 7291 unpacked files are missing from disk and from the archive, while every present file matches its declared integrity hash and directory timestamps postdate the file timestamps. That is a broken extraction, not a normal layout, and it blocks five Orca citations until a clean reinstall.
- **L8** — Freeze, 2026-12-07: `aeccce7`, preceded by `e4cb2fb` and followed by `c2cf9c1`. Blob hashes at `aeccce7` (`git ls-tree -r aeccce7`): `README.md` `6ca102e6`, `docs/architecture.md` `0553a351`, `docs/claim-audit.md` `063bfe9d`, `docs/decisions.md` `bd778ed0`, `docs/references.md` `178f2d73`, `docs/state-model.md` `c1df28d3`, `docs/verification.md` `597f1751`. The two `odd/` blobs are **not** in `aeccce7`: `git ls-tree -r aeccce7 -- odd` returns nothing. They were added by `c2cf9c1` (`git ls-tree -r c2cf9c1 -- odd`): `odd/tasks/pi-orca-status.md` `87aa3b25`, `odd/tasks/plan-verification.md` `f1b3147f`.
- **L9** — Owner decisions, verbatim option labels, 2026-12-07: "Declarar 1.4.x sin número, con 1.4.292 como evidencia", "Dejarlas marcadas como no verificables", "Reformularla sobre otro canal". Effects: `decisions.md` gains D10 (support floor is Orca 1.4.x; 1.4.292 is the evidence build; 1.4.274 is history) and D11 (phase 2 is out of scope until a separate investigation produces evidence for an alternative channel); `references.md` states the floor in its header; the ledger's Q3 changes from BLOCKED to DECIDED with that scope. The five Orca sources this install cannot supply stay recorded as unverifiable in `docs/claim-audit.md`, by decision rather than by omission.
