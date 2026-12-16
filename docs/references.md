# References

Every claim this project depends on is **version-bound**. This file exists so that a future upgrade
can be checked against reality in minutes instead of re-deriving the whole investigation.

First verified on **2026-12-06** against: Orca 1.4.274 (Windows), pi 1.8.0, gentle-pi 5.1.0; the pi and
gentle-pi rows were re-read on 2026-12-14 as noted below.

**Supported floor: Orca 1.4.x.** The rows below were re-read on **2026-12-07** from the build installed on
this machine, **1.4.292**, and that build is the only one whose line numbers are reproducible here: the
1.4.274 daemon-host profile still exists but ships no `out/shared` sources. 1.4.274 is the build the
original investigation read and is kept as history, not as a promise. The pi and gentle-pi rows were
**re-read on 2026-12-14** against what runs today: pi **1.9.0** (the registry's **1.10.0** is
byte-identical on every file cited here) and gentle-pi **5.3.0-main.9e4aed3e13bf**, while the rows
below were written against pi 1.8.0 and gentle-pi 5.1.0-main. The line numbers here reflect the new
builds; `docs/claim-audit.md` carries the full record, the drift check, and the five Orca sources this
install cannot supply.

## Orca: row state

| Claim | Evidence |
|---|---|
| The row accepts exactly `working`, `blocked`, `waiting`, `done` | `resources/app.asar.unpacked/out/shared/agent-status/contracts/agent-status-types.js:17`, guard at `:123` returns `null` for anything else |
| A second validation of the same set | A second schema exists inside bundled code: `out/main/chunks/main-startup-*.js` (minified) carries `state: t.hx(['working','blocked','waiting','done'])`. Honest limits: the bundled helper is not literally `z.enum`, a sweep of the 3749 present readable files, for the terms `zod`, `z.enum` and the four state names, found no zod enum over these states, and because the install is missing 3542 files that sweep cannot speak for a complete install, and the cited `workspace-session-sleeping-agents.js:80` has no payload anywhere, so that line cannot be shown |
| Plugin authors see the same closed set | `resources/plugins/declarative/orca.d.ts:113,126`. Unrelated to this claim: `:106` is the doc comment for `shell.openExternal`, whose key sits at `:107`. |
| Extra dimensions exist as fields, not states | `workingMode`, `mainAgent.outcome` (`success\|failure\|cancellation\|superseded\|interruption\|unconfirmed`), `interrupted`, `sessionBoundary` |

## Orca: OSC 7501

| Claim | Evidence |
|---|---|
| States on the wire: `idle`, `working`, `done`, `blocked`, `error`; `clear` is a control, not a listed state | `out/shared/program-status/protocol.js:17`; `clear` accepted at `:141` |
| Three separate enumerations exist, not one | The row enum above (4), the wire enum (5 + `clear`), and the subagent snapshot enum `working\|blocked\|waiting\|idle\|unverifiable` (`agent-status-subagent-snapshot.js:22`) |
| Probe/response is installed, which is why pi's reports get past pi-tui's gate | `out/main/chunks/node-daemon-startup-*.js:79`: replies `?:states=idle,working,done,blocked,error:kinds=permission,question,auth` (ST-terminated), and only when the probe body is exactly `?` and `shouldReply() !== false`. No `terminal-screen-projection-*` chunk exists in 1.4.292 |
| Record ids are path-like (`a/b`) with a depth cap of 8 | `out/shared/program-status/protocol.js:62-68` (`id.split('/')` inside `isValidId`), cap `MAX_ID_DEPTH = 8` at `:30`. This validates an id; it does not state the record hierarchy |
| The payload Orca stores is projector output, not hook output | `records.descendants()` and the `subagents[]` builder both exist, but only inside the minified bundle the packed bundle `out/main/main-runtime.js` (minified, no on-disk payload, so no stable line number). `out/shared/program-status/agent-status-projector.js` has no payload on this install, so lines 118 and 166-186 are unverifiable, and no identifier named `isRowHoldingChild` exists in the build |
| Which child states keep a row non-terminal | the packed bundle `out/main/main-runtime.js` (minified, no on-disk payload, so no stable line number): the rollup predicate that holds a row open tests `working` and `waiting`; the projector's state mapper returns `working`, `blocked`, `waiting` or `idle`, and `null` for `done` and `error`, which drops them. Note these are two different state sets: the subagent snapshot enum has no `done` or `error`, so the mapper is not reading snapshot records |
| Projector comment: "async children outlive a finished turn (pi-subagents)" | **Not present in any shipped artifact**: zero hits across the whole `app.asar` and all 3749 present unpacked files. Bundled regions have their comments stripped, so the quote is not re-verifiable |
| On local panes the OSC report is carried *beside* a row and never decides row state | Semantics confirmed, comment unverifiable: `facet.js` has no payload on this install, but the projector returns the facet on its own channel and the facet only refines `blocked` (supplies `kind: 'auth'`) without changing `state` |
| **Rows exist for gentle-shell panes in this setup, re-measured 2026-12-14** | Live snapshot of `last-status.db` (db plus `-wal` and `-shm` copied, read with `node:sqlite`): `meta` holds `schema_version = 202` and `legacy_import_receipt`; four rows — one `agentType: "pi"` at `done` with `sessionBoundary: true`, and three `agentType: "gentle-shell"`, of which one was `done` and two were `working` at read time. The runtime is daemon-hosted (`ORCA_RUNTIME_SOURCE_ID`, `ORCA_AGENT_HOOK_NODE` under `daemon-host-profiles`), where the renderer owns status |
| Store schema | Two tables only: `meta(key, value)` with `schema_version = 202`, and `rows(key, seq, value)`. `agentType` and `payload` are **not columns**: both live inside `rows.value` JSON. `paneKey` is embedded in `rows.key` as `entry\<paneKey>` |
| `agentType` comes from the OSC `app` field | Alias map applied to `app` (`claude-code`→`claude`, `dsh-tui`→`dsh`, and four more); unknown values pass through unchanged, which is why `gentle-shell` survives |
| Terminal transition rule | `done` → `{done, outcome: success}`; `error` → `done` with `outcome: failure`; `idle` → `done` plus `sessionBoundary`, unless the row was already `done` |

## pi and gentle-pi: emission

| Claim | Evidence |
|---|---|
| pi emits OSC 7501 and maps `agent_start`→`working`, and `agent_settled`→ the settled run result | `pi-coding-agent/dist/modes/interactive/program-status-reporter.js:31-80` (the whole event switch: `agent_start`, `message_end`, `compaction_start`, `compaction_end`, `agent_settled`, `session_info_changed`; `agent_settled` sets `restingStatus = runResult`, so a settled turn can also publish `error`), dedupe at `:96-99` |
| The emission gate is in pi-tui: probe reply, or `PI_PROGRAM_STATUS=1` | `pi-tui/dist/terminal.js:97-98,212-214` |
| gentle-pi declares the app identity | `lib/gentle-shell-launcher.ts:1249` (`PI_PROGRAM_STATUS_APP: "gentle-shell"`) |
| gentle-pi wraps `setProgramStatus` to stamp `app`, never the state | `extensions/gentle-program-identity.ts:8-17`; child guard at `:41`. When `state` is `clear` it stamps no `app` |
| The extension notification order decides the design | `dist/core/agent-session.js:761-762`: extensions are awaited first, then the public bus emits, where the status reporter listens. A publish-on-event correction is always overwritten; only a wrapper at the seam wins |
| `agent_before_settle` is the actionable pre-settle hook | `dist/core/extensions/types.d.ts:826-828,1261`; `agent_settled` is notification-only |
| The reporter dedupes by payload | `dist/modes/interactive/program-status-reporter.js:96-99` returns early when the new status stringifies identically to the last one, and the cache holds the pre-wrapper status |

## gentle-pi: channels, jobs and task facts this package relies on

| Claim | Evidence |
|---|---|
| `herdr:busy` is computed from the subagent task store only | `lib/herdr-busy.ts:29-45`; computed at `extensions/gentle-agents.ts:2537`, emitted at `:2533`, `:2539`, `:2541`, `:2542` and `:3784` (channel constant `HERDR_BUSY_CHANNEL = "herdr:busy"` at `lib/herdr-busy.ts:10`) |
| Jobs are absent from that channel, not invisible to gentle-pi | They reach `gentle-pi:herdr-desktop:jobs` (`extensions/gentle-agents.ts:1328`). This package reads `herdr:busy` for subagents only (`src/wiring.ts:9` `HERDR_BUSY_CHANNEL`) and takes jobs from `gentle-ai:jobs-sidebar` (`src/wiring.ts:10` `JOBS_CHANNEL`, consumed in `src/rollup.ts:86`) |
| Job model is `command \| monitor`, statuses `running \| exited \| stopped \| failed` | `lib/background-jobs.ts:101-105` |
| Job records are memory-only | `lib/background-jobs.ts:151` (`new Map<string, JobRecord>()`; `:150` is the factory) |
| Job logs are temp files, deleted at `session_shutdown` | `extensions/gentle-agents.ts:1313,3716-3749`; child at `:451,467-471` |
| Live job feed is a bus channel | `lib/jobs-sidebar-state.ts:4` (`gentle-ai:jobs-sidebar`) |
| Running jobs can be re-requested | `lib/herdr-desktop-events.ts:6` (`tasks-request`; `:8` is `jobs`), handled at `extensions/gentle-agents.ts:1297-1303` |
| Subagent tasks are persisted per task under `<agentHome>/gentle-agents/tasks/<id>.json` | `extensions/gentle-agents.ts:1193,1206`; root from `lib/agents-history.ts:18-19`; finished set in `lib/agents-protocol.ts:21` |
| Presence exposes queue counts `{running,queued,waiting,finished}` | `lib/orchestrator-presence.ts:47-52`; derived from task statuses at `:487-491`, so this source overlaps subagents instead of adding jobs |
| Job snapshot entries differ while running | `extensions/gentle-agents.ts:2014-2017`: running entries carry `{id,label,explicitLabel,kind,startedAt}` only; `status`, `endedAt` and `exitCode` appear after they finish |
| pi core has no job subsystem | Grep of pi 1.8.0, re-checked 2026-12-14 against pi 1.9.0/1.10.0 `dist/**/*.d.ts` for jobs: no matches |

## External documentation

| Source | Use |
|---|---|
| https://www.superlogical.com/rex/docs/build/program-status | OSC 7501 spec: wire format, keys, 6 states, `kind`, `progress`, probe |
| https://github.com/stablyai/orca/blob/main/docs/reference/plugin-manifest.md | Why an Orca plugin cannot set a row state; `agentHarnesses` reserved. The page said 16 contribution points on 2026-12-06; the shipped 1.4.292 build lists **17** |
| https://github.com/stablyai/orca/blob/main/docs/reference/plugin-isolated-frames.md | Panels have no network and no filesystem |
| https://docs.pi.dev/latest/packages | `pi install` sources, `pi-package` keyword, `pi` manifest, `peerDependencies: "*"` |
| https://github.com/stablyai/orca-plugins/blob/main/CONTRIBUTING.md | Community publishing by topic + tag (relevant only for a future Orca-side artifact) |

## What would invalidate this plan

- Orca stops deriving row state from OSC reports, or requires a hook row.
- Orca opens the state enum (a fifth state would only widen options, not break the design).
- gentle-pi renames `herdr:busy` or `gentle-ai:jobs-sidebar`, or moves the job registry behind an API.
- gentle-pi stops wrapping `setProgramStatus`: the extension degrades to a no-op, it does not break.
- pi stops calling `setProgramStatus` in favour of another sink.
