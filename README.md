# 👻 Orca Status for Gentle Shell

Package: `gentle-pi-orca-status` · a pi extension for Gentle Shell

**Accurate Orca status rows for Gentle Shell sessions: a pane stays `working` — and says what it is
waiting for — while background subagents, jobs or CI waits are still pending.**

![gentle-pi-orca-status: a Gentle Shell window listing agent rows in the four Orca states — working, done, blocked and waiting](https://raw.githubusercontent.com/MaxGB23/gentle-pi-orca-status/main/docs/images/readme-main.jpeg)

## 💡 Why this exists

Gentle Shell with Orca painted every pane `done` the moment a turn ended, even when a background
subagent, a background job or a CI wait was about to resume that session. A `done` row that sometimes
means "maybe done" is tolerable with one session. With several running in parallel it is how you lose
the thread: you cannot tell which pane still has work coming and which one is genuinely finished.

This package fixes the row. It keeps the session non-terminal while real work is pending and names the
counts, so the row answers the question you actually have: *is this session still working?* And since
Orca itself renders the corrected row, so does the remote view — when you check your sessions from a
phone through Orca Relay, what you see is the corrected status.

It is a **pi extension**. Nothing installs into Orca, and no Orca plugin is involved.

**Status: release `0.2.0`.** The package is published on npm (`npm view gentle-pi-orca-status`); `0.2.0` is the current version. The code lives in
`src/` with its 97 tests and a real-session harness (`npm run harness`). The execution ledger is
`odd/tasks/pi-orca-status.md`; the reference docs are listed below.

## 📦 Install

The command depends on how Gentle Shell is installed:

```bash
# Standalone Gentle Shell: its own agent home (~/.gentle-shell/agent)
gentle-shell install gentle-pi-orca-status

# Gentle Shell on top of your main pi: pi's agent home (~/.pi)
pi install gentle-pi-orca-status
```

- **Standalone Gentle Shell** has its own agent home (`~/.gentle-shell/agent`) and its own
  `settings.json`, so a package installed with `pi install` lands in `~/.pi` and is never seen there.
  Use `gentle-shell install`.
- **Gentle Shell on top of your main pi** shares pi's agent home (`~/.pi`). Use `pi install`.

Or from the repository — `gentle-shell install git:github.com/MaxGB23/gentle-pi-orca-status`, or
`pi install git:github.com/MaxGB23/gentle-pi-orca-status` on top of your main pi — or from a local
checkout: `gentle-shell install /path/to/gentle-pi-orca-status` (or the same with `pi install`), where
the directory is loaded from its resolved path without copying it, so an edit there is live after
`/reload`.

Then restart the session (or `/reload`) so `session_start` runs. The extension installs its wrapper from
a `ui.setWidget` factory, because `session_start` hands no terminal and no other lifecycle event does.

For the identity fields the nesting order does not matter: Gentle Shell's own identity wrapper (in
`gentle-pi`) stamps `app` and this one copies `state`/`message` from the host status, so either nesting
keeps the identity intact. The same holds across `/reload`: the extension hands the corrected row back
to the host status while keeping the terminal's cached gentle-shell identity, and pending work
corrects again when the next bus report arrives. Both wrapper orders are regression-tested.

The step-by-step real-pane procedure is in [docs/install-local.md](https://github.com/MaxGB23/gentle-pi-orca-status/blob/main/docs/install-local.md).

## 🔄 What it changes

| Situation (today) | Row today | Row with this package |
|---|---|---|
| Host publishes `working` mid-turn with work pending | `working` + session name | `working` + counts |
| Turn ends, background subagent still running | `done` | `working` + "1 subagent" |
| Turn ends, background job or CI wait still running | `done` | `working` + "1 job" |
| A dialog is open | `blocked` → `waiting` | unchanged |
| Turn ends, nothing pending | `done` | `done` (unchanged) |
| The turn failed | `done` + failure outcome | unchanged (never suppressed) |

## ✅ Requirements

- **Gentle Shell (`gentle-shell` / `gentle-pi`) >= 5.1.0.** The job registry and the busy channels only
  exist there. The build verified on 2026-12-14 is `5.3.0-main.9e4aed3e13bf`, while the npm registry
  publishes gentle-pi `5.3.0`. The manifest declares the `5.1.0` floor but cannot enforce it: pi does not
  install peers automatically. The extension checks at load and, when `PI_PROGRAM_STATUS_APP` is not
  `gentle-shell`, logs one line and returns without touching the status (`src/index.ts`, pinned by
  `test/extension.test.mjs` case h). That check reads the environment; it cannot probe the channels
  themselves, so a Gentle Shell host with a pre-5.1.0 `gentle-pi` loads as a silent no-op rather than a
  loud one. That gap is recorded in the ledger rather than papered over.
- **Orca 1.4.x** parsing OSC 7501. Verified against 1.4.292 on Windows; the original investigation read
  1.4.274, whose sources are no longer present on this machine.
- In **plain pi** this package is a deliberate no-op: `pi` core has no job subsystem, so there is
  nothing to roll up. It does not fail, it just does nothing.

## 🚫 What it does not do

- It does not add a fifth agent state; Orca validates a closed set of four.
- It does not set a row state directly: no Orca plugin API method can, and the only writer on the row
  path is the OSC report Orca already parses (inferred from the plugin API surface; see
  `docs/claim-audit.md`).
- It does not persist job history; gentle-shell keeps jobs in memory only.
- It does not touch herdr, and it does not depend on it. `herdr:busy` is a channel name the Gentle Shell
  runtime (`gentle-pi`, in its `gentle-agents` extension) chose for one of its event channels; it emits
  that channel in every session, Orca included, and this package only listens to it. The name is Gentle
  Shell's, not a dependency: this package depends on Gentle Shell's status path and on Orca's OSC 7501
  parsing, and on nothing else.

## 📚 Docs

| Doc | Answers |
|---|---|
| [docs/state-model.md](https://github.com/MaxGB23/gentle-pi-orca-status/blob/main/docs/state-model.md) | Which state is published for each input, and in what precedence. |
| [docs/architecture.md](https://github.com/MaxGB23/gentle-pi-orca-status/blob/main/docs/architecture.md) | Where the extension sits in the status path, and why there. |
| [docs/verification.md](https://github.com/MaxGB23/gentle-pi-orca-status/blob/main/docs/verification.md) | How to prove RED and GREEN by reading Orca's own database. |
| [docs/references.md](https://github.com/MaxGB23/gentle-pi-orca-status/blob/main/docs/references.md) | Every version-bound claim, with path and line. |
| [docs/decisions.md](https://github.com/MaxGB23/gentle-pi-orca-status/blob/main/docs/decisions.md) | What was rejected, and why. |
| [docs/claim-audit.md](https://github.com/MaxGB23/gentle-pi-orca-status/blob/main/docs/claim-audit.md) | The 2026-12-07 verification record with its 2026-12-14 drift check: every claim, its verdict, and what remains unverifiable. |

## 🤝 Contributing

Issues and pull requests are welcome — [CONTRIBUTING.md](https://github.com/MaxGB23/gentle-pi-orca-status/blob/main/CONTRIBUTING.md)
has the flow and the local commands: open an issue first for anything that changes behaviour, then
`npm ci`, `npm run typecheck`, `npm test`, `npm run check:sensitive`, and `npm pack --dry-run` when the
tarball or the README changes. Commits are conventional, one logical change each.

## 🌐 Community

Listed in the [pi packages gallery](https://pi.dev/packages/gentle-pi-orca-status). The repository
topics include `gentle-shell-package` for [Gentle Hub](https://gentlemanprogramming.com/gentle-hub/)
discovery; the Gentle Hub snapshot read before 0.1.0 was published (2026-12-12) had no entry yet and
discovery is eventual.

## ⚖️ Non-affiliation

Not affiliated with Stably (Orca) or with Gentle Programming (gentle-shell, gentle-pi). It relies
on Orca's public OSC 7501 parsing and on internal event channels of gentle-pi, which may change
without notice.
