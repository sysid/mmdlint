# HowTo — Build, Bump & Publish

A concise guide for releasing `@sysid/mmdlint` to npm. All commands run from the repo root; `make help` lists every target.

## Prerequisites

- **Node.js** ≥ 22.12 (`node --version`)
- **npm** account with publish rights to `@sysid` (`npm login`)
- [**bump-my-version**](https://github.com/callowayproject/bump-my-version) on `PATH` (`pipx install bump-my-version`)
- **gh** CLI authenticated, and `GITHUB_TOKEN` exported — used to create the GitHub release

```bash
make install   # npm install
```

## Install locally

To use the `mmdlint` command on your machine straight from this repo:

```bash
make link      # build + npm link → global `mmdlint` symlinked to dist/
make unlink    # remove it
```

`npm link` symlinks the package into your global prefix (`$(npm config get prefix)`), so rebuilds (`make build`) take effect with no re-link. Once published, anyone can instead install the released version with `npm install -g @sysid/mmdlint`.

## Build

```bash
make build     # npx tsc → dist/
make clean      # rm -rf dist
```

`dist/` is gitignored and is regenerated on publish (`prepublishOnly` runs the build). Before any release, run the full gate:

```bash
make check     # lint + typecheck + test (biome, tsc --noEmit, vitest)
```

CI (`.github/workflows/ci.yml`) runs `make all` on Node 22 and 24 for every push to `main` and every PR; make
sure it is green before bumping.

## Fix vulnerable dependencies

```bash
make audit       # list findings; exit 1 if there are any
make audit-fix   # update within the ranges in package.json, then run `make all`
```

`npm audit --omit=dev` lists only what reaches users. If a finding needs a major upgrade, `npm audit` suggests
`--force`. Don't: raise that version in `package.json` yourself. An older major than the suggested one may be enough,
and may not need a newer Node.

## Follow GitHub's Mermaid version

`mmdlint` pins the Mermaid version github.com renders with, not npm's latest. Both targets need network:

```bash
make check-mermaid    # exit 1: versions differ; exit 2: GitHub's version could not be read
make update-mermaid   # sets the pin and the lockfile; review the diff, run `make all`, commit, release
```

GitHub documents its version nowhere. `scripts/mermaid-version.mjs` reads it from the script of GitHub's Mermaid
renderer page. If it exits 2, GitHub has probably changed that page: compare with what an `info` diagram in any
GitHub issue shows, then adapt the script.

If the new Mermaid needs a newer Node, `make test` fails until `engines` in `package.json` matches. Change the Node
versions in `.github/workflows/ci.yml` along with it.

## Bump

Version lives in `VERSION` and `package.json`, kept in sync by `.bumpversion.toml`. Pick the SemVer level:

```bash
make bump-patch   # 0.1.0 → 0.1.1
make bump-minor   # 0.1.0 → 0.2.0
make bump-major   # 0.1.0 → 1.0.0
```

Each target (requires `GITHUB_TOKEN`):

1. `bump-my-version bump --commit --tag` — edits `VERSION` + `package.json`, commits, tags `v<new>`
2. `git push && git push --tags`
3. `gh release create v<new> --generate-notes`

## Publish

```bash
make publish   # runs `check`, verifies npm login, then `npm publish --access public`
```

`publish` does **not** bump — release order is: `make check` → `make bump-<level>` → `make publish`.

Or publish from GitHub Actions (`.github/workflows/publish.yml`), manual trigger only, via npm trusted publishing
(OIDC, no `NPM_TOKEN`; adds provenance). After `make bump-<level>` has pushed the tag:

```bash
make publish-workflow   # starts publish.yml from the tag v<VERSION>
make check-published    # does npm serve VERSION? Can take a few minutes after the run is done
```

The workflow refuses to run unless the ref is the tag `v<VERSION>` and `VERSION` matches `package.json`, then runs
`make all` and `npm publish --access public`. One-time setup on npmjs.com → `@sysid/mmdlint` → Settings →
Trusted Publisher: GitHub Actions, owner `sysid`, repository `mmdlint`, workflow `publish.yml`. Under "Allowed actions",
also allow `npm publish`: new publishers allow only `npm stage publish`. Publish within 2 days, or the setup expires.

## One-shot release

```bash
make bump-patch && make publish
```
