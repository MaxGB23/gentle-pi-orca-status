# pi-orca-status

**Status:** planning. The repository exists; nothing is published. The execution ledger is this file;
the reference docs sit beside it.
**What it is:** a standalone pi extension that keeps the agent-status row of a terminal accurate for gentle-shell sessions — specifically, it stops the row from going terminal while background work can still resume the session.
**What it is not:** an Orca plugin. Nothing here installs into Orca.

---

## Context (verified, 2026-12-06; re-verified 2026-12-07 against Orca 1.4.292, pi 1.8.0 and gentle-pi 5.1.0-main.a71b949fc184 — full record in `docs/claim-audit.md`)

- Orca (1.4.274 when this was measured; 1.4.292 on this machine today) already renders a state row for
  a gentle-shell pane. The row lives in
  `%APPDATA%\orca\agent-hooks\last-status.db` and carries `agentType: "gentle-shell"`.
- The channel is **OSC 7501** (public spec: https://www.superlogical.com/rex/docs/build/program-status),
  not Orca's private hook protocol. Gentle-shell already emits it: the launcher sets
  `PI_PROGRAM_STATUS_APP=gentle-shell` and `extensions/gentle-program-identity.ts` wraps
  `Terminal.setProgramStatus` to force the identity (never the state).
- pi 1.8.0 owns the state and maps `agent_settled` → the settled run result, which is `done`, `idle`
  **or `error`** (`dist/modes/interactive/program-status-reporter.js:67-69`).
- Therefore the defect is a **settle mapping** defect, not a missing channel: the row goes
  terminal even when subagents, jobs or queued work will resume the session.
- gentle-shell already knows the truth, in three separate places (see S6).

## Specs

**S1 — Scope is the pi side only.** The deliverable is a pi package installed with
`pi install`, loaded by pi (or gentle-shell). Nothing is installed into Orca and no Orca
plugin is authored in this repository.

**S2 — No upstream pull request to gentle-shell.** Owner decision, verbatim:
> "lo unico que no podemos es abrir pr en gentle shell ya que es algo que solo un nicho de usuarios tendrá orca"

An issue report is allowed and expected where a genuine upstream defect exists (see S12).

**S3 — Dedicated repository.** Owner decision, verbatim:
> "será un repo dedicado"

**S4 — Name.** `gentle-pi-orca-status`. Owner decision, verbatim:
> "he pensado en gentle-pi-orca-status, alguien del market de pi podría ver esto y podría tener cosas que en realidad pi limpio no tiene, con gentle-pi / gentle-shell el nombre tal vez sería mas especifico y mejor"

Rationale: the package is functionally gentle-shell-specific. Clean pi has no job registry
(`JobKind`/`JobRecord` do not exist in pi core) and no busy channels, so in plain pi the
package could only be a silent no-op — the worst outcome for someone installing it expecting
a fix. The name must self-select the audience, and provenance is stated in the scope of the
package rather than in the name.

**S4b — Required metadata (the name alone is not enough).**
- `description` names the dependency in one line, e.g. "Accurate Orca agent status for
gentle-shell sessions (requires gentle-pi)". Discovery in https://pi.dev/packages happens by
name and description, so this line carries the honesty obligation.
- `peerDependencies` declares `gentle-pi` with a minimum version next to the host `*` entry. That is a
  declaration, **not** an enforcement: pi suppresses automatic peer installation, so an incompatible
  host does not fail here. The loud failure has to be a load-time check in the entry — one log line and
  a clean return when the gentle-pi channels are absent — and that check is part of T2's acceptance. If a
  runtime import of `gentle-pi` ever lands, it becomes a bundled dependency, not a peer.
- README states, in its requirements section, "requires gentle-shell / gentle-pi >= 5.1.0; in plain pi this package does
nothing" and a non-affiliation notice for both Stably (Orca) and Gentle Programming.
- If the upstream maintainer objects to the embedded package name, rename early: before the
first publish it costs nothing, after it costs a deprecation.

**S5 — Identity is never altered.** The extension must preserve `status.app` exactly as the
host set it and change only `state` and `msg`. A gentle-shell pane must keep appearing as
`gentle-shell`, never as a new `agentType` invented by this package.

**S6 — Busy rollup uses three sources, all in-process.** Counters, not booleans:
1. `pi.events` channel `herdr:busy` — payload `{ active: true, label } | { active: false }`;
   subagents only (gentle-shell `lib/herdr-busy.ts`).
2. `pi.events` channel `gentle-ai:jobs-sidebar` — snapshot
   `{ sessionId, snapshot: { jobs: [{ id, label, kind, startedAt, status, endedAt?, exitCode? }] } }`,
   emitted on every job-registry change. Only finished entries carry `status`, `endedAt` and
   `exitCode`; a running entry has `{ id, label, explicitLabel, kind, startedAt }` and no `status`
   field at all. This covers background commands and CI waits, since CI is modelled as a `command`
   with the wait inside (`gh run watch <id> --exit-status`).
3. `presence/*.header.json` `counts { running, queued, waiting, finished }` — file fallback when
   the event channels are unavailable.

**S7 — Settle rule.** When the state about to be published is terminal (`done` or `idle`) and the
rollup reports pending work, publish `working` instead, with `msg` naming the counts
(e.g. "2 subagents, 1 job"). Precedence: `blocked > working > idle`. The extension never suppresses a genuine `error`. Note that
pi's reporter drops a status that stringifies identically to the previous one
(`dist/modes/interactive/program-status-reporter.js:96-99`), and its cache holds the pre-wrapper value: the wrapper sends the
corrected value once and does not rely on echoing the same payload.

**S7b — Revert rule.** The correction is not finished at settle. When the rollup transitions from non-empty to empty, the extension republishes the last honest terminal state, so a row cannot sit at `working` with nothing pending. Four guards, all mandatory: (1) revert only when this extension wrote the currently published state, tracked by **provenance, not by value** — a newer host status, even one identical to ours, clears the flag and wins; (2) never revert a genuine `error`; (3) publish through the same seam, so `app` and every other field stay untouched; (4) if the terminal state was never corrected, do nothing.

**S7b, scope of the trigger.** The transition exists only where the rollup has a change event: the `herdr:busy` and `gentle-ai:jobs-sidebar` channels. The two file fallbacks (`<agentHome>/gentle-agents/tasks/*.json` and `presence/*.header.json`) emit nothing, so with only those the revert cannot fire and the row can still go stale — that limitation is stated rather than assumed away, and it is why the bus channels are the primary source, not the fallback.

**S8 — Fail-open.** Any failure (missing channel, changed payload shape, unexpected exception)
results in passing the original status through unchanged. The package must never break or
slow a session. No blocking work on the turn path; any timer is `unref()`ed.

**S9 — Distribution.** npm package with the `pi-package` keyword (eligibility for
https://pi.dev/packages), manifest `"pi": { "extensions": [...] }`, host packages declared as
`peerDependencies: "*"`. Installable as `pi install git:github.com/MaxGB23/gentle-pi-orca-status` (private
repository) or from a local checkout with `pi install <path>`. **npm publication is deferred** until a
real-pane verdict on the local install says a release is worth it (L22).
README states non-affiliation with both Stably (Orca) and Gentle Programming (gentle-shell), and
that it relies on Orca's OSC 7501 parsing plus gentle-shell's internal event channels.

**S10 — Verification is observational, not visual.** RED is today's behaviour: a turn ends with a
live background subagent or job and the row reads `done`. GREEN is the same scenario with a
non-terminal row and a `msg` carrying the counts. Both readings come from
`last-status.db` (read-only copy, snapshotted with its `-wal`/`-shm`).

**S11 — Non-goals.** No Orca plugin panel; no persisted job history; no change to gentle-shell's
herdr integration; no attempt to add a fifth agent state.

**S12 — Upstream issue (optional, not a PR).** `herdr:busy` is computed from the subagent task
store only, so background jobs never raise it. Jobs do reach a separate channel
(`gentle-pi:herdr-desktop:jobs`), so the defect is channel-specific rather than "jobs are invisible".
That is a gentle-shell defect that also affects herdr users and is reportable as an issue without
shipping the niche feature.

## Open questions

**Q1 — Ordering. ANSWERED, and the premise was wrong.** There is no race. pi awaits the extension
runner before it emits to the public bus (`dist/core/agent-session.js:761-762`), and the status reporter is
a public listener, so a correction published *on* `agent_settled` is always overwritten by pi's own
`done`. Deterministic ordering, not a measurement: only a wrapper at the seam can win. What still
needs a run is delivery, not ordering — see the emission gate in Q4's note.

**Q2 — Row-holding children. ANSWERED.** The rollup predicate that holds a row open tests
`working` and `waiting`; the projector's state mapper returns `working`, `blocked`, `waiting` or `idle`, and
`null` for `done` and `error`, which drops them. Note these are two different state sets: the
subagent snapshot enum has no `done` or `error`, so the mapper is not reading snapshot records. Note that
`isRowHoldingChild` is **not** an identifier in the shipped build (module-local names are mangled);
the behaviour above was read from the bundled projector instead.

**Q3 — Phase 2 scope. DECIDED: out of scope until it has its own evidence (D11).** Per-child records
cannot come from pi's OSC path: `ProgramStatus` is `{ state, app?, kind?, message? }` only,
`program-status.js` states "Only the root record is supported", and there is no `id`, no `progress` and
no `title` to send. The alternatives — Orca's private hooks, or writing to the store directly — are
unverified, so they are a separate investigation with its own evidence, not a phase of this plan.

**Q4 — Plain pi under Orca. ANSWERED, and the answer is "it interferes".** Orca's managed
`orca-agent-status.ts` **is** installed in this pi home (`~/.pi/agent/extensions`, header
`@orca-managed-pi-extension`) and pi compiled it. The earlier claim that it never loads in a
gentle-shell home is contradicted; the no-op path therefore has a real coexistence problem, not a
theoretical one.

**Q13 — Revert trigger. DECIDED (D12).** The wrapper can publish `working` at settle, but nothing fires when the last subagent or job ends: pi's reporter handles only `agent_start`, `message_end`, `compaction_start`, `compaction_end`, `agent_settled` and `session_info_changed`, and it drops a payload identical to the previous one. The rollup's own transition to empty is therefore the trigger, under the four guards of S7b.

**Q14 — Environment prerequisites. PARTLY RESOLVED (2026-12-14).** The database half is answered: a live snapshot reproduced the two-table schema and shows fresh `gentle-shell` rows, and the five missing shipped files do not affect the runtime, so no reinstall is needed. What remains is one clean gentle-shell home, in any directory, to prove the plain-pi no-op and the coexistence with `orca-agent-status.ts`.

## Reference docs

In the repository root and `docs/`, beside this ledger. They are the reading material for T1-T7; this
file stays the execution ledger (specs, tasks, log).

| File | Role |
|---|---|
| `README.md` | Entry point: problem, install, requirements, limits, non-affiliation. |
| `docs/state-model.md` | Behavioural spec: inputs, precedence table, edge cases. |
| `docs/architecture.md` | Where the extension sits in the status path; rejected shapes; scenarios. |
| `docs/verification.md` | How to prove RED and GREEN by reading Orca's database. |
| `docs/references.md` | Every version-bound claim with path and line, plus what would invalidate the plan. |
| `docs/decisions.md` | Rejected alternatives and their reasons. |
| `docs/claim-audit.md` | The 2026-12-07 verification record: verdict per claim, and what stays unverifiable. |

## Tasks

- [x] T1 — Bootstrap the repository: package skeleton, `pi` manifest, `peerDependencies`, README
      with non-affiliation notice, LICENSE, CI running `tsc --noEmit` on Windows and Linux.
- [x] T2 — Identity-preserving `setProgramStatus` wrapper (S5), with unit tests proving `app` is
      never mutated and `clear` passes through untouched. T2 also carries the load-time compatibility check S4b now requires.
- [x] T3 — Busy rollup with the three sources and defensive parsing (S6), tested against captured
      payload shapes.
- [x] T4 — Settle rule and precedence (S7), the revert rule with its four guards (S7b), including the genuine-`error` case, and a test that a rollup reaching zero republishes the terminal state.
- [x] T5 — Fail-open guard rails (S8) and the no-gs no-op path (Q4).
- [x] T6 — Observational verification harness (S10): read-only `last-status.db` snapshots, RED and
      GREEN procedures documented with their commands.
- [ ] T7 — Release as a remote repository (S9 as amended by L22): push, install instructions verified on a clean
      gentle-shell home.
- [ ] T8 — Draft the upstream issue from S12 for the owner's approval.
- [x] J1 — Judge this plan with `funky-judge` before the first source write: `PAIR`, two blind judges,
      questions enumerated by the parent, adjudication recorded in this file. Round 1 at `5d54acb`, round 2 at `f5d9371`; adjudication in `odd/tasks/plan-verification.md` L10-L12; corrections closed at `9fb49cf`.
- [ ] J2 — Re-run the judge checkpoint on the plan as frozen for the first pull request, and record
      which findings won and which lost.
- [ ] J3 — Closing audit when every `T*` row above is `done`, before the release.

## Log

**L1 (owner, verbatim):** "haremos solo planeacion, será un repo dedicado y me gusta pi-orca-status, aunque creo que orca ya tiene plugins para orca, esto sería mas dedicado a gentle-shell, dime qué opinas del nombre"

**L2 (owner, verbatim):** "veo que gentle shell está preparado para herdr, ya que su creador lo prefiere encima de orca. Parece ser qué en herdr funciona, qué recomiendas, crees que podemos implementarlo para orca? crear un repo para la extension no es ningun problema, lo unico que no podemos es abrir pr en gentle shell ya que es algo que solo un nicho de usuarios tendrá orca."

**L3 (evidence, 2026-12-06):** live read of `last-status.db` shows rows for gentle-shell panes with
`agentType: "gentle-shell"`, states `working` and `done`, payload shaped by Orca's OSC projector.
Env of a live pane carries `ORCA_PANE_KEY`, `ORCA_AGENT_PANE`, `ORCA_AGENT_LAUNCH_TOKEN`,
`ORCA_AGENT_HOOK_PORT=50353`, `TERM_PROGRAM=Orca`.

**L4 (evidence, 2026-12-06):** gentle-shell job model is `JobKind = command | monitor`,
`JobStatus = running | exited | stopped | failed`; records are memory-only, logs live under
`%TMP%\gentle-jobs-*` and are deleted on `session_shutdown`; the only live feed is the
`gentle-ai:jobs-sidebar` bus channel.

**L5 (owner, verbatim):** "he pensado en gentle-pi-orca-status, alguien del market de pi podría ver esto y podría tener cosas que en realidad pi limpio no tiene, con gentle-pi / gentle-shell el nombre tal vez sería mas especifico y mejor"

**L6 (design, 2026-12-06):** name changed from the working `pi-orca-status` to
`gentle-pi-orca-status`. Deciding evidence: pi core has no job subsystem and no busy channels,
so the package has no effect in plain pi and the name must prevent that install. `gentle-orca-status`
was rejected because the project is not upstream and must not borrow the ecosystem prefix while
implying affiliation; `gentle-pi-` names the actual dependency instead.

**L7 (owner, verbatim):** "creaste un plan de odd, pero quiero tener mas docs que nos sirvan de referencia, una planeacion mejor, el odd tiene mas la parte de tareas, he pensado en files con diagramas, arquitectura, etc, pero no sé qué cantidad de files podemos crear para tener mejor orden. He visto que devs usan diagramas, casos de uso, historias de usuarios, prd, requerimientos, etc, este repo no requiere tanto, pero quisiera saber qué recomiendas, esto alimentará mucho mas al odd"

**L8 (design, 2026-12-06; corrected 2026-12-07):** five reference docs — the original text said six,
which counted the README as a reference doc, and `docs/` holds five — chosen by one rule: a doc earns
its own file when
another reader or another moment reads it and the code cannot answer it. No PRD (the README covers
problem and limits), no separate user stories (they are a scenarios table in architecture), no ADR
per decision (one append-only file), no glossary file (it is a table in the state model), and no
binary diagrams (mermaid, so diffs stay reviewable).

**L9 (owner, verbatim, 2026-12-07):** "la idea es dejar el plan lo mas pulido posible, tenemos una
skill de funky judge, la cual sirve para juzgar planes y afirmaciones en implementaciones, pero
antes, quiero que delegues varias exploraciones a buscar que todo sea veridico, despues que todos los
docs estén verificados con evidencia de exploraciones, ya ahi podemos lanzar jueces sobre el plan, te
parece bien mi estrategia, o quieres comentarme algo antes?"

**L10 (owner decisions, verbatim labels, 2026-12-07):** "Verificar, corregir, mover y congelar" and
"Decidir cuando llegue la evidencia".

**L11 (evidence, 2026-12-07):** five read-only explorations (Orca, pi core, gentle-pi, migration, and a
second Orca pass reading the archive directly). Confirmed: the OSC 7501 channel, the single typed
`setProgramStatus` seam, `agent_type` derived from the OSC `app` field, the terminal transition rule
(`done`/`error`/`idle`), the two-table store schema, and that pi core has no job subsystem. Refuted
and corrected: the Orca build is **1.4.292**, not 1.4.274; contribution points are **17**, not 16;
`orca.d.ts:106` is not the state contract; the projector comment quoted in Q2 is not in any shipped
artifact; `paneKey` is `<tabId>:<leafId>`; the extension is installed from a UI factory, not
`session_start`; pi's emitter carries the root record only; and Orca's managed
`orca-agent-status.ts` **does** load here. Orca's install is also incomplete on this machine (3542
of 7291 unpacked files missing), which is why five citations stay unverifiable. Q1, Q2 and Q4 are
answered; Q3 is blocked by pi's root-record-only emitter.

**L12 (migration, 2026-12-07):** the 7 artifacts moved into this repository byte-identically
(sha256 checked against the staging copies). The staging tree under `M:\pruebas` is left in place;
deleting it is the owner's decision.

**L13 (implementation, 2026-12-14):** T1 delivered at `55eca7d` on `feat/package-skeleton`: manifest
with `pi.extensions`, `pi-package` keyword, `peerDependencies` (`@earendil-works/pi-coding-agent: "*"`,
`gentle-pi: ">=5.1.0"`), strict `tsconfig` with `noEmit`, an empty `ExtensionFactory` entry typed
against pi's own declaration, MIT license, CI matrix over ubuntu/windows and node 22/24 running
`npm ci` plus `tsc --noEmit`, and a committed lockfile. **Version drift found while bootstrapping:**
the local harness now runs pi **1.9.0** (the plan cites 1.8.0) with gentle-pi
**5.3.0-main.9e4aed3e13bf** (the plan cites 5.1.0-main.a71b949fc184), and the npm registry publishes
pi **1.10.0** and gentle-pi **5.3.0**. Every gentle-pi citation in `docs/references.md` was read
against 5.1.0-main, so T2 must re-verify the seam, the reporter's event set and dedupe, the identity
wrapper's gating and the two job channels against the builds now installed before any code is written.

**L14 (implementation, 2026-12-14):** T2 delivered at the commit above. `installSeam` follows gentle-pi's own wrapper shape — install inside a `ui.setWidget` factory, dispose on `session_shutdown`, restore only when the method is still ours — and adds the structural identity guard: the outgoing status is a copy of the host's, and only `state` and `message` can come from the decision, so `app` is unreachable to a buggy decider. `clear` bypasses the decision entirely. The entry gates child sessions first, then refuses anything whose `PI_PROGRAM_STATUS_APP` is not `gentle-shell` with one stderr line: that line is the S4b check, because pi suppresses peer installation and the manifest cannot fail loudly on its own. `decideStatus` returns `undefined`; T4 replaces that body, not the seam. One config decision was needed and taken with evidence: `allowImportingTsExtensions` in `tsconfig.json`, because tsc on `nodenext` demands `.js` while Node's type stripping demands the real `.ts` — and gentle-pi itself imports that way (`extensions/gentle-agents.ts:75`), since pi loads these sources through jiti with no build step. 22 tests; five mutations were run by the parent and every one is fatal: a decision that sets `app`, a removed `clear` short-circuit, an unconditional restore, a removed double-install guard, and a dead child guard.

**L15 (delivery shape, 2026-12-14):** the branch passed the ~400 authored-line slice at T2. Recorded
boundaries: **slice 1** `main..e5e88f3` — the plan corrections re-read against pi 1.9.0 and
gentle-pi 5.3.0, the T1 skeleton with its manifest suite and CI, and the Q14 record; **slice 2**
`e5e88f3..a12430d` — the identity-preserving seam, the load-time check and their 22 tests. Delivery
shape when publishing: two chained pull requests in that order. Slice 2 cannot land alone: its tests
load the suite scripts and the `allowImportingTsExtensions` option that slice 1 introduces.

**L16 (implementation, 2026-12-14):** T3 delivered. The evidence changed the design before any line
was written: `herdr:busy` is edge-triggered and `herdrBusyLabel` puts the count inside the label
(`lib/herdr-busy.ts`), so there is no delta to accumulate — the reducer parses the number, and a
duplicated or missed event cannot desynchronise a counter. `active: true` with an unreadable label
counts as one subagent. The job snapshot counts entries without a `status` key; an empty list is
authoritative and clears the count, while a snapshot this parser cannot read leaves the last known
truth in place, because inventing zero from garbage would turn a busy pane idle while work runs.
The presence file always supplies `queued` and `waiting` (no event channel carries them) and supplies
`jobs` only until a snapshot has been seen; its three numbers must all parse, since a partial header
would mix a fresh count with a stale one. `herdrSeen` was designed, found to have no reader, and
removed rather than kept as a dead flag. 12 tests; eleven mutations run by the parent are all fatal.
One of them — loose count validation — survived the first pass and exposed a test of mine that packed
three defects into one payload, so only the first was ever exercised. Split into one defect per
payload, it now fails as it should.

**L17 (implementation, 2026-12-14):** T4 delivered as a pure rule with an injected publisher. Design
notes worth keeping. The precedence `blocked > working > idle` and the "never suppress an error" clause
are one whitelist (`done`/`idle` only), not a chain of conditions. Guard 2 of S7b is enforced *by
construction*: an `error` can never become the replaced status, so there is nothing to revert — I had
written an explicit `if (pending.state === "error") return;` and removed it rather than keep a branch
that no mutation can reach; the comment on the whitelist states guard 2 explicitly instead. Guard 1 is
provenance: any host status the rule does not correct clears the memory, even a payload identical to the
correction it wrote. Guard 3 is satisfied by the caller passing the seam-wrapped method. Guard 4 is the
missing memory. 15 tests; eight mutations. One mutation survived the first pass — clearing the provenance
*before* publishing instead of after — because a passive publisher cannot see the difference. That
survival was the finding: in production the publisher *is* the seam, so `decide` runs synchronously
inside the revert, and a job starting at that instant would have erased the fresh provenance and left the
row at `working` forever. A re-entrant-publisher test now kills that mutation. The bus/presence wiring
and the S8 fail-open rails stay in T5, where the window/exception behaviour belongs.

**L18 (delivery shape, 2026-12-14):** third slice recorded. **slice 3** = `a12430d..d46ab62` — the busy
rollup (`src/rollup.ts`), the settle/revert rule (`src/rule.ts`) and their 27 tests. It is one review
unit on purpose: the rule is the only consumer of the rollup, and reading either alone would hide the
contract between them. T5 will extend this slice rather than start a fourth: the wiring and the S8 rails
are what make the rule reachable, and reviewing a rule that nothing calls would be reviewing a library.
Delivery stays two chained PRs as planned, with slice 3 joining slice 2.

**L19 (implementation, 2026-12-14):** T5 delivered. Evidence used, all read before writing: pi's
`EventBus` is exactly `{ emit(channel, data), on(channel, handler) => unsubscribe }`
(`dist/core/event-bus.d.ts:1-3`); gentle-pi reads presence from two homes
(`lib/tower-presence.ts:17`); and a header validates all four counters as integers
(`lib/orchestrator-presence.ts:109-112`). That last one changed the code: I had validated three, the
test failed, and the format is four — a header that lost a counter is a header from another format, not
three quarters of the truth. Presence headers are read all-or-nothing, the first home with content wins
(otherwise the same session counts twice), hidden files and non-`.header.json` files are skipped, and a
missing directory is a non-answer. The fallback supplies `queued`/`waiting` always and `jobs` only until
a snapshot speaks. The publisher is the seam-wrapped method, so guard 3 of S7b holds by wiring, not by
convention. S8: no timer exists to unref — the presence read happens once on `session_start`, off the
turn path, and handlers are wrapped so a failure can never surface inside another extension's emit. The
plain-pi no-op (Q4) is the S4b line from T2. 10 new tests (69 total). Four of my first mutation attempts
were malformed rather than informative — one still caught its own throw, one disabled a flag instead of
the behaviour, two broke syntax and collapsed the pass count; diagnosing that distinction is why the
mutation pass is worth running.

**L20 (implementation, 2026-12-14):** T6 delivered, and it earned its cost: it found a
**shipping-blocking defect** that 69 green tests could not see. `src/index.ts` exported
`createOrcaStatusExtension` as the default. pi loads the default and calls it as `factory(api)`, discarding
the return value (`dist/core/extensions/loader.js:528`, `:561`), so the package loaded cleanly, registered
zero handlers, installed no seam and reported nothing. Every unit test faked pi and called the factory
itself; the manifest case only proved the file contains `export default`. Fixed by making the default
export the factory (`export default function orcaStatusExtension(pi)`) and pinned by case (q), which
calls the default export exactly as pi does.

The harness itself: `tools/session-harness.mjs` builds a real `AgentSession` over
`SettingsManager.inMemory()` and `SessionManager.inMemory()` — no credentials, no disk writes — and
replaces only the UI. Phase 1 loads the **shipped entry** through `DefaultResourceLoader` with
`additionalExtensionPaths`, which is the route `pi -e` and `pi.extensions` use, and requires the widget
key to appear. Phase 2 proves the wiring through pi's **real** `EventBus`: idle passes through, a busy
rollup turns `done` into `working` with "2 subagents", draining it reverts to the host's state, and a
malformed payload changes nothing and throws nothing. Both phases pass (5/5). pi's real bus differs from
the test fake in one way worth recording: `pi.events.on` wraps handlers in an async adapter that catches
throws and reports them through the extension's `onError` binding instead of the emitter
(`loader.js:436-455`), so a handler failure surfaces as a report, not as an exception.

Exploration that bounded this: pi never runs a `setWidget` factory outside interactive mode
(`runner.js:144` no-op UI, `rpc-mode.js:128-137` factories ignored, `docs/extensions.md:3295`), so a
headless proof had to replace the UI context through `AgentSession.bindExtensions({uiContext, mode})`
(`dist/core/agent-session.d.ts:818`). `tools/status-db.mjs` and `tools/probe-status.mjs` carry the
read-only database side and the interactive transcription probe; the probe's load-order assumption is
recorded as unverified until the first interactive run.

**L21 (J2, 2026-12-14):** blind PAIR on the implementation frozen at `bce2bf9`. `jd-judge-a` and
`jd-judge-b` answered the same nine enumerated questions from the same frame, without seeing each other.
29 rows between them, 3 CRITICAL-or-MAJOR agreements, 2 different CRITICALs. Every claim was verified
before acting; none was rejected.

**Findings that won:**
- **Relabel flips the row terminal** (B, CRITICAL, not found by A). gentle-pi emits `{active:false}` then
  `{active:true,label}` in one synchronous step (`extensions/gentle-agents.ts:2541-2542`); our handler
  applied each event independently, so the revert published `done` while three subagents ran and nothing
  re-corrected it. Reproduced with the shipped functions. Fixed with an `unref()`ed macrotask debounce;
  the harness gained assertion 6 over pi's real bus.
- **Presence pinned the row at `working` forever** (A, CRITICAL; B found the same source as MAJOR on
  freshness). The file was mixed into the counts permanently, so one `queued:1` at start made the revert
  unreachable — the exact defect D12/S7b exists to prevent. Fixed: presence is a real fallback, consulted
  only while no channel has spoken; `running` is no longer mislabelled as a job because it is never
  consulted once subagents are known.
- **Provenance crossed session boundaries** (both, independently, with repros). Fixed with `reset()` at
  every boundary; tests cover re-entry with and without a shutdown.
- **Test (q) was environment-dependent** (both). `GENTLE_PI_AGENTS_CHILD=1 npm test` was 69/70: the one
  test pinning the shipped export could not run in the environment the package is developed in.
- **Presence had no freshness or bounds** (B). Now heartbeat-checked at gentle-pi's two minutes, 256 KiB
  and 128 entries per directory, like upstream's reader.
- **S8 holes in `session_start`** (B): a missing `pi.events`, a throwing `setWidget` or a throwing
  presence reader could throw into the host or leak subscriptions. Guarded.
- **Unpinned guards** (B): throwing unsubscribe and double `session_start` now have tests.
- **Docs that said the opposite of the code** (both): the state-model whitelist was inverted, two
  fallbacks were promised that no code implements, the architecture table promised a job label, and the
  README still said "planning, nothing published" and that the load-time check was pending. All fixed.
- **Published files** (A): `docs/` is now shipped, so the README links resolve.

**Findings recorded instead of fixed:**
- **S4b checks the environment, not the channels** (both). There is no runtime way to probe gentle-pi's
  channels; a gentle-shell host with a pre-5.1.0 gentle-pi loads as a silent no-op. Stated in the README
  and here rather than claimed as enforced.
- **`decide`'s fail-open wrapper is unpinnable through the public surface**: the rule can only throw if
  the rollup reader throws, and the extension's reader cannot. Kept as a defensive guard, like guard 2.
- **The revert cannot fire in file-only homes** (S7b scope, already documented; the presence fix does not
  change it).

**Adjudication note:** the corrections in `fix: apply the J2 correction round` are **unjudged** — the
two-round cap is spent, and a third round is an owner decision. Eight mutations were run on the corrected
code and all are fatal; the second `session_start` test was added because the first version of the
session reset survived mutation.


**L22 (owner decision, 2026-12-14):** distribution changed. Verbatim:
> "Nada de npm, solo repo en remoto. Mañana lo probaré yo en una instalación local en mi orca principal.
> Es un escenario real que nos dará un veredicto para saber si amerita release en npm."

So: a private remote repository (`github.com/MaxGB23/gentle-pi-orca-status`) is the deliverable, and npm is
deferred behind a real-pane verdict. `docs/install-local.md` carries the procedure the owner will run: RED
without the extension, GREEN with it, an idle neighbouring pane as the fallback check, and the read-only
database snapshot as evidence. S9 amended in place; the manifest, peer declarations and `pi-package`
keyword stay, because they are what makes a later npm publication cheap rather than a rewrite.

**L23 (real-pane verdict, owner, 2026-12-15):** GREEN in a real Orca pane, on a local install in the
owner's main Orca. Observed: `working` with counts while a background job or subagent runs; the row
returns to `done` when the work finishes; it goes `working` again when the orchestrator picks the output
up; `done` when that turn ends; `idle` seconds later. Holds while switching tabs. Counts shown by Orca
were `"Trabajando - 2 subage…"`, `"Trabajando - 1 job"` and `"Trabajando - 2 jobs"`, and they add and
subtract correctly as jobs/subagents start and finish. That is the release verdict the plan asked for
(L22), and the first evidence from a real host rather than a test double.

Two corrections and one open observation from the same run:

- **The install command is `gentle-shell`, not `pi`.** A standalone Gentle Shell installation has its own
  agent home (`~/.gentle-shell/agent`, isolated by default per `gentle-shell --help`), so `pi install`
  would land in `~/.pi` and never be seen. README and `docs/install-local.md` corrected.
- **Parallel jobs + subagents showed only one kind of count.** Not a defect: our message is
  `"2 subagents, 1 job"` and Orca renders it as `Trabajando - <message>` truncated at the panel width
  (`2 subage…`), which is why a narrow panel appears to show only subagents or only jobs.
- **`interrupted` appeared once, not reproduced.** Orca's row enum is exactly
  `working|blocked|waiting|done` (`agent-status-types.js:17`), and `interrupted` is a field, not a state
  (`:143`, recorded in `docs/claim-audit.md:35`). pi's wire states are
  `idle|working|blocked|done|error|clear` with `kind: permission|question|auth` for `blocked`
  (`pi-tui/dist/program-status.d.ts`). The rule's whitelist is `done|idle` only, so a `blocked` row — the
  state pi uses while waiting on the user — passes through untouched, which is the specified precedence
  `blocked > working > idle`. No defect is evidenced; recorded as an unexplained observation rather than
  dismissed.

**L24 (observation, 2026-12-15):** the owner saw the gentle-pi-orca-status row vanish after `done` instead
of resting at "inactivo". Traced to the host, not to this package: `idle` is published by pi only on
`reset()` (session switch) or an aborted settle, while a completed turn rests at `done`
(`program-status-reporter.js:66-93`), and the row disappears when `Terminal.stop()` writes
`state: "clear"` on exit or suspend (`pi-tui/dist/terminal.js:376-379`). This extension never publishes
`clear` and passes it through untouched (`seam.ts`), so its only role in the sequence is the reverted
`done` — and the "Completado - gentle-sh…" text is the host's own message (`getSessionName()`), restored
by guard 3. No defect evidenced; the undocumented part (idle semantics) is now written into
`docs/state-model.md`.

**L25 (evidence, 2026-12-15):** `clear` has exactly three callers in pi —
`interactive-mode.js:3794` (process shutdown after `killTrackedDetachedChildren`), `:3884` (Ctrl+Z suspend,
with `ui.start()` + `programResume?.reportAgain()` on resume) and `:4013` (`handleOpenExternalEditor`).
None of them is "a turn ended". So a row that vanishes with the pane still open and no external editor
points either at the session having ended or at Orca dropping the row on its own; the probe transcript
(`tools/probe-status.mjs`) answers it in one session by showing whether a `clear` was forwarded and when.
Recorded together with the design observation that a persistent resting row ("Inactivo") is more
informative than an empty project panel; whether that needs a new rule (publishing `idle` instead of the
host's `done` when nothing is pending) is an owner decision, not a defect.

**L26 (probe transcript, 2026-12-15):** owner ran the probe in a real Orca pane
(`C:/Users/<user>/orca-probe.jsonl`, 10 statuses). Reading: two `working` entries carry our
`"1 job"` message, so the extension corrects in the real host; `app: "pi"` is an artefact of the probe
being innermost (gentle-pi's identity wrapper forces `gentle-shell` outside us); the host publishes
`working` with no message between turns and pi's reporter attaches `getSessionName()`, which is the
directory name the owner saw. **No `clear` was forwarded at all**, so pi never stopped the terminal:
the G row was not withdrawn by pi. When the pane rests, Orca shows its own pi agent-hook row
(π, "Inactivo") — the same one funky-forge shows — instead of the OSC 7501 facet. That is Orca's row
priority, outside S1. The earlier L25 question is settled: no clear, no pi-side defect.

**L27 (owner report, 2026-12-15): removal of the presence source.** After `/resume` into an earlier
session, sending "hola" and "jaja" left the row at `Trabajando - 1 job` indefinitely. Cause: the presence
header was read once at `session_start` and never expired; in a session where no channel ever speaks (a
resumed one), that snapshot was the only source, `hasPendingWork` stayed true, and `S7b`'s revert could
never fire. My J2 fix only covered the case where a channel speaks afterwards. The source is **removed**
(`src/presence.ts`, `applyPresenceCounts`, the fallback field, the `readPresence` option and its eleven
tests). S6 is amended: only the two bus channels feed the rollup. A fallback that cannot be cleared is
worse than none — the spec's "file-only homes go stale" limitation turned out to be the common case.
`test/extension.test.mjs` case (o) now pins that an eventless session receives the host's statuses
untouched. 64 tests green.

**L28 (J3 attack round, 2026-12-15):** two blind adversaries on freeze `1f57e8a`, each told to break the
package rather than review it — judge A on the state machine and parsers, judge B on lifecycle, host
semantics and test honesty. 13 rows (1 CRITICAL, 5 WARNING, 7 SUGGESTION), every one reproduced by the
judge and verified by the parent before acting.

Fixed (with tests and mutations, all fatal):
- **`/reload` stranded a corrected row at `working`** (B, CRITICAL). `session_shutdown` reset the rule
  without republishing the replaced host state. Now `release()` hands the row back through the seam before
  teardown. Case (t).
- **Host disposing the widget without a shutdown** (B). pi does this at the start of a reload; the rule's
  provenance survived and a later drain reverted over a newer host status. The widget `dispose` now runs
  the same session reset. Case (u).
- **`clear` never reset provenance** (A). The seam calls `onClear` before forwarding `clear` untouched.
  Case (v).
- **A raise arriving after the host's settle was never corrected** (A). `reconcile` now corrects a
  terminal `lastHost` when work is pending, with a re-entrancy guard so the correction published through
  the seam is not mistaken for a host status. Case (w).
- **Partial subscription leaked the first handler** (B). Each `events.on` is attempted on its own.
  Case (x).
- **`installSeam` returning a no-op disposer** (A): it now returns `undefined` when it installed nothing,
  so the caller cannot store a no-op over a real disposer. Seam cases (f) and (g) updated.
- **The manifest "every suite" guard was a substring check** (B): a new `test/p.test.mjs` was satisfied
  by `rollup.test.mjs`. Now token-exact.
- Docs: README test count, the removed presence source in `state-model.md`.

Recorded, not changed: `/reload` ordering means README's "load order does not matter" is false when
gentle-pi's identity extension replays a cached corrected status (B) — **superseded 2026-12-15 by the
#5 fix** (see "0.2.0 batch — reload hand-back identity" below); the `render: () => []` widget costs
a blank line above the editor (B); a throwing getter still escapes the reducers, contained by the
callers — "nothing throws" in the rollup header is about our own shapes (A); `session_shutdown` is
session-blind if a host ever delivers shutdown after a newer start (A); timer-clear and coalescing have
no failing test (B). 71 tests green, harness 6/6.

## 0.2.0 batch — working counts and the blank line (2026-12-15)

- **S14 / issue #8 — counts in the `working` message** (T1, commit `3a30596`): `src/rule.ts` replaces
  `isTerminal` with `isReplaceable` (`done`/`idle`/`working`). A host `working` with pending work now
  publishes `working` + `describeRollup` counts instead of the session name; drain restores the host's
  own last status; `blocked`/`error`/`clear` still pass through and clear provenance; `reconcile`
  corrects a late raise from a `working` `lastHost`. Tests 83 → 90 (`test/rule.test.mjs`,
  `test/extension.test.mjs` case (aa)), README mid-turn row, `docs/state-model.md` updated.
- **Issue #6 — blank line above the editor** (T2, commit `cb49f72`): accepted, not a defect of the
  extension. pi 1.10.0 `interactive-mode.js` renders the above-editor container with
  `spacerWhenEmpty=true, leadingSpacer=true` (`:2122`) and adds `new Spacer(1)` when it is empty
  (`:2128-2131`); `init` calls `renderWidgets()` with that default spacer (`:779`). The widget renders
  no lines, so the row count is one with or without it; `belowEditor` would not change that because the
  empty above container still adds its spacer. No code change; closed with the citations.
- Plan and judge record: `odd/tasks/status-polish.md` (J1 PAIR round 1 and round 2 adjudicated; `.judge/`
  working records gitignored).
- J2 PAIR on the PR body (2026-12-15): 10 questions, 5 rows (A=1, B=4), all confirmed and corrected —
  "unchanged" scope, the two inverted guard-1 expectations, the new `reconcile` publish path, the
  `docs/architecture.md` Decider row, and `Closes #8` marked as closing on merge; the stale late-raise
  comment in `src/rule.ts` fixed in `4e8a847`.
- J3 single closing audit (2026-12-15) on the closeout record `9051125`: 6 questions, 8 rows, all confirmed
  and corrected (ledger commit named in T1/T2 cells, T3/J3 record commits and gate runs recorded, pre-T1
  citations marked, S14 wording fixed, J2 mapping fixed). This record commit carries the J3 adjudication.
  Issue #6 closed after T2; issue #8 is open and closes on the merge of PR #20.
- Closeout gates run by the parent at `9051125`: `npm test` 90 tests / 90 pass / 0 fail / 0 skipped,
  `npm run typecheck` exit 0, `npm run check:sensitive` -> `check-sensitive: 41 file(s) clean (1 skipped)`.

## 0.2.0 batch — session guard and gallery listing (2026-12-15)

- **Issue #7 — shutdown disarms only its own session** (T1, commit `d8239f1`): `src/index.ts` gains
  `readSessionId(ctx)` (one try/catch over the `sessionManager` getter and `getSessionId()`),
  `currentSessionId` overwritten on every `session_start`, and a `session_shutdown` that returns before
  any side effect when a recorded id differs or is unreadable; `resetSession()` clears the record.
  Identity-less hosts/tests keep the old unconditional reset (documented boundary; same-id stale
  shutdown on one instance is indistinguishable through event fields — pi 1.10 reload replaces the
  extension runner and cache, so the old shutdown reaches the old instance). Tests 90 → 96
  (`test/extension.test.mjs` cases (ab)–(ag)), `docs/state-model.md` edge bullet. Issue #7 is OPEN and
  closes on the merge of PR #21.
- **Issue #9 — marketplace listing** (T2, commit `2940989`): the gallery page
  https://pi.dev/packages/gentle-pi-orca-status shows 0.1.0 (observed 2026-12-15); the installed pi
  docs only say the `pi-package` keyword makes a package eligible for discovery, with no submission
  step documented. The Gentle Hub entry was not observed in the pre-publication snapshot
  (`/data/gentle-hub.json`, synced_at 2026-12-12) and discovery is eventual (no later snapshot
  fetched); README Community now links the pi packages gallery; issue #9 closed.
- Plan and judge record: `odd/tasks/session-guard-gallery.md` (J1 PAIR rounds 1 and 2, `.judge/`
  records gitignored).
- J2 PAIR on the PR body (2026-12-15): 10 questions, 1 row (A=1, B=0), confirmed and fixed — the
  gallery wording now states the observed page instead of claiming an automatic process. Native RDD
  review `review-4876c8930008bdd5` (medium, readability+reliability) approved with two advisory
  suggestions, both fixed in `75562c7` (case (ab) checks the newer session widget list; comment on the
  `currentSessionId` clear in `resetSession()`).
- J3 single closing audit (2026-12-15) on the closeout record `d728615`: 6 questions, 6 rows, all
  confirmed and corrected (Gentle Hub wording limited to the pre-publication snapshot, #7 OPEN until
  merge, ledger gallery wording aligned with the plan, J3/T3 cells named, gate results pinned to
  `d728615`, pre-change citations marked with post-change anchors). Parent gates run at `d728615`:
  `npm test` 96/96/0/0, `npm run typecheck` exit 0, `npm run check:sensitive` ->
  `check-sensitive: 42 file(s) clean (1 skipped)`, `npm pack --dry-run` 8 files 13.5 kB. Follow-up RDD
  review `review-3ce35b7e5eb69107` approved without advisories.

## 0.2.0 batch — reload hand-back identity (2026-12-15, #5)

- **Issue #5** (T1, commit `685916c`): `src/index.ts` records the terminal in the widget factory and
  `release()` overlays the app from the terminal's cached status (guarded read like gentle-pi's own
  identity wrapper) before publishing the replaced host status; fallback is the recorded status when
  the cache is unreadable. In the `[identity, orca]` order (gentle-pi inner disposed first) the old
  release emitted the host's raw `app: "pi"`; with the fix both orders emit only `app: "gentle-shell"`
  and end the reload with the host status cached, then correct pending work again. Test case `(ah)`
  covers both orders with a hand-written fake identity extension mirroring gentle-pi's wrapper (the
  installed gentle-pi file is not loaded); mutation with `release()` disabled fails 5 tests
  (`(t)`, `(u)`, `(y)`, `(ac)`, `(ah)`). Docs updated in the same commit: `README.md`,
  `docs/state-model.md`, `docs/architecture.md`, `docs/claim-audit.md`, `docs/verification.md`;
  README tests 96 → 97.
- Plan and judges: `odd/tasks/reload-replay.md` (J1 PAIR rounds 1 and 2, 10+1 rows then 1+0 rows, all
  adjudicated); J2 PAIR on the PR body (questions 6, rows A=4, B=2, all adjudicated in the PR body);
  J3 SINGLE closeout on `61de532` (A=6 rows, all corrected in the record commit). Live-pane/real-TUI
  verification has not been run yet; it is the later one-time confirmation. The human's uncommitted
  edit to `docs/install-local.md` is disclosed and not part of this PR.
- Gates run by the parent at snapshot `61de532` (with the uncommitted `docs/install-local.md` edit in
  the worktree; excluded from this PR): `npm test` 97/97/0/0, `npm run typecheck` exit 0,
  `npm run check:sensitive` -> `check-sensitive: 43 file(s) clean (1 skipped)`, `npm pack --dry-run`
  8 files 13.9 kB. Native RDD assessment after the J3 record (`22b23b7`): `gentle_review_run` on
  committed `main..22b23b7` returned `reviewDue:false` (`under_budget`, risk medium, 9 paths / 372
  lines, candidate base `658cdd9c3460e69389e4df62832b0c174ebd784e`); no review lineage was started.
  Issue #5 is OPEN and closes on the merge of PR #22.
