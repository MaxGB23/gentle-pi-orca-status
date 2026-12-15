# Upstream issue draft (T8) — for owner approval, not posted

Target: the gentle-pi issue tracker. One issue, no pull request (S2: owner decision).

Title: **`herdr:busy` ignores background jobs, so a herdr pane reads as idle while a command is still
running**

---

## What happens

`herdr:busy` is computed from the subagent task store alone. A background job — a long build, a test
suite, a `gh run watch` — never raises it, so a herdr pane can show the session as idle while that
command is still running and will still write to the pane when it finishes.

## Evidence

At the call site the task list is filtered to owned subagent tasks before the busy projection runs:

- `extensions/gentle-agents.ts:2537` —
  `nextHerdrBusyAction(store.list(sessionId).filter((task) => ownedTaskIds.has(task.id)), emittedBusy)`
- `lib/herdr-busy.ts:31-55` — `nextHerdrBusyAction` counts entries whose `status` is not a finished
  status; there is no input path for a job record.

Jobs do reach a channel of their own (`gentle-pi:herdr-desktop:jobs`), so this is not "jobs are
invisible to gentle-shell"; it is specifically that the busy projection does not consider them.

## Expected

A pane with a running background job should read as busy, the same way it does for a running subagent.
Today the busy state answers "do I own subagents that have not finished", not "will this session still
write to the pane".

## Why it matters beyond one niche use

Any herdr consumer that relies on `herdr:busy` to decide whether a pane is finished inherits the same
gap: the pane goes idle, the consumer treats the turn as closed, and the job's output lands in a pane
that was already declared done.

## Environment

- gentle-pi: `5.1.0-main.a71b949fc184` (the packed main tarball) and a later `5.3.0-main` build, both
  reproduce by reading the two sites above.
- pi: 1.9.0. Windows 11, Node 24.
- Orca 1.4.292 as the consumer that surfaced it.

## Scope note

I am not affiliated with Gentle Programming, and this report proposes no patch — I hit it from a
consumer side, confirmed it by reading the two sites cited above, and am reporting it because the fix is
yours to make where the feature belongs.

---

## Owner checklist before posting

- [ ] Confirm the issue tracker URL and that issues (not only PRs) are welcome.
- [ ] Decide whether to name the environment versions in this much detail.
- [ ] Decide whether to mention that a pi-side workaround exists (left out on purpose: it is not a fix).
