# Claim audit

The verification record behind `docs/references.md`. Every row here was produced by reading the
installed builds on this machine, not by re-reading the planning documents. Four explorations covered
disjoint evidence sources, and a fifth re-read Orca's archive directly when the install turned out to
be incomplete.

**Rule this file follows:** a claim confirmed against a *different* build than the document names is
`UNVERIFIABLE(stale)`, never `CONFIRMED`. A claim that only a live session can settle is
`needs-runtime-run`. A citation pointing at the wrong line, or a quote that is not verbatim in the
source, is `REFUTED` with the correct location supplied.

## Builds read

| Component | Document claims | Installed on 2026-12-07 | Effect |
|---|---|---|---|
| Orca | 1.4.274 | **1.4.292** (`resources/app.asar`, `package.json`) | Every Orca line citation re-read against 1.4.292. A 1.4.274 daemon-host profile exists (`%LOCALAPPDATA%\Orca\daemon-host-profiles\...`) but ships only `out/main` chunks: its `out/shared` sources are absent from this machine. |
| pi | 1.8.0 | **1.8.0** | No drift. All pi citations reproduce exactly. |
| gentle-pi | 5.1.0 | **5.1.0-main.a71b949fc184** (locally packed main tarball, not the npm release) | Every gentle-pi row is version-mismatched by the rule above; citation accuracy is reported separately. |

**The Orca install is incomplete.** Of 7343 entries declared in the asar, 7291 are marked unpacked
and carry their integrity hash, but 3542 of them (3540 `.js`, 2 `.png`) have no payload either on
disk or inside the archive. All 52 packed entries and all 3749 present unpacked files hash-verify, so
nothing is corrupt: entries were removed from directories after extraction (directory mtimes postdate
every file mtime). This is a broken install, not an archive split, and it is why several Orca claims
below cannot be settled by reading the file the document cites.

## Orca: row state

| Claim | Verdict | Evidence |
|---|---|---|
| Row enum is exactly `working\|blocked\|waiting\|done` at `agent-status-types.js:17`, guard at `:123` | `CONFIRMED` (1.4.292) | `out/shared/agent-status/contracts/agent-status-types.js:17` is the literal `AGENT_STATUS_STATES` array; `:123` is the validity guard, returning `null` at `:124` |
| A second enumeration validates the same four states as a zod enum at `workspace-session-sleeping-agents.js:80` | `PARTIAL`: a second schema exists in bundled form, the cited line is unverifiable | `out/main/chunks/main-startup-*.js` (minified) carries `state: t.hx(['working','blocked','waiting','done'])`, which is a second validation of the same set. It is **not** literally `z.enum`, and a sweep of the 3749 present readable files, for the terms `zod`, `z.enum` and the four state names, found no zod enum over these states, and because the install is missing 3542 files that sweep cannot speak for a complete install. The cited file has no payload anywhere, so line 80 cannot be shown |
| Plugin authors see the same closed set at `orca.d.ts:106,126` | `REFUTED` | `:126` is correct. `:106` is `shell.openExternal`. The read set also appears at `:113` (`agents.list`) |
| Extra dimensions are fields, not states: `workingMode`, `mainAgent.outcome`, `interrupted`, `sessionBoundary` | `CONFIRMED` | `agent-status-types.js:128,143,144`; `agent-status/lifecycle/agent-turn-outcome.js:7-18`; `orca.d.ts:126` |
| **There is one closed enum** | `REFUTED` by omission | Three distinct enumerations exist: the hook/IPC row enum (4), the wire enum `idle\|working\|done\|blocked\|error` plus `clear` as a control, and the subagent snapshot enum `working\|blocked\|waiting\|idle\|unverifiable` (`agent-status-subagent-snapshot.js:22`). Only the first is the documented four. The documents collapse them |

## Orca: OSC 7501

| Claim | Verdict | Evidence |
|---|---|---|
| Wire states are `idle, working, done, blocked, error, clear` | `PARTIAL` | `protocol.js:17` lists five; `clear` is accepted only through `:141` (`state !== 'clear' && !isProgramStatusState(state)`). It is a control, not a listed state |
| Probe/response installed; handler in `out/main/chunks/terminal-screen-projection-*.js` | `REFUTED` | No such chunk exists in 1.4.292. The handler is in `out/main/chunks/node-daemon-startup-*.js:79`: it replies only when the probe body is exactly `?` and `shouldReply() !== false`, with `?:states=idle,working,done,blocked,error:kinds=permission,question,auth` |
| Record ids are hierarchical (`a/b`) at `protocol.js:66` | `PARTIAL` | `:66` is `id.split('/')` inside `isValidId` (`:62-68`), with `MAX_ID_DEPTH = 8` at `:30`. It validates an id; it does not state the record hierarchy |
| Stored payload is projector output: `:118` `records.descendants()`, `:166-186` `subagents[]` filtered by `isRowHoldingChild` | `PARTIAL` | Both constructs exist, but only inside the minified bundle the packed bundle `out/main/main-runtime.js` (minified, no on-disk payload, so no stable line number). The cited file has no payload, so the line numbers are unverifiable, and the filter is not an identifier named `isRowHoldingChild` |
| Projector comment "async children outlive a finished turn (pi-subagents)" | `UNVERIFIABLE, not refuted` | Zero hits across the whole `app.asar` and all 3749 present unpacked files. Comments are stripped in the shipped bundles, so a zero-hit sweep cannot establish absence; the file has no payload anywhere on this install |
| On local panes the OSC report rides beside a row and never decides row state (`facet.js:4-6`) | `PARTIAL` | The comment is unreadable (no payload), but the behaviour is confirmed: the projector returns the facet on its own channel, and the facet only refines `blocked` with `kind: 'auth'` without changing `state` |
| Rows exist for gentle-shell panes in this setup | `CONFIRMED` (2026-12-14) | Live snapshot through the `docs/verification.md` recipe: `meta` has `schema_version = 202`; four rows — three with `agentType: "gentle-shell"` (one `done`, two `working`), one plain `pi` at `done` with `sessionBoundary: true`. The two-table schema above is the shape the reader sees |
| Store schema | `CONFIRMED, corrected` | Exactly two tables: `meta(key TEXT PRIMARY KEY, value TEXT NOT NULL)` with `schema_version = 202`, and `rows(key TEXT PRIMARY KEY, seq INTEGER NOT NULL, value TEXT NOT NULL)`. `paneKey` is **not a column**: it is embedded in `rows.key` as `entry\<paneKey>`. `agentType` and `payload` are **not columns**: both live inside `rows.value`, which is the JSON entry |
| `agentType` derives from the OSC `app` field | `CONFIRMED` | Alias map applied to `app` (`claude-code`→`claude`, `dsh-tui`→`dsh`, `grok-build`→`grok`, `kimi-code`→`kimi`, `kiro-cli`→`kiro`, `mcode`→`minimax-code`); unknown values pass through unchanged, which is why `gentle-shell` survives. `app` itself is validated against `/^[A-Za-z0-9_.+-]+$/` |
| What makes a row terminal | `CONFIRMED` | `state: done` → `{state: 'done', outcome: 'success'}`; `error` → `done` with `outcome: 'failure'`; `idle` → `done` plus `sessionBoundary`, unless the row was already `done`, in which case the previous row is kept |
| `paneKey` is `<tabId>:<agentId>` | `REFUTED` | `<tabId>:<leafId>`, or `<tabId>:<paneRuntimeId>` when the leaf id is not handle-shaped. Never an agent id |
| Plugin API is manifest v2 | `CONFIRMED` | `PLUGIN_MANIFEST_V2_SINCE = '1.4.245'` |
| Plugin API has 16 contribution points | `REFUTED` | 17, listed in `plugin-contribution-points.js:18-36`. No file in the build says 16, and no changelog ships; the external page said 16 on 2026-12-06 |
| `agentHarnesses` is reserved | `CONFIRMED` | Reserve map at `plugin-contribution-points.js:41-47`, enforced empty with `maxItems: 0` (`:56-65`). Five reserved names in total |
| A plugin cannot set a row state | `CONFIRMED` (by API surface) | 18 host methods in `orca.d.ts:83-117` (workspace.readContext, notifications.show, storage.get/set/delete/keys, secrets.get/set/delete/protection, settings.get/set, shell.openExternal, files.saveAs, plugin.request, agents.list, events.subscribe, editor.readTypography — count them, do not confuse this 18 with the 17 contribution points); the only one touching agents is the read-only `agents.list`. Zero hits for any `setAgentStatus` variant. The stronger sentence "only hook providers and OSC write state" **is** asserted in `docs/decisions.md` D1, and the README carries a narrower form ("the only writer on the row path is the OSC report Orca already parses"). Neither has a citation: both are inferences from the API surface, not measured statements |
| Community publishing is topic `orca-plugin` plus a tag | `UNVERIFIABLE` offline | The local tree only carries the manifest *filename* `orca-plugin.json`. The claim lives in an external `CONTRIBUTING.md` that was never fetched |
| Orca ships `orca-agent-status.ts`, which may interfere | `CONFIRMED, and worse than documented` | It is installed and loaded **in this pi home**: `C:\Users\<user>\.pi\agent\extensions\orca-agent-status.ts` (62 KB, header `@orca-managed-pi-extension`), written by Orca's relay, and pi compiled it (`%LOCALAPPDATA%\Temp\jiti\extensions-orca-agent-status.*.mjs`). Any parenthetical saying it does not load in a gentle-shell home is contradicted. This answers open question Q4: the interference is live |

## pi core

| Claim | Verdict | Evidence |
|---|---|---|
| pi emits OSC 7501 | `CONFIRMED` | `pi-tui/dist/program-status.js:32-41`; `terminal.js:484-487` |
| `agent_settled` publishes `done`/`idle` | `PARTIAL` | `dist/modes/interactive/program-status-reporter.js:67-69` sets `restingStatus = runResult`, which is also `error` when the last response failed |
| `agent_settled` is the settle point | `CONFIRMED` | `dist/modes/interactive/program-status-reporter.js:67-69,76`; quoted verbatim in pi's own `docs/extensions.md:665` |
| `Terminal.setProgramStatus` is the seam, and it is typed | `CONFIRMED` | `pi-tui/dist/terminal.d.ts:52`; single implementation at `terminal.js:484-487`; a second caller exists at `cli/startup-ui.js:95` (startup `blocked`) |
| The emission gate is a probe reply, or `PI_PROGRAM_STATUS=1` | `CONFIRMED` | `pi-tui/dist/terminal.js:97-98,212-214`; `docs/environment-variables.md:95` |
| An extension "installs its wrapper on `session_start`" | `REFUTED` | `ExtensionUIContext` (`dist/core/extensions/types.d.ts:89-222`) exposes no `terminal` and no `setProgramStatus`, and `session_start` hands over no TUI object. The only reach is `tui.terminal` (`pi-tui/dist/tui.d.ts:244`), obtained inside one of the five factories that hand a `TUI` over: `setWidget`, `setFooter`, `setHeader`, `custom`, `setEditorComponent` |
| Per-child records, `progress` 0-100, `title`/`msg` are available in the protocol | `REFUTED` for pi | `ProgramStatus = {state, app?, kind?, message?}` (`program-status.d.ts:7-16`); `program-status.js:3` says "Only the root record is supported". No `id`, no `progress`, no `title` |
| pi core has no job subsystem | `CONFIRMED` | Zero matches for `JobKind\|JobRecord\|JobStatus\|backgroundJobs` across `dist/**/*.d.ts` |
| `pi install npm:…` / `git:github.com/…` | `CONFIRMED` | `dist/package-manager-cli.js:292-294`; `docs/packages.md:12-13` |
| `"pi": {"extensions": […]}` manifest, `pi-package` keyword, `peerDependencies: "*"` | `CONFIRMED` | `docs/packages.md:65-68,78,112` |
| `PI_PROGRAM_STATUS_APP` is how the app identity is declared | `CONFIRMED` as a gentle-pi fact, `REFUTED` as a pi fact | pi never reads it (`APP_NAME` supplies `app`); gentle-shell sets it and gentle-pi's wrapper reads it |
| The reported statuses are set by pi, not by Orca | `CONFIRMED` | pi sets none of `TERM_PROGRAM`, `ORCA_PANE_KEY`, `ORCA_AGENT_PANE`, `ORCA_AGENT_LAUNCH_TOKEN`, `ORCA_AGENT_HOOK_PORT`. Orca supplies them to the pane |

## gentle-pi

Citation accuracy is reported here because every row is version-mismatched against the documents'
`5.1.0`.

| Claim | Verdict | Evidence |
|---|---|---|
| `JobKind = "command" \| "monitor"`; `JobStatus = running\|exited\|stopped\|failed` | `UNVERIFIABLE(stale)`, citations exact | `lib/background-jobs.ts:103` and `:101`, verbatim |
| Job registry is an in-process `Map` | `REFUTED` (off by one) | `:151` is the `Map`; `:150` is the factory |
| Job logs are temp files deleted at `session_shutdown` | `UNVERIFIABLE(stale)`, citations exact | `gentle-agents.ts:1313,3716-3749`; root is `os.tmpdir()`, so the literal `%TMP%` is environment-dependent |
| Live job feed is the channel `gentle-ai:jobs-sidebar` | `UNVERIFIABLE(stale)`, citation exact | `lib/jobs-sidebar-state.ts:4` |
| Running jobs can be re-requested | `REFUTED` (wrong line) | `tasks-request` is `lib/herdr-desktop-events.ts:6`; `:8` is `jobs` |
| `herdr:busy` is computed from the subagent task store only, emitted at `gentle-agents.ts:2537` | `PARTIAL` | Range `herdr-busy.ts:29-45` is exact. `:2502` computes; emission happens at `:2533`, `:2539`, `:2541`, `:2542` and `:3784`, all through `HERDR_BUSY_CHANNEL` (`lib/herdr-busy.ts:10`). The "covers subagents only" half holds for this channel |
| Jobs are invisible to herdr | `REFUTED` | They reach `gentle-pi:herdr-desktop:jobs` (`gentle-agents.ts:1328`, `herdr-desktop-status.ts:155`). The defect is channel-specific |
| `herdr:busy` payload is `{active:true,label}` \| `{active:false}` | `UNVERIFIABLE(stale)`, verbatim | `lib/herdr-busy.ts:13` |
| Subagent tasks persist at `gentle-agents\tasks\<id>.json` with `task.status` | `UNVERIFIABLE(stale)`, and the root is different | `gentle-agents.ts:1193,1206` exact; the directory is `<agentHome>/gentle-agents/tasks` (`lib/agents-history.ts:18-19`) |
| `FINISHED_STATUSES` exists | `UNVERIFIABLE(stale)`, verbatim | `lib/agents-protocol.ts:21` (completed, failed, cancelled, timed_out) |
| Presence exposes `{running,queued,waiting,finished}` | `UNVERIFIABLE(stale)`, range exact | `lib/orchestrator-presence.ts:47-52`; but the counts derive from task statuses (`:487-491`), so this source overlaps subagents instead of adding jobs |
| gentle-pi wraps `setProgramStatus`, stamps `app` only, never the state; guard at `:41` | `UNVERIFIABLE(stale)`, exact | `extensions/gentle-program-identity.ts:8,15,17,41`. When `state` is `clear` the wrapper stamps **no** app |
| gentle-shell declares `PI_PROGRAM_STATUS_APP: "gentle-shell"` | `UNVERIFIABLE(stale)`, verbatim | `lib/gentle-shell-launcher.ts:1249`; confirmed in the live environment |
| gentle-shell is herdr-first and consumes `herdr:busy` through a bridge | `PARTIAL` → reporting half only | `extensions/gentle-herdr-agent.ts:12-14,23-25,91,99-100` reports `working\|blocked\|idle` over `HERDR_SOCKET_PATH`. There is **no consumer** of `herdr:busy` in the installed tree, and gentle-shell suppresses Herdr's managed bridge (`bin/gentle-shell.mjs:555-619`) instead of consuming it |
| Job snapshot shape `{id,label,kind,startedAt,status,endedAt?,exitCode?}` on every change | `PARTIAL` | `gentle-agents.ts:2014-2017`. Emit-on-change holds, but **running** entries carry `{id,label,explicitLabel,kind,startedAt}` only: no `status`, no `endedAt`, no `exitCode` until they finish |
| Jobs die at session end | `UNVERIFIABLE(stale)`, corroborated by absence | `gentle-agents.ts:3714-3716` (`monitors.cancelAll`, `jobs.stopAll`); no persistence path anywhere in `lib/` or `extensions/` |
| A pi extension suffices; no gentle-pi patch is needed | `PARTIAL` | Feasible at the seam; it must apply gentle-pi's own gating (`ctx.mode === "tui" && ctx.hasUI && PI_PROGRAM_STATUS_APP === "gentle-shell"`) or it will not see the calls at all. Install order relative to gentle-pi's wrapper does not matter: both nesting orders keep the identity, and the reload hand-back keeps the terminal's cached identity (`test/extension.test.mjs` case (ah)). |

## Migration and structure

| Claim | Verdict | Evidence |
|---|---|---|
| 6 docs measured 358 lines (58/78/69/68/60/25) and the ledger 177 lines / 12030 bytes, **at 2026-12-06, before the corrections** | `CONFIRMED` | `wc -l` reproduced every number at that moment. The files have grown since: the correction pass and this audit added lines, so the figures describe the staging tree, not the repository today |
| 2 mermaid diagrams in architecture, 1 in state-model, all inline, no image binaries | `CONFIRMED` | Fenced blocks counted and balanced; no binary references in any file |
| Nothing else to migrate | `CONFIRMED` | `find` reports 6 files and one subdirectory |
| The source is untracked, nothing staged | `CONFIRMED` | `git status --porcelain` reports `??` for all 7 paths; `git ls-files` is empty |
| Every internal link resolves after the move | `PARTIAL` | The README's five `docs/*.md` links resolve in both layouts, and its `odd/tasks/pi-orca-status.md` link is broken today and repaired by the move. **Six links in the ledger break**: they are written `pi-orca-status/docs/...`, which will resolve under `odd/tasks/` |
| "Six reference docs" (D7, L8) | `REFUTED` | `docs/` holds five; the README lists five |
| The ledger has no `J1`/`J2`/`J3` checkpoint rows | `CONFIRMED` | No match for `J[0-9]+`, `funky`, `judge` or `checkpoint`. Task IDs are `T1`-`T8`, and the section is a checkbox list, not a table |

## Facts the plan depends on and no document states

1. **Extensions are notified before public listeners** (`dist/core/agent-session.js:761-762`): pi awaits the
   extension runner, then emits to the public bus, where the status reporter listens. Publishing a
   correction on `agent_settled` is therefore always overwritten by pi's own `done`. Only a wrapper
   installed at the seam wins. This answers open question Q1: it is deterministic ordering, not a race.
2. **`agent_before_settle` exists** (`types.d.ts:826-828,1261`) as the actionable pre-settle hook,
   distinct from the notification-only `agent_settled`. The plan names only the latter.
3. **The reporter dedupes by payload**: `dist/modes/interactive/program-status-reporter.js:96-99` returns early when the new
   status stringifies identically to the last one, and its cache holds the *pre-wrapper* status.
4. **The wrapper stack is ordered by install time**: whoever installs last is outermost.
5. **OSC delivery can be a no-op before the terminal confirms support** (`terminal.js:97,212-214`):
   a correction published before the probe answers is dropped.
6. **`clear` has no exit path in the state model**: `terminal.js:376-379` writes `clear` at stop, and
   `writeProgramStatus` re-emits the stored status on start.
7. **`msg` is base64 on the wire, capped at 2048 bytes** (`program-status.js:40`).
8. **Job entries have no `status` while running** (see the gentle-pi table).
9. **The store's row key carries a prefix**: `rows.key` is `entry\<paneKey>`, `commitment\<paneKey>` or
   `exits`.

## Still unverifiable, and why

| Item | Reason |
|---|---|
| Five Orca files (`agent-status-projector.js`, `facet.js`, `query-responder.js`, `workspace-session-sleeping-agents.js`, `agent-status/store/*`) | Declared unpacked with integrity hashes, but the payload is absent from disk **and** from the archive. Recovering them requires a clean reinstall of Orca |
| Every source line number inside those files (80, 118, 166-186, 4-6) | Same, plus the bundled copies are minified onto single lines |
| Comments inside those files | Stripped by the bundler in the shipped bundles |
| External URLs (program-status spec, plugin manifest, plugin-isolated-frames, packages, CONTRIBUTING) | Not fetched; they would need the network |
| Live `last-status.db` content and freshness | **Resolved 2026-12-14**: the recipe ran against a live snapshot and the schema held. What stays unverified is only the five shipped files, not the database |
| gentle-pi 5.1.0 npm release vs the locally packed main tarball | **Resolved 2026-12-14:** npm publishes gentle-pi 5.3.0; 5.1.0 was a locally packed main tarball |

## Open questions, after the evidence

| Question | Status |
|---|---|
| **Q1** Does our correction race pi's reporter at settle? | **Answered, and the premise was wrong.** No race: ordering is deterministic. Extensions run first, the reporter second, so a publish-on-event implementation always loses and a wrapper always wins. Only the *delivery* measurement remains |
| **Q2** Which child states keep a row non-terminal? | **Answered.** The rollup predicate that holds a row open tests `working` and `waiting`; the projector's state mapper returns `working`, `blocked`, `waiting` or `idle`, and `null` for `done` and `error`, which drops them. Note these are two different state sets: the subagent snapshot enum has no `done` or `error`, so the mapper is not reading snapshot records |
| **Q3** Phase 2: per-child records | **Answered: blocked, out of scope (D11).** pi's emitter supports the root record only (`ProgramStatus` has no `id`, no `progress`). Per-child rows cannot come from pi's OSC path; the phase needs a different channel or an Orca-side change |
| **Q4** Does `orca-agent-status.ts` interfere? | **Answered: yes.** It is installed and loaded in this pi home, contrary to the documents' parenthetical |

## New open questions

- **Q5** Which build does the package support? **Decided by D10:** support Orca 1.4.x with 1.4.292 as the
evidence build; 1.4.274 stays history because its sources are gone.
- **Q6** What recovers the five unreadable Orca files? **Answer changed 2026-12-14.** The runtime does
  not need them: Orca is running and writing rows now, because the bundler inlined that code into the
  packed chunks. A reinstall would only restore line numbers for five citations, and it would overwrite
  `%APPDATA%\orca\agent-hooks` and the daemon-host profiles — real cost, no functional gain. Cheaper
  route for the behaviour claims: read the upstream tag. Line numbers from a build nobody can reproduce
  stay labelled unverifiable.
- **Q7** Does the plan keep phase 2 at all, given Q3? **Answered by D11:** phase 2 is out of scope until
  it has its own evidence.
- **Q8** The wrapper must load after gentle-pi's extensions and reproduce its gating. Is that ordering
  guaranteed by `pi install` alone, or does it need an explicit dependency? **Answered by the 2026-12-14
  drift check below and the #5 fix:** gentle-pi's wrapper does not clobber a later-installed outer
  wrapper, and both load orders are regression-tested (`test/extension.test.mjs` case (ah)); no
  explicit ordering dependency is needed.

## Drift check, 2026-12-14

The environment moved after this audit was written: pi **1.9.0** is installed now (the audit read 1.8.0)
and gentle-pi is **5.3.0-main.9e4aed3e13bf** (the audit read 5.1.0-main.a71b949fc184); the npm registry
publishes pi 1.10.0 and gentle-pi 5.3.0. All fourteen plan-critical claims were re-read against the new
builds.

- **Nothing the plan needs broke.** `Terminal.setProgramStatus` is still the single typed sink with two
  source callers; pi still awaits extensions before the public bus emits; the reporter still dedupes
  against a cache holding the pre-wrapper status; `ProgramStatus` still carries the root record only,
  with no `id`, `progress` or `title`; `clear` is still written at stop and the stored status re-emitted
  at start. pi 1.9.0 and 1.10.0 are byte-identical on every file this plan cites.
- **What moved is lines, and they are updated above**: `agent_before_settle` 825-827→826-828 and its
  `on` 1260→1261; `ExtensionUIContext` 88-240→89-222; `program-status.d.ts` 7-18→7-16; gentle-pi's jobs
  snapshot 1988-1993→2014-2017 and the five `herdr:busy` emits 2498/2504/2506/2507/3712→
  2533/2539/2541/2542/3784, with the compute site 2502→2537.
- **One route is wider than recorded**: five `ui.*` factories hand over `tui` today, not three.
- **gentle-pi's identity wrapper is byte-identical** across the two builds, and it replays pi's cached
  `terminal.programStatus` into itself at install and restores it on dispose, guarded by
  `terminal.setProgramStatus !== wrapped`. That is evidence for Q8: a later-installed outer wrapper is
  not clobbered, so the ordering requirement can be met rather than assumed.
- **Q3 stays blocked**: per-child records remain impossible from pi's emitter.
