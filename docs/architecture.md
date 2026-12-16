# Architecture

The extension is a **single interception point** in an existing path. It does not add a transport,
a daemon or a plugin: gentle-shell already emits program status, and Orca already parses it. What is
missing is the settle decision.

## The path today

```mermaid
flowchart LR
  L[pi lifecycle events] --> R[program-status-reporter]
  R --> S["Terminal.setProgramStatus"]
  G["gentle-program-identity<br/>(gentle-pi)"] -.wraps.-> S
  S -->|OSC 7501| T[terminal / PTY]
  T --> O[Orca OSC scanner]
  O --> P["agent-status-projector"]
  P --> D[(last-status.db row)]
```

`gentle-pi` already wraps `setProgramStatus`, but only to stamp `app: "gentle-shell"`. It never
touches `state`. That is exactly the seam this package needs.

## Where this package sits

```mermaid
flowchart LR
  subgraph proc["pi / gentle-shell process"]
    E[gentle-pi-orca-status]
    B["herdr:busy"] --> E
    J["gentle-ai:jobs-sidebar"] --> E
    E -->|wrap, then correct| S["Terminal.setProgramStatus"]
  end
  S -->|OSC 7501| T[PTY] --> O[Orca] --> D[(row)]
```

The `herdr:busy` edge is a channel name gentle-pi chose (emitted by its `gentle-agents` extension), not a
dependency on herdr: gentle-pi emits that channel in every session, Orca included, and no herdr terminal
or herdr extension has to be present. The package touches only gentle-shell's `setProgramStatus` path and
Orca's OSC 7501 parsing.

## Components

| Part | Responsibility | Notes |
|---|---|---|
| Wrapper | Intercept every `setProgramStatus` call | Same technique gentle-pi uses; the `Terminal` method is typed, but it is reachable only from a `ui.*` factory that hands over `tui` (five today: `setWidget`, `setFooter`, `setHeader`, `custom`, `setEditorComponent`; see `docs/claim-audit.md`), never from `session_start`. Install order relative to gentle-pi's identity wrapper does not matter: both nesting orders keep `app` and the reload hand-back keeps the terminal's cached identity (regression-tested in both orders). The widget renders no lines; the blank row above the editor is pi's default above-editor spacer, present with or without any extension widget, so it is accepted (issue #6). |
| Rollup | Count pending work from the two event channels | Counters, not booleans; defensive parsing. |
| Decider | Apply the precedence table | Corrects terminal transitions and the message of a `working` status while work is pending. |
| Publisher | Forward the possibly-corrected status | Preserves `app`; no new fields. |

## Sequences

**Failure case today (RED)**

1. Turn ends → pi publishes `done` because `agent_settled` fired.
2. A background subagent keeps working.
3. Orca shows `done`. The user believes the session finished.

**Failure case with this package (GREEN)**

1. Turn ends → pi publishes `done`.
2. The wrapper sees a terminal state and a non-empty rollup.
3. It publishes `working` with `msg` naming the counts.
4. The row stays `working` while the rollup is non-empty. The rollup's non-empty → empty transition is the revert trigger (S7b): the extension republishes the honest terminal state itself, because pi's reporter reacts only to session events (`agent_start`, `message_end`, `compaction_*`, `agent_settled`, `session_info_changed`) and drops a payload identical to the previous one. Four guards apply: revert only what this extension wrote, never a genuine `error`, always through the seam, and nothing when the terminal state was never corrected.

Ordering matters and is deterministic, not racy: pi awaits the extension runner before it emits to the
public bus, and the status reporter is a public listener. A correction published *on* `agent_settled`
is therefore always overwritten by pi's own `done`. Only a wrapper at the seam wins — this is why the
design is a wrapper and not a subscriber.

## Why this shape

| Alternative | Why rejected |
|---|---|
| Orca plugin | No plugin API method sets a row state: the host exposes 18 methods, and the only one touching agents is the read-only `agents.list`. |
| Own OSC emitter | Duplicates a path that already works, and risks fighting the reporter. |
| Persistent job store | Jobs die at session end, so persistence buys history, not status. |
| Upstream patch to pi | Shipped behaviour is correct for plain pi; the gap is gentle-shell's. |

## Scenarios

| Scenario | Pending source | Expected row after the turn |
|---|---|---|
| Orchestrator delegates two subagents and ends the turn | `herdr:busy` | `working` + "2 subagents" |
| Long build or test suite started with a background job | `gentle-ai:jobs-sidebar` | `working` + "1 job" |
| CI watched with a wait command | jobs (`kind: command`) | `working` + "1 job" |
| Session blocked on a permission dialog | host `blocked` | unchanged |
| Nothing pending | — | `done` |
