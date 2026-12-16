# State model

**The rule in one sentence:** the extension never invents a state; it only replaces the message on a
`working` status (or corrects a terminal one to `working`) when work is still pending.

Orca's row accepts four states — `working`, `blocked`, `waiting`, `done` — and validates that set in
more than one place. Orca also carries two *other* enumerations that this model deliberately never
publishes: the OSC wire states pi writes (`idle`, `working`, `done`, `blocked`, `error`, plus `clear`
as a control) and the subagent snapshot states (`working`, `blocked`, `waiting`, `idle`,
`unverifiable`). Four is the row; five is the wire. While work is pending the extension publishes only
`working` and leaves everything else as the host reported it; on the revert (S7b) it republishes the
status the host last offered, never one it invented. Nothing here needs a fifth state.

## Inputs

| Source | Signal | Transport | Covers | If missing |
|---|---|---|---|---|
| `herdr:busy` | `{ active: true, label }` \| `{ active: false }` | `pi.events` | Background subagents | no fallback: the count stays 0 |
| `gentle-ai:jobs-sidebar` | `{ sessionId, snapshot: { jobs: [...] } }` | `pi.events` | Background commands and CI waits | no fallback: the count stays 0 |

Jobs are the fragile one: gentle-shell keeps them in memory only, so the event channel is the only
live source, and the replay request is the only way to seed state at load.

## Decision table

Precedence: `blocked` > `working` > `idle`/`done`.

| Host state offered | Busy rollup | Published |
|---|---|---|
| `blocked` | any | unchanged (blocked wins) |
| `error` | any | unchanged (never suppressed) |
| `clear` | any | unchanged |
| `working` | nothing pending | unchanged |
| `working` | subagents and/or jobs pending | `working` + `msg` with counts |
| `done` or `idle` | nothing pending | unchanged |
| `done` or `idle` | subagents and/or jobs pending | `working` + `msg` with counts |

## State diagram

```mermaid
stateDiagram-v2
  [*] --> working: agent_start
  working --> blocked: dialog opens
  blocked --> working: dialog answered
  working --> settled: agent_settled
  settled --> done: rollup empty
  settled --> working: rollup non-empty
  working --> done: rollup empty (S7b revert)
  working --> error: turn failed
  done --> working: next turn
  error --> working: next turn
```

`settled` is the decision point this package owns at the end of a turn; the rollup's non-empty → empty
transition is the second, and it only republishes what the host last offered. Every other transition is
forwarded.

## Terms

| Term | Meaning |
|---|---|
| **row** | Orca's per-pane agent status entry in `last-status.db`. |
| **settle** | pi's `agent_settled`: "pi will not continue running automatically". Not the same as "no work left". |
| **busy rollup** | The combined pending-work count built from the two event sources above. |
| **row-holding child** | A child record that keeps a parent row non-terminal in Orca's projector. Measured: `working` and `waiting` hold; `done` and `error` are dropped, and `idle` maps to `idle`. |
| **paneKey** | Orca's identity for a pane, `<tabId>:<leafId>` (or `<tabId>:<paneRuntimeId>` when the leaf id is not handle-shaped). It is embedded in the store's row key as `entry\<paneKey>`, not stored as a column. |

## Edge cases

- [ ] A genuine `error` must survive untouched, even with jobs running.
- [ ] `clear` passes through, but that is not immunity: pi-tui writes `clear` at stop and re-emits the stored status on start, so a corrected `working` can be replayed into a fresh session. The extension must not treat `clear` as a reset it does not get.
- [ ] A `/reload` disposes the extension mid-correction: the hand-back publishes the replaced host status while keeping the terminal's cached gentle-shell identity, and the next pending-work report corrects again in either wrapper order (`test/extension.test.mjs` case (ah)).
- [ ] With no gentle-shell channels (plain pi), behaviour is identical to pi alone.
- [ ] In a child process (`GENTLE_PI_AGENTS_CHILD=1`) the extension does nothing: the child has no
      terminal and no row.
- [ ] Repeating the same corrected state is idempotent and costs nothing.
- [ ] `done`, `idle` and `working` are the host states the extension may replace; a `working` status
      with nothing pending still passes through untouched, and `error`, `blocked` and `clear` pass
      through untouched in every case. (Guard 2 of the revert rule holds by construction: an `error` is
      never stored as the replaced state, so there is nothing to revert.)
- [ ] A correction published before the terminal answers the probe is dropped, not queued: the
      emission gate lives in pi-tui (`terminal.js:97,212-214`). At session start the first settle can
      therefore be lost, and the next one must still be correct.
- [ ] pi's reporter drops a status identical to the previous one (`dist/modes/interactive/program-status-reporter.js:96-99`),
      so the wrapper must not rely on re-sending the same payload to be seen.
- [ ] Shutdown disarms only the session its context identifies: with a recorded session id, a
      shutdown whose context id is different or unreadable is ignored; a start with no readable id
      clears the record, and shutdowns then reset unconditionally (documented boundary).

## What pi actually publishes (verified 2026-12-15, pi 1.9.0)

Reading `dist/modes/interactive/program-status-reporter.js` and `pi-tui/dist/terminal.js`:

- `working` while a run is active, `done` after a successful settle, `error` on a failed message,
  `blocked` while a dialog is open (`kind: permission|question|auth`).
- `working` and `done` carry `message: getSessionName()` — the message is the **session name**, which is
  why Orca shows "Completado - <session name>" once this extension has reverted. While work is pending
  the extension replaces that message on `working` (as well as correcting a terminal state to
  `working`), so the counts stay visible mid-turn; when the work drains, the host's own last status
  (`working` or terminal) is republished and the session name returns.
- `idle` is published only in two cases: `reset()` ("forget the previous session's run, for example after
  switching sessions") and an **aborted** settle. A normal completed turn rests at `done`, not `idle`.
- `clear` is written by `Terminal.stop()`, i.e. when the pi process exits or is suspended. That — not a
  turn ending — is what makes the row disappear from Orca.
- `report()` deduplicates on the serialized status, so a repeated status is not re-sent.
