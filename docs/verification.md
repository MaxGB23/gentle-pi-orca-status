# Verification

Verification here is **observational, not visual**. Orca writes every agent status into its own
database, so both the defect and the fix are readable as rows. Screenshots are not evidence.

## Quick path

1. Snapshot the database (never read it in place while Orca holds it open).
2. Reproduce: end a turn with a live background subagent or job. Expect `state: "done"` — that is RED.
3. Install the extension, restart, repeat. Expect a non-terminal `state` plus a `msg` — that is GREEN.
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

There is no `sqlite3` on PATH; use `node:sqlite` (Node 24):

```js
import { DatabaseSync } from "node:sqlite";
// SNAP is the variable exported by the recipe above: one absolute path, bash and node agree on it.
const db = new DatabaseSync(process.env.SNAP + "/ls.db");
for (const r of db.prepare("select key, seq, value from rows").all()) {
  const v = JSON.parse(r.value);
  const [prefix, paneKey] = r.key.split("\0");
  console.log(prefix, paneKey, "seq=" + r.seq, JSON.stringify(v.payload));
}
```

## What to look for

| Field | Meaning | RED | GREEN |
|---|---|---|---|
| `payload.state` | Row state | `done` with work pending | `working` (or `blocked`) |
| `payload.mainAgent.state` | Same, nested | `done` | `working` |
| `payload.msg` | Free-text detail | absent | counts, e.g. "2 subagents" |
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
