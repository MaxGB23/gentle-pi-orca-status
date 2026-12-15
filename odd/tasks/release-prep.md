# Release prep: packaging trim, CI gates and contribution policy

Plan for finishing `gentle-pi-orca-status` before T7 (publish). It records what is already true, what
remains, the claims a judge can falsify, and the adjudications of rounds `r1-release-prep` and
`r2-release-prep`. A task whose row carries a `Commit:` has landed; the rest is pending, and every open
item is named as such.

## Specs

- **S1** — "Version 0.1.0 inicial." Package version is `0.1.0`.
- **S2** — "docs no debe ir al tarball si queremos que sea un paquete super pequeño" and "una extension
  debe ser minima para el mejor rendimiento en agentes que pueden tener multiples extensiones conviviendo
  juntas". `files` ships runtime only.
- **S3** — "la principal será la 2". `docs/images/readme-main.jpeg` is the README main image.
- **S4** — "añadelas a un dir de propuestas o candidatas, no quiero perderlas por ahora". Rejected
  candidates live in `notes/image-candidates/`, which `.gitignore:12` ignores: kept on disk only, so a
  `git clean -X` or a disk loss removes them.
- **S5** — "Corrige el claim". The README load-order claim is corrected to match the ledger.
- **S6** — "delega un subagente a que explore las politicas de contribucion de nuestros otros proyectos, y
  nos diga cuales aplican a este, ya que este no debe copiarlas, es un producto sencillo que requiere lo
  minimo, ademas que revise el ci".
- **S7** — "siempre sin sobreingeniería". Every remaining task must justify itself by an observed failure
  it prevents; a task with no such failure is dropped.
- **S8** — "no afirmemos algo sin evidencia". A premise about another program stays a hypothesis until it
  is measured or cited.
- **S9** — "funcionamos sin herdr, somos agnosticos, unicamente gentle shell y orca". The extension depends on
  gentle-shell and Orca's OSC 7501 parsing only; `herdr:busy` is a channel name that `gentle-agents` emits
  with no herdr guard, not a transport.

## Claims (what a judge can falsify)

Numbers carry their measuring command; re-run it, they drift with every edit.

| # | Claim | Evidence |
|---|---|---|
| D1 | `npm pack --dry-run` prints 8 files: `LICENSE`, `README.md`, `package.json`, 5 files of `src/`; at `43b8511` the sizes were 12.2 kB packed and 32.7 kB unpacked (they drift with README edits; re-run the command). | `npm pack --dry-run` |
| D2 | Before commit `ebff73a` the same command printed 15 files (7 of them under `docs/`), 33.4 kB packed, 91.1 kB unpacked. | `git archive 0cfba2c \| tar -x -C <tmp>` then `npm pack --dry-run` in `<tmp>` |
| D3 | `npm test` runs 71 passing tests across 6 test files (the runner prints `suites 0`: it reports no suite objects); `package.json` names all 6; `test/manifest.test.mjs:85-94` (assertion at line 93) fails when a file under `test/` is not named in the script. | re-run `npm test` |
| D4 | `test/manifest.test.mjs:41-55` pins CI actions, runner names, the three commands and the absence of publish/release; `:61` pins the lockfile root version to `package.json`. | read `test/manifest.test.mjs` |
| D5 | No file of `src/`, `test/` or `tools/` reads `docs/` at runtime, and no test mentions `files`. | `grep -rn docs src test tools` |
| D6 | `main` lacks `src/`, `docs/install-local.md` and `docs/images/readme-main.jpeg`. Six of the seven docs the README links already exist on `main`, so the docs table resolves now; only the `docs/install-local.md` link and the image resolve after merge. The branch is ahead of `main` and gets further ahead with every commit (`git rev-list --count main..HEAD`: 43 at `43b8511`). | `git ls-tree -r --name-only main` |
| D7 | `package.json` declares neither `engines` nor `scripts.prepublishOnly`. | read `package.json` |
| D8 | The host floors are: `@earendil-works/pi-coding-agent@1.10.0` declares `engines.node >=22.19.0`; `gentle-pi@5.3.0` declares `^22.19.0 \|\| >=23.6.0` (installed `node_modules`). Their intersection is gentle-pi's range: `^22.19.0 \|\| >=23.6.0`. | `node_modules/*/package.json` |
| D9 | Neither sibling project uses DCO or CLA. Both require issue-first; `funky-secure` labels an issue `status:approved` before it is workable, names the branch pattern `type/description`, requires one `type:*` label and runs `pr-policy` on pushes to `main`. | the sibling repositories' `CONTRIBUTING.md` (github.com/MaxGB23/funky-forge, github.com/MaxGB23/funky-secure), read in the owner's checkouts; those paths are local to that machine and not reproducible from this repo |
| D10 | npm always includes `README.md` and `LICENSE` in the tarball regardless of `files`. | npm docs "Developers" |
| D11 | Whether npmjs.com renders a relative README image path was not verified here (the page answers 403 through Cloudflare); both sibling packages ship their image inside the tarball and use a relative path, so that evidence does not decide it. | `curl` attempt; `npm view funky-secure readme` |

## Considered inputs and failure paths (round `r1-release-prep`, Q8)

- **Install without gentle-shell.** `peerDependencies.gentle-pi >=5.1.0` is not optional. What npm does
  with that peer was not measured here (npm >= 7 auto-installs peers or fails with ERESOLVE rather than
  leaving one unresolved — unverified); the README already says plain pi is a deliberate no-op, and
  `test/extension.test.mjs` disables the no-op check at case (h). No new task.
- **Node 23.0–23.5.** Inside pi's `>=22.19.0` but outside gentle-pi's `^22.19.0 || >=23.6.0`; those
  users already get gentle-pi's own `EBADENGINE` warning at install. No `engines` field is added (T1
  dropped).
- **Publish is immutable.** A published `0.1.0` cannot be replaced; the only routes are deprecate or
  `0.1.1`. A bad publish is superseded, never unpublished; no rollback is promised.
- **Release workflow (T7)** runs on tags and needs `id-token: write`; whatever publish-time script exists
  then fires inside CI, not on a laptop.
- **Publish ordering (round 2).** T7's tag publish must follow the merge to `main`: publishing first
  ships a public npm README whose image and `docs/install-local.md` link are 404 until the merge lands.
- **Trusted publisher (round 2).** `id-token: write` alone does not authenticate; the trust relationship
  on npmjs.com (repository + workflow) has to be configured, or the tag job fails at publish.

## Tasks

- **T1** — DROPPED (S7; explorer and `funky-insano` agree after a measured npm probe: `engines` is
  advisory — install exits 0 with `npm warn EBADENGINE` — and a hard gate only under `engine-strict`, so
  it prevents no observed failure; below the host floor pi itself does not run and both peers already
  print their own `EBADENGINE`). If ever overridden, the only correct value is the D8 intersection,
  `^22.19.0 || >=23.6.0`, pinned by one assertion in `test/manifest.test.mjs`. Commit: —
- **T2** — DROPPED (S7, both judges agree): `prepublishOnly` would add a publish-time gate that CI
  already covers with `npm run typecheck` and `npm test`, and no observed failure motivates it. Its
  acceptance was also unreachable without a real publish. Commit: —
- **T3** — pin the trimmed surface in `test/manifest.test.mjs` with one assertion:
  `assert.deepEqual(pkg.files, ["src"])`. Acceptance: the suite fails when a `docs` entry returns.
  Commit: `0acecd1`.
- **T7** — the publish task, after the merge (D6). Done so far: `.agents/skills/release/SKILL.md` and
  `.github/workflows/release.yml` (staging over OIDC, tag trigger, tag==version check, packed-set gate,
  dist-tag `next` for prerelease tags, no `--provenance`, no helper scripts), commit `b38f76b`, corrected
  in `093260d` (dist-tag) and by the advisory pass in `8e61f42` (tag==version check, packed-set gate).
  Remaining and owner-side, in this order: claim the package with
  a first `npm stage publish` (the trusted publisher can only be configured once the package exists),
  then configure the trusted publisher on npmjs.com for this repository and workflow `release.yml`, then
  tag the merged commit. Commit of the skill and workflow: `b38f76b`.
- **T4** — DROPPED as overengineering (S7): pinning CI runner labels to exact images and SHA-pinning
  actions. No observed failure it prevents.
- **T5** — README/docs polish at T7: recompute the numbers the README states (today only the test total,
  `71 tests` at `README.md:12`; the README states no file count). Commit: —
- **T6** — decided Option B (owner, L5): a minimal `CONTRIBUTING.md` — issue first for behaviour changes,
  the local commands, conventional commits in one logical change, a scope note, and no DCO, CLA or
  labels. Everything else from the siblings is dropped (S6, S7). Commit: `6a0df25`.
- **T8** — DROPPED (owner, L7): no upstream issue is filed. gentle-pi is the shell and keeps its own
  scope; Orca is a niche its users do not ask for, and extensions are the extension point.
  `odd/issue-draft.md` is removed. Commit: —

## Adjudication — round `r1-release-prep`

Artifact frozen: `odd/tasks/release-prep.md` at commit `43b8511fae3f43619c78a90877130130fece9007`, blob
`7d35f2c536a7b24ad4311af5ebc40c1da56b6de1`, 78 lines. Mode PAIR (purpose `cover`): `jd-judge-a`
(`opencode-go/deepseek-v4.1-flash`, task `mxnw7ibw-2-hbxr`, 12 rows) and `jd-judge-b`
(`opencode-go/muse-spark-1.3-contributor`, task `mxnw7ic0-3-ox6c`, 7 rows); 9 questions, 19 rows
returned. Judges: verdicts are the parent's; the parent verified each finding before it became work
(rule 8).

Verify, decision before launch: met — the round-1 artifact carried counts; the exit codes quoted below
came from the parent's runs, not from the artifact.
Verify, result: the parent ran `npm test` → exit 0, 71/71, and `npm pack --dry-run` → exit 0, 8 files,
12.2 kB / 32.7 kB packed/unpacked. Prior-commit sizes re-run by the parent through `git archive 0cfba2c`
into a temporary directory → 15 files, 33.4 kB / 91.1 kB.

| Finding | Verdict | Fact that decided it |
|---|---|---|
| JD-A-001, JD-B-001 (D1 sizes) | **confirmed** | parent's re-run prints 12.2 kB / 32.7 kB; the plan cited figures measured before the README edit. D1 now carries the command and the date-free wording. |
| JD-A-002, JD-B-002 (D6 count) | **confirmed** | `git rev-list --count main..HEAD` = 43 at `43b8511`; the count grows with every commit, so D6 keeps the durable absence and the command, not a frozen number. |
| JD-A-003, JD-B-007 (D3 citation) | **confirmed** | the suite spans `test/manifest.test.mjs:85-94`, the deciding assertion is line 93. Fixed to `:85-94`. |
| JD-A-004 (D4 citation) | **confirmed** | CI test spans `:41-55`; the lockfile version assertion is line 61. Fixed. |
| JD-A-005 (D9 citation) | **confirmed** | `funky-secure/CONTRIBUTING.md:69-71` is where `status:approved` is stated, `:80-81` the branch regex, `:145` `pr-policy`; citation now names all four spans. |
| JD-A-006, JD-B-005 (D12 unverifiable) | **confirmed** | the review payload exists only in the session, not in the repository. D12 was removed from the claims table; the review record is session evidence. |
| JD-A-007, JD-B-003 (T1 range) | **confirmed** | gentle-pi@5.3.0 declares `^22.19.0 \|\| >=23.6.0`; T1 now uses the intersection and names the acceptance. |
| JD-A-008, JD-A-009, JD-B-004 (T2) | **confirmed** | CI pins `typecheck` and `test` at `test/manifest.test.mjs:41-55`; no observed failure motivates `prepublishOnly`, and the acceptance needed a real publish. T2 dropped. |
| JD-A-010 (T1 overengineering) | **confirmed** | under S7 `engines` is advisory metadata with no observed failure; T1 became an open owner decision with that trade stated. |
| JD-A-011, JD-A-012 (Q8/Q9 gaps) | **confirmed** | added to "Considered inputs and failure paths": install without gentle-shell, Node 23.0–23.5, immutable publish with no rollback promise, release workflow publishing at T7. |
| JD-B-006 (D2 sizes unverified by a judge) | **confirmed as a gap, closed by the parent** | a read-only judge cannot check out a commit; the parent measured 33.4 kB / 91.1 kB through `git archive` into a temporary directory. D2 keeps the recipe. |

Questions with no row from both judges: Q3 (sweeps and absences), Q4 (third-party premises), Q6
(substitution and ordering). `jd-judge-b` also returned no row for Q5 and Q9; `jd-judge-a` returned rows
for both (JD-A-008 for Q5, JD-A-012 for Q9).

Deferred rows: none. Working record `.judge/r1-release-prep/` stays until round `r2` closes, then the
parent deletes it.

## Adjudication — round `r2-release-prep`

Artifact frozen: `odd/tasks/release-prep.md` at commit `59c2099ee70287b43ada376cfcf8c786dea4b3f9`, blob
`ea1d87e86789e557f149a545a8155f111cb17368`, 131 lines; corrections range `43b8511..59c2099` (+72/-19).
Mode PAIR, purpose `cover`: `jd-judge-a` (`opencode-go/deepseek-v4.1-flash`, task `mxnwgli1-5-ikm7`, 7
rows) and `jd-judge-b` (`opencode-go/muse-spark-1.3-contributor`, task `mxnwglij-6-lycl`, 6 rows); 8
questions, 13 rows returned, 0 refuted. Cap reached: this is round 2 of 2 for this artifact; a third
would be a human decision.

Verify, decision before launch: met — the round-2 artifact carries counts and its round-1 record quotes
exit codes. Verify, result: the parent re-ran `npm test` (exit 0, 71/71) and `npm pack --dry-run` (exit 0,
8 files); no new measurement was needed beyond `git ls-tree -r --name-only main` and the README grep.

| Finding | Verdict | Fact that decided it |
|---|---|---|
| JD-A-001 (D6 overstates what main lacks) | **confirmed, CRITICAL** | `git ls-tree -r --name-only main` lists six of the seven linked docs; only `docs/install-local.md` and `docs/images/readme-main.jpeg` are absent. D6 rewritten; T5 no longer promises a false README statement. |
| JD-A-002, JD-B-R2 ("6 suites") | **confirmed** | `npm test` prints `tests 71` and `suites 0`; six is the number of test files. D3 now says test files and states what the runner prints. |
| JD-A-003, JD-B-R4 (unmeasured npm premises) | **confirmed** | T1's "advisory" sentence and the gentle-pi 5.1/5.2 floors were stated as fact; S8 applies. T1 now marks the npm behaviour as an unmeasured premise. |
| JD-B-R1 (round-1 verify basis) | **confirmed** | the round-1 artifact carried counts, not exit codes; the exit codes were the parent's runs. Wording fixed. |
| JD-A-004 (trusted publisher not configured) | **confirmed** | `id-token: write` alone does not authenticate; the npm trust relationship for repository+workflow must exist. Added to T7 and to the considered inputs. |
| JD-A-005, JD-B-R3 (publish before merge) | **confirmed** | no step ordered T7 after the merge; now D6 and T7 say so, and the gap is listed as a considered failure path. |
| JD-A-006 (T7 pre-commits guards under S7) | **confirmed** | tag==version and a dry-run step were promised with no failure named, and neither sibling runs `--dry-run`. T7 now names only the trusted publisher, the tag publish and the `--provenance` decision; extra guards need an observed failure. |
| JD-A-007 (T5 names a non-existent file count) | **confirmed** | `README.md:12` states `71 tests` and no file count. T5 fixed. |
| JD-B-R5 (peer behaviour in npm >= 7) | **confirmed** | stated as fact without measurement; now marked unverified. |
| JD-B-R6 (candidates are ignored, not untracked) | **confirmed** | `.gitignore:12` (`notes/`) hides `notes/image-candidates/`, so `git clean -X` or disk loss removes them; S4 now says ignored. |

Questions with no row: Q1 and Q3 (both judges), Q7 (`jd-judge-b`); `jd-judge-a` returned JD-A-006 and
JD-A-007 for Q7. Deferred rows: none. Round 2's corrections are unjudged by construction (the cap is two
rounds); they are listed here so a later reader knows what no judge saw.

## Log

- **L1** — verbatim, 2026-12-15: "no puedo regenerar, la principal será la 2. Version 0.1.0 inicial. Creo
  que docs no debe ir al tarball si queremos que sea un paquete super pequeño. La imagen la optimizo
  despues, pero creo que no hace falta empaquetarla, creo que npm muestra la img de gh, segun mis paquetes
  previos que he subido a npm, pero no afirmemos algo sin evidencia. Yo creo que una extension debe ser
  minima para el mejor rendimiento en agentes que pueden tener multiples extensiones conviviendo juntas.
  Pero no sé si los docs sean vitales, dame tu opinion. Con este punto empezamos hoy."
- **L2** — verbatim: "añadelas a un dir de propuestas o candidatas, no quiero perderlas por ahora. Corrige
  el claim, y delega un subagente a que explore las politicas de contribucion de nuestros otros proyectos,
  y nos diga cuales aplican a este, ya que este no debe copiarlas, es un producto sencillo que requiere lo
  minimo, ademas que revise el ci".
- **L3** — verbatim: "crea un plan, y delega funky judge, para ver qué dicen, la idea es atacar datos
  mencionados, y tambien que el juez b nos diga posibles edge cases que no estamos considerando, siempre
  sin sobreingeniería".
- **L4** — verbatim, 2026-12-15: "Entonces funcionamos sin herdr, somo agnosticos, unicamente gentle
  shell y orca". Recorded as S9.
- **L5** — verbatim, 2026-12-15: "creo que el contributing es necesario, será un repo open source y todo
  aporta, nos limita solo en readme. Sobre el E1, no me queda claro, delega un subagente a que nos de una
  segunda opinion".
- **L6** — verbatim, 2026-12-15: "funki insano para la opinion final".
- **L7** — verbatim, 2026-12-15: "iremos con release entonces, y los pendientes los lanzaremos como otra
  release extra, para que salga el lote entero, una release es ceremonia, no iremos de patch en patch y
  minor. Ahora hay algo que te quiero contar, no queremos que gentle-pi de soporte a cosas de orca, es un
  repo dedicado a lo suyo, no van a implementar algo que solo usa una pequeña minoria de usuarios, ellos
  suelen preferir terminales mas que desktop, por eso usan herdr y otras. Por eso no lo veo viable,
  gentle-pi es una herramienta, el resto es extensible con extensiones del market. Dime qué opinas antes
  de arrancar con un release, requiero opinion".
- **L8** — verbatim, 2026-12-15: "dale, retiramos toda promesa de issue upstream, y preparas todo para el
  release, me dices cuando me toque hacer el login".
