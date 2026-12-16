# Verification

Verification here is **observational, not visual**. Orca writes every agent status into its own
database, so both the defect and the fix are readable as rows. Screenshots are not evidence.

## Quick path

1. Snapshot the database (never read it in place while Orca holds it open).
2. Reproduce: end a turn with a live background subagent or job. Expect `state: "done"` — that is RED.
3. Install the extension, restart, repeat. Expect a non-terminal `state` — that is GREEN; whether a `msg` is persisted is listed in the table below as not yet observed.
4. Compare the two snapshots; keep both as evidence in the task log.

## Snapshot recipe

The database runs in WAL mode, so the `-wal` file carries recent writes. Copy all three files, or the
main file will look empty:

```bash
# Git Bash on Windows. Use one absolute native path for both the directory and the copies: bash
# $TEMP is a session temp directory, not C:\Users\...\AppData\Local\Temp.
SNAP=/c/Users/<user>/AppData/Local/Temp/orca-probe/snap
mkdir -p "$SNAP"
cp  "$APPDATA/orca/agent-hooks/last-status.db"      "$SNAP/ls.db"
cp  "$APPDATA/orca/agent-hooks/last-status.db-wal"  "$SNAP/ls.db-wal"
cp  "$APPDATA/orca/agent-hooks/last-status.db-shm"  "$SNAP/ls.db-shm"
```

The store is small and fixed: `meta(key, value)` holds `schema_version`, and `rows(key, seq, value)`
holds one JSON entry per row. There is no `agentType` column and no `paneKey` column — both live inside
`value`, and the pane key is embedded in `key` as `entry\<paneKey>`.

There is no `sqlite3` on PATH. `tools/status-db.mjs` reads the store with `node:sqlite`, always
`readOnly`, and never creates the file:

```bash
node tools/status-db.mjs                 # live database, all tables and rows
node tools/status-db.mjs --decoded       # one TSV line per entry: agentType, state, boundary, worktree
node tools/status-db.mjs --json          # one document, for a harness
node tools/status-db.mjs --db "$SNAP/ls.db"   # a snapshot copy instead of the live file
```

`--decoded` is the shape a RED/GREEN comparison needs, because the fields Orca surfaces live inside
the `value` JSON, not in columns. A `row` prints as `agentType<TAB>state<TAB>boundary<TAB>worktree<TAB>receivedAt`.

## What to look for

| Field | Meaning | RED | GREEN |
|---|---|---|---|
| `payload.state` | Row state | `done` with work pending | `working` (or `blocked`) |
| `payload.mainAgent.state` | Same, nested | `done` | `working` |
| `payload.msg` | Free-text detail | absent | counts, e.g. "2 subagents". **Not yet observed persisted:** the four stored rows read on 2026-12-14 predate the extension and carry `state`, `prompt`, `agentType` and `mainAgent` with no `msg` key. Whether Orca persists a message is left to a fresh GREEN database capture, not assumed here. |
| `payload.agentType` | Harness identity | `gentle-shell` | `gentle-shell` (must not change) |
| `payload.sessionBoundary` | Turn boundary marker | may be `true` | unchanged |

## Checklist

- [ ] `agentType` is still `gentle-shell` after the fix — the identity requirement.
- [ ] A genuine failure still shows as a failure, not as `working`.
- [ ] With the extension installed and nothing pending, the row still reaches `done`.
- [ ] In plain pi (no gentle-shell channels) the extension changes nothing.
- [ ] No new file, socket or daemon appears on disk.

## Traps

- Copying only `last-status.db` yields "no such table": the schema lives in the WAL.
- `$TEMP` in Git Bash is a session temp directory, not `C:\Users\...\AppData\Local\Temp`.
- Node writes to a *copy*; never open the live database read-write while Orca runs.
- A row is keyed by `paneKey = <tabId>:<leafId>` (not `<tabId>:<agentId>`), and the store's row key
  is `entry\<paneKey>`. The same tab can carry several rows over time.
- On this machine Orca's install is incomplete: 3542 of its 7291 unpacked files are missing, so
  citations into `out/shared/**` cannot be re-read without a clean reinstall. The bundled chunks under
  `out/main/**` still contain the same logic.

## Observing what the terminal receives

The database proves what Orca *stored*; it cannot prove what the terminal *received*, because Orca only
writes a row when a status arrives. `tools/probe-status.mjs` closes that gap. It is not part of the
package: it is a pi extension whose only job is to append every `setProgramStatus` call it forwards.

```bash
# Load order is the instrument: the probe installs its wrapper first, the package's
# seam wraps the probe, so everything the seam forwards passes through the probe.
ORCA_STATUS_PROBE=/c/Users/<user>/AppData/Local/Temp/orca-probe/forwarded.jsonl \
  pi -e ./tools/probe-status.mjs -e ./src/index.ts
```

Each line is `{ at, kind: "forwarded", status }` with the exact object handed to the previous
`setProgramStatus`. A GREEN run therefore shows two things at once: the corrected `state`, and that
`app` is still `gentle-shell`.

**Install order:** widget factories are invoked at `session_start` in extension load order
(`interactive-mode.js:2066`; `runner.js:88-90,828-834`), and the regression test covers both nesting
orders, so which order the TUI chooses is no longer load-bearing. The first real probe run still
confirms the real order: if the probe's file is empty, the order was the other way round and the two
`-e` flags swap.

## Real-session harness

```bash
npm run harness        # or: node tools/session-harness.mjs
```

Not part of `npm test`: it creates a real `AgentSession` over `SettingsManager.inMemory()` and
`SessionManager.inMemory()`, needs no credentials and touches no state outside its own scratch tree
(created under the OS temp directory and removed on the way out), but it does depend on pi
internals. It replaces only the UI — a fake `uiContext.setWidget` runs the factory against a fake
terminal — and leaves pi's real loader, real `session_start` binding and real `EventBus` in place.

It runs the same five assertions twice:

1. **the shipped entry**, exactly as `pi -e` and `pi.extensions` load it (`DefaultResourceLoader` with
   `additionalExtensionPaths`): the widget key must appear, which proves the default export is a
   factory pi can call;
2. **the wiring**, through pi's real bus: idle passes through, a busy rollup turns `done` into
   `working` with the counts, draining it reverts to the host's state, and a malformed payload
   changes nothing.

This is the check that caught a shipping-blocking defect: the default export returned a factory
instead of being one, so a real session registered nothing while every unit test passed.

## Limits of this environment

- **A fully isolated agent home cannot run a turn here.** `pi --agent-dir $(mktemp -d)` stops before
  loading extensions with "No API key found for the selected model", because the isolated directory
  holds no credentials. Copying `auth.json` into it would hand around a private credential file, which
  this repository does not do. The plain-pi no-op is therefore covered by its unit test
  (`test/extension.test.mjs`, case h) and by the owner-run procedure in
  [docs/install-local.md](https://github.com/MaxGB23/gentle-pi-orca-status/blob/main/docs/install-local.md), not by a headless run here.
- **No TTY means no widget factory**, so the seam is never installed in `-p` mode. Any run that proves
  the seam's effect must be interactive.
- The four stored rows on this machine were written before this package existed; they are a schema
  reference, not evidence for or against the fix.
