# Release prep: packaging trim, CI gates and contribution policy

Plan for finishing `gentle-pi-orca-status` before T7 (publish). It records what is already true, what
remains, and the claims a judge can falsify. Nothing below is implemented yet except where a row says
`Commit:`.

## Specs

- **S1** — "Version 0.1.0 inicial." Package version is `0.1.0`.
- **S2** — "docs no debe ir al tarball si queremos que sea un paquete super pequeño" and "una extension
  debe ser minima para el mejor rendimiento en agentes que pueden tener multiples extensiones conviviendo
  juntas". `files` ships runtime only.
- **S3** — "la principal será la 2". `docs/images/readme-main.jpeg` is the README main image.
- **S4** — "añadelas a un dir de propuestas o candidatas, no quiero perderlas por ahora". Rejected
  candidates live in `notes/image-candidates/`, untracked.
- **S5** — "Corrige el claim". The README load-order claim is corrected to match the ledger.
- **S6** — "delega un subagente a que explore las politicas de contribucion de nuestros otros proyectos, y
  nos diga cuales aplican a este, ya que este no debe copiarlas, es un producto sencillo que requiere lo
  minimo, ademas que revise el ci".
- **S7** — "siempre sin sobreingeniería". Every remaining task must justify itself by an observed failure
  it prevents; a task with no such failure is dropped.
- **S8** — "no afirmemos algo sin evidencia". A premise about another program stays a hypothesis until it
  is measured or cited.

## Claims (what a judge can falsify)

| # | Claim | Evidence |
|---|---|---|
| D1 | At this commit `npm pack --dry-run` prints 8 files, 12.1 kB package size, 32.4 kB unpacked: `LICENSE`, `README.md`, `package.json`, and 5 files of `src/`. | re-run `npm pack --dry-run` |
| D2 | Before commit `ebff73a` the same command printed 15 files, 33.4 kB, 91.1 kB unpacked (7 files of `docs/` among them). | re-run at `0cfba2c` |
| D3 | `npm test` runs 71 passing tests over 6 suites; `package.json` names all 6; `test/manifest.test.mjs` fails when a suite under `test/` is not named in the script. | re-run `npm test`; `test/manifest.test.mjs:84-92` |
| D4 | `test/manifest.test.mjs:58-63` pins the lockfile root version to `package.json`; `:40-57` pins CI actions, runner names, the three commands and the absence of publish/release. | read `test/manifest.test.mjs` |
| D5 | No file of `src/`, `test/` or `tools/` reads `docs/` at runtime, and no test asserts the contents of `files`. | `grep -rn docs src test tools` |
| D6 | `main` is 42 commits behind this branch and lacks `src/`, `docs/install-local.md` and `docs/images/readme-main.jpeg`; the README image and docs links point at `main`, so they resolve only after merge. | `git rev-list --count main..HEAD`; `git ls-tree -r --name-only main` |
| D7 | `package.json` declares neither `engines` nor `scripts.prepublishOnly`. | read `package.json` |
| D8 | The host floors are higher than `22`: `@earendil-works/pi-coding-agent@1.10.0` declares `engines.node >=22.19.0`; `gentle-pi@5.3.0` declares `^22.19.0 \|\| >=23.6.0` (read from installed `node_modules`). | `node_modules/*/package.json` |
| D9 | Neither sibling project uses DCO or CLA; both require issue-first with `status:approved`, typed labels, a branch pattern and a PR-policy job. | `M:/funky-forge-v2/CONTRIBUTING.md:6-24`, `M:/funky-secure-v2/CONTRIBUTING.md:39-42,80-81` |
| D10 | npm always includes `README.md` and `LICENSE` in the tarball regardless of `files`. | npm docs "Developers" |
| D11 | Whether npmjs.com renders a relative README image path was not verified here (the page answers 403 through Cloudflare); both sibling packages ship their image inside the tarball and use a relative path, so that evidence does not decide it. | `curl` attempt; `npm view funky-secure readme` |
| D12 | The native review lineage `review-ee379e3a0c92228e` approved the frozen target `sha256:255e0a19d89596c0b5ee6c35ff1619b60f3b3bea1d5d4c791b98cc19e3502935` (4 files, 38 lines, medium tier) and its authority was acknowledged. | review closure payload |

## Tasks

- **T1** — `engines` in `package.json`. Proposed value `>=22.19.0`, the floor of the peer host (D8), not
  `>=22`. Acceptance: `npm test` green and `npm pack --dry-run` still 8 files. Commit: —
- **T2** — `scripts.prepublishOnly: "npm run typecheck && npm test"`. Acceptance: the script runs the two
  commands and exits non-zero when either fails. Commit: —
- **T3** — pin the trimmed surface in `test/manifest.test.mjs` with one assertion:
  `assert.deepEqual(pkg.files, ["src"])`. Acceptance: the suite fails when a `docs` entry returns.
  Commit: —
- **T4** — DROPPED as overengineering (S7): pinning CI runner labels to exact images and SHA-pinning
  actions. No observed failure it prevents; the sibling repos needed it for their own drift gates.
- **T5** — README/docs polish at T7: recompute every number the README states (test total, file count),
  and say plainly in the README that the docs links and the image resolve only after merge (D6).
  Commit: —
- **T6** — contribution policy: an owner decision, not a task yet. Option A: no `CONTRIBUTING.md`; three
  lines in the README (conventional commits, run `npm test` and `npm pack --dry-run`, issues welcome).
  Option B: a short `CONTRIBUTING.md` carrying only those three lines. Everything else from the siblings
  is dropped (S6, S7). Commit: —
- **T7** — deferred to the publish task: tag-triggered release workflow, `id-token: write`, tag==version
  guard, and the decision on `--provenance` (both siblings avoided it). Commit: —
- **T8** — deferred to the backlog session (obs 1942). Commit: —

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
