# Local install and the real-pane test

The scenario this exists to settle: a real gentle-shell session inside Orca, with real background
work, on a machine where nobody is watching a test suite. If the row behaves here, the install is doing
its job; if it does not, the earlier evidence was worth exactly what it cost.

## What you need

- gentle-shell with gentle-pi ≥ 5.1.0 (the job registry and the busy channels live there).
- Orca 1.4.x parsing OSC 7501.
- This checkout.

## Install

```bash
# from inside the checkout (the directory is resolved, not copied, so edits are live after /reload):
gentle-shell install .     # standalone Gentle Shell

pi install .               # Gentle Shell on top of your main pi

# or by path, from anywhere:
gentle-shell install /path/to/gentle-pi-orca-status
pi install /path/to/gentle-pi-orca-status
```

The command depends on how Gentle Shell is installed: a standalone installation keeps its own agent home
(`~/.gentle-shell/agent`) and its own `settings.json`, so a package installed through plain `pi` lands
in `~/.pi` and this shell never sees it; on top of your main pi, `pi install` is the right command.
Then restart the session, or `/reload`. The declaration lives in that home's `settings.json`;
`pi config` (or `gentle-shell -- config`) shows what is enabled and lets you disable it again. The
published route is `gentle-shell install gentle-pi-orca-status` (or `pi install gentle-pi-orca-status`
on top of your main pi); a local checkout has no registry entry and no version to pin.

## RED first, then GREEN

Run the pair in the same pane, minutes apart. RED is the control: without the extension the row goes
terminal, and that is what proves the test can see the difference.

1. **RED** — disable the extension (`pi config`), restart, start a background job
   (`sleep 20; echo done` as a background command, or a subagent) and let the turn end while it runs.
   The Orca row for this pane goes `done` or `idle` with work still pending. That is the defect.
2. **GREEN** — enable it again, restart, repeat the same scenario. The row must stay `working` with a
   count ("1 job", "2 subagents"), and when the work drains it must return to `done` on its own.
3. Do it once more with a **second pane idle at the same time**: the idle pane must stay `done`, which is
   the check that another session's work never reaches this row.

## Observing without screenshots

From the checkout, while the session runs:

```bash
node tools/status-db.mjs --decoded
```

Each line is `agentType`, `state`, boundary, worktree and receipt time. Two things to confirm: the row
for this worktree reaches `working` while work runs, and `agentType` stays `gentle-shell` throughout. A
row that changes identity is a failure of the whole design, not a cosmetic issue.

## Instrumented run (optional)

If the row does the right thing but you want to see the exact objects:

```bash
ORCA_STATUS_PROBE=/c/Users/<user>/AppData/Local/Temp/orca-forwarded.jsonl \
  pi -e ./tools/probe-status.mjs -e ./src/index.ts
```

The probe is loaded first on purpose: the package's seam then wraps the probe, so every value the seam
forwards is recorded. If the file stays empty, the order was the other way round — swap the two `-e`
flags.

## What counts as a verdict

- GREEN in a real pane, with counts, and a clean return to `done` when work drains.
- No new process, file or handle on the turn path.
- An idle neighbouring pane untouched.
- Nothing in the log: the package writes at most one line, and only when it refuses to load.

Known limits to keep in mind while judging: the counts message has not been observed reaching Orca's
database (the stored rows carry state and identity, not our message); the revert needs a bus event to
fire; and a gentle-pi older than 5.1.0 loads as a silent
no-op rather than a loud failure.
