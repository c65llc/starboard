# Starboard

[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg)](LICENSE)
[![Docs: starboard.uijig.com](https://img.shields.io/badge/docs-starboard.uijig.com-blue.svg)](https://starboard.uijig.com/)
[![Latest release](https://img.shields.io/github/v/release/c65llc/starboard?sort=semver)](https://github.com/c65llc/starboard/releases/latest)

Part of [UI Jig](https://uijig.com/), with [Airframe](https://airframe.uijig.com/)
(design tokens) and [Gantry](https://gantry.uijig.com/) (design rulings and evidence).

**The canonical user flows and screen layouts of your product, kept as plain
text in your repo — so every platform adapts one reference, and CI tells you
when the code and the reference disagree.**

Starboard is a CLI (plus a local-first PWA editor) for teams shipping one
product on several platforms — iOS, Android, web, desktop. It gives you:

- a **screen registry** with stable IDs, layout regions, and the source files
  that implement each screen on each platform;
- **flow documents** — Mermaid diagrams and steps that refer to screens by ID;
- **generated grey-box wireframes**, an app map and a screen catalog;
- a **formatter and linter** with stable rule IDs and JSON output, built for
  co-editing with AI agents;
- **agent skills** so Claude Code, Codex, Cursor, Gemini and others know how to
  work with it.

> **Status:** pre-1.0. The design is in
> [`docs/specs/2026-11-26-starboard-design.md`](docs/specs/2026-11-26-starboard-design.md);
> the first installable release was `v0.2.1`, and the VS Code extension and
> desktop app first ship in `v0.4.0`.

- **Website and docs:** <https://starboard.uijig.com/> — getting started,
  concepts, the rule reference, example galleries and the blog.
- **The app:** <https://starboard.uijig.com/app/> — the PWA editor, running
  locally in your browser (it works offline once loaded).
- **Editor:** the VS Code extension lints as you type and follows `@screen`
  references; each release attaches `starboard-vscode-<version>.vsix`. See
  [the editor guide](docs/guides/vscode.md).
- **Desktop:** the app for macOS, Windows and Linux opens a project folder
  and edits it in place; each release attaches the unsigned bundles. See
  [the desktop guide](docs/guides/desktop.md).

The site is published from each stable release (and from new blog posts).

## Install

Starboard is one static binary for macOS, Linux and Windows, on amd64 and
arm64.

**Binary download.** Each [release](https://github.com/c65llc/starboard/releases)
has `starboard_<version>_<os>_<arch>.tar.gz` (`.zip` for Windows) and a
`checksums.txt` of SHA-256 sums. Verify before you run it:

```bash
# The latest release (or set v to the one you want, without the "v").
v=$(curl -fsSL https://api.github.com/repos/c65llc/starboard/releases/latest | sed -n 's/.*"tag_name": *"v\([^"]*\)".*/\1/p')
os=linux arch=amd64   # os: linux | darwin | windows; arch: amd64 | arm64
base="https://github.com/c65llc/starboard/releases/download/v$v"
curl -fsSLO "$base/starboard_${v}_${os}_${arch}.tar.gz"
curl -fsSLO "$base/checksums.txt"
sha256sum -c --ignore-missing checksums.txt   # macOS: shasum -a 256 -c --ignore-missing checksums.txt
tar -xzf "starboard_${v}_${os}_${arch}.tar.gz" starboard && ./starboard version
```

**Go.** With Go installed:

```bash
go install github.com/c65llc/starboard/cmd/starboard@latest
```

A `go install …@latest` (or `…@vX.Y.Z`) build reports its module version;
a build from a local checkout reports `dev`.

**GitHub Action.** Run Starboard in CI without installing anything:

```yaml
- uses: c65llc/starboard@v0
  with:
    version: vX.Y.Z          # required: the exact release to download (the latest is on the badge above)
    args: lint               # default; split on whitespace, e.g. "lint --strict"
    working-directory: .     # default
```

The action downloads that release's archive for the runner (Linux, macOS or
Windows; x64 or arm64), checks it against `checksums.txt` and fails before
running anything if the SHA-256 does not match. `@v0` is a floating tag that
follows the latest 0.x release; at 1.0.0 the floating tag becomes `@v1`. The
binary itself is pinned by `version`; pin the action to a commit SHA too if
your policy requires it. Maintainers: [`docs/releasing.md`](docs/releasing.md).

## Web app

The PWA editor lives in `web/`, a pnpm workspace of two packages:

- `web/core` (`@c65llc/starboard-core`): the Go core compiled to
  WebAssembly (`starboard.wasm`, built by `make wasm` from
  `cmd/starboard-wasm`), run in a worker behind a typed client;
- `web/app` (`@c65llc/starboard-app`): the Preact app, served from `/app/`.
  [`web/app/README.md`](web/app/README.md) describes what it does and how it
  is laid out.

Tooling: Node 24 (`web/.nvmrc`) and pnpm 12, which corepack takes from the
`packageManager` field of `web/package.json` (`corepack enable` once).
Corepack picks pnpm from the `package.json` nearest the working directory,
so run pnpm from inside the directory, as `cd web && pnpm …` or
`cd web/app && pnpm …`, never `pnpm -C web …` from the root (that runs
whatever pnpm is the default, and the lockfile needs pnpm 12).
`web/pnpm-workspace.yaml` sets `minimumReleaseAge`, so pnpm resolves no
version published less than 3 days ago.

```bash
make build wasm                                 # bin/starboard and web/core/dist/starboard.wasm
cd web && pnpm install --frozen-lockfile
pnpm lint && pnpm build && pnpm test            # ESLint, tsc --noEmit, builds, Vitest (size budgets too)
cd app
pnpm exec playwright install chromium webkit firefox   # once
pnpm e2e                                        # Playwright on Chromium, WebKit and Firefox, against vite preview
pnpm dev                                        # http://localhost:5173/app/
```

`make web-test` runs the install, lint, build and tests (the CI `web`
job's steps); `make web-e2e` adds the Playwright run.

## Local browser gates

`make web-test`, `make web-e2e`, `make site` and `make vscode-test`, plus
the packages' direct unit/e2e/integration scripts, share
one local browser resource across checkouts. A second gate prints its wait
and starts when the first finishes; it never stops another agent's process.
The wrapper preserves the command's exit status and leaves tests, timeouts,
budgets and coverage unchanged. Nested gates share their parent's ownership.

For another UIJig repository, opt into the same coordinator from that
repository's working directory:

```sh
node /absolute/path/to/starboard/scripts/browser-gate.mjs -- make web-e2e
```

All participants use loopback port 43897. Set `UIJIG_BROWSER_RESOURCE_PORT`
to the same alternate port for every participant if that port is occupied
by another service. `UIJIG_BROWSER_RESOURCE_OWNER` is internal inherited
state; do not set it manually. The OS releases the lease when its owner
exits. Use ordinary interruption rather than killing the wrapper with
SIGKILL, which can leave orphaned children. Unwrapped commands do not
participate: check already-running suites before the first coordinated run.
Use the public scripts; `e2e:lanes`, `test:integration:run` and the Make targets
prefixed `browser-` are internal commands called with ownership already held.

## Agent skills

Starboard carries skills that teach coding agents (Claude Code, Cursor,
Copilot, Codex, Gemini, Aider) to keep the reference formatted, lint-clean
and in step with the code. Install them for the agents your project uses:

```bash
starboard skills install
starboard skills hooks claude-code   # print a hook that runs fmt and lint after each edit
starboard skills mcp claude-code     # print the config that starts the MCP server
```

Starboard never overwrites a skill file you edited; it stages the new
version under `.starboard/pending/` instead. `starboard mcp` serves the
reference to agents over MCP: typed tools to query screens and flows, follow
references, render wireframes and make formatted, linted edits. The full
guide is
[`docs/guides/agents.md`](docs/guides/agents.md).

## License

Copyright © 2026 C65 LLC. Starboard is free software, licensed under the
[GNU Affero General Public License v3.0 only](LICENSE) (`AGPL-3.0-only`).
