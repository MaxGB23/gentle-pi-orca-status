# Decisions

Short records of what was rejected, so the reasoning is not re-litigated later. Append-only.

| # | Decision | Rejected alternative | Reason | Date |
|---|---|---|---|---|
| D1 | A pi extension, installed with `pi install` | An Orca plugin | An Orca plugin cannot set an agent's row state; only hook providers and OSC write state. Closed enum of four. | 2026-12-06 |
| D2 | Use OSC 7501, the public spec | Orca's `ORCA_AGENT_HOOK_*` protocol | The hook protocol is private (env file, token, undocumented events) and Orca's managed hook extension *is* installed in this pi home (`~/.pi/agent/extensions/orca-agent-status.ts`, verified 2026-12-07), so depending on it would couple the package to a channel that already competes with the row. OSC is public, already emitted, already parsed. | 2026-12-06 |
| D3 | Correct at the `setProgramStatus` seam | Ship an independent emitter | The path already works; a second emitter would duplicate it and could fight pi's reporter. | 2026-12-06 |
| D4 | Preserve `status.app` exactly | Publish under a new app id | Changing `app` changes Orca's `agentType`; a gentle-shell pane must stay `gentle-shell`. | 2026-12-06 |
| D5 | No upstream request of any kind: no pull request and no issue | PR or issue to gentle-pi | Owner constraint: gentle-pi is the shell and keeps its own scope; Orca is a niche its users do not ask for, and extensions are the extension point. The gap in D8 is upstream's call to make or not. | 2026-12-06 |
| D6 | One repository, one package | Monorepo with a future Orca plugin | One maintainer, one behaviour. A second artifact gets its own repo and its own name. | 2026-12-06 |
| D7 | Five reference docs | PRD + user stories + use cases + ADR per decision | Every doc must answer a question someone asks twice, for a different reader or at a different moment. Stories live as a scenarios table; decisions live in one file. The claim audit is the sixth file and is a record, not a reference doc. | 2026-12-06 |
| D8 | Keep the `herdr:busy` jobs gap as a documented limitation; this package reads jobs from `gentle-ai:jobs-sidebar` | Report `herdr:busy` ignoring jobs as an upstream issue | `herdr:busy` is upstream's channel and upstream serves its own terminals; this package never depends on it for jobs, so the gap costs it nothing and upstream decides its own channel semantics. | 2026-12-06 |
| D9 | Name `gentle-pi-orca-status` | `pi-orca-status` | In plain pi the package cannot do anything (no job registry, no busy channels), so the name must prevent that install. `gentle-pi-` names the actual dependency. | 2026-12-06 |
| D10 | Claim support for **Orca 1.4.x**, with 1.4.292 as the evidence build | Pin the floor to 1.4.274 | No line citation from 1.4.274 can be reproduced on this machine: its sources are absent. A number in a requirements line is a promise, and the promise has evidence only for the build the citations were read from. | 2026-12-07 |
| D11 | Phase 2 (per-child records) is **out of scope until it has its own evidence** | Implement it from the protocol description | pi's emitter carries the root record only (`ProgramStatus` has no `id`, no `progress`), so per-child rows cannot come from the OSC path. Any alternative channel is unverified, and an unverified channel is not a plan. | 2026-12-07 |
| D12 | Revert on the rollup's non-empty → empty transition, with four guards | Rely on the next lifecycle event to publish `done` | Without a revert, the correction installs a new defect: a row stuck at `working` after the last job ends, which the round-1 judge pair graded CRITICAL (judge B found it; it became Q13). pi's reporter reacts only to session events and dedupes identical payloads, so it cannot be the trigger. The guards stop the extension from overriding a newer host state or a genuine failure. | 2026-12-07 |
| D13 | Terminal-agnostic: subscribe to gentle-pi's `herdr:busy` channel and treat the name as gentle-shell's | Detect herdr, or guard the subscription on herdr being present | gentle-pi's `gentle-agents` extension emits that channel in every session, Orca included, so a herdr guard would silence the subagent count in the terminal this package exists for. The name misleads a reader into thinking there is a herdr dependency, so the README and `docs/architecture.md` state plainly that the name is gentle-shell's, that gentle-pi emits it, and that the package depends on gentle-shell and Orca only. | 2026-12-15 |

## Notes on the two decisions most likely to be revisited

**D2.** If Orca ever requires a hook row before OSC is honoured, the fallback is the managed
extension path: the same protocol Orca writes into `~/.pi/agent/extensions`. It is private API and
would be a last resort, not a preference.

**D5.** The no-PR rule is about scope, not about quality: nothing in the design needs upstream
changes. If gentle-pi ever exposes the busy rollup as a supported API, this package can shrink to a
few lines — that would be the moment to reconsider.
