# @c65llc/starboard-app

Starboard's local-first web app (a PWA), served from `/app/`. It opens a
project folder and views and edits its screens and flows with the same
lint, format and render results as the CLI, through `@c65llc/starboard-core`
(the Go core compiled to WebAssembly, in a worker). Nothing leaves the
device: no server, no telemetry, fonts self-hosted.

- **Chromium** (`showDirectoryPicker`): the folder opens read-write and is
  remembered in Recent (handles in IndexedDB). After a reload the browser
  asks again; **Reconnect folder** must be clicked.
- **Safari and Firefox**: the folder opens view-only, from the picker or a
  drop. Edits collect as **Not saved to disk** in the header, which lists
  the files changed and the files to delete; **Download changes** gives one
  changed file alone (named by its base name, its project path shown), or
  else a zip of project-relative paths with `.starboard-deleted.txt` listing the files
  to remove. Until the next edit, the header then offers **Downloaded —
  download again**, in case the browser blocked or lost the download.
- **Offline**: the service worker precaches the app, the core and the
  example after the first load.
- **Explore the example project** opens `examples/travel-app`, bundled at
  build time, in memory.
- **Live demos**: `/app/?demo=<name>` opens one of uijig.com's example
  projects, read from `https://uijig.com/demos/<name>.json`, in memory
  (`src/demo.ts`), on the address's route (`#/screens/<id>`) or the
  Gallery. uijig.com's walkthroughs embed the app this way; `_headers` lets
  that origin frame `/app/` and nothing else.

The app chooses by feature detection, never by user agent.

## Layout

- `src/host/` — `Host`, the only way to files: `fsaccess.ts`, `readonly.ts`,
  `memory.ts`, `vscode.ts` (the VS Code panel) and `tauri.ts` (the desktop
  app, `web/desktop`, whose entry is `src/desktop.tsx`, built into
  `dist-desktop/` by `vite.config.desktop.ts`); `host.ts` has the interface and the shared read logic
  (`core.scope` says which files a project uses, and which directories and
  files it can reach: a reload lists only those, so `dist/`, `target/` or
  `.venv` are never walked unless a root's `screenFiles` reach them, as the
  CLI's would; `.git` is never walked; a dropped folder reads its
  `node_modules` only once a root reaches them). Symbolic links: the browser
  shows none, so a root behind a link inside the project is reported
  missing, where the CLI follows it; `lint-parity.test.ts` pins this.
- `src/state.ts` — signals for the open project. Every change is `edit` in
  core → `files` → `host.write`, and each write is preceded by a `stat`:
  a file changed on disk is reloaded, never overwritten.
- `src/router.ts` — hash routes `#/`, `#/screens[/<id>]`, `#/flows`,
  `#/flows/<id>/edit|walk`, `#/map`. `src/App.tsx` maps each to a view.
- `src/flows/` — the flow editor's logic: the path's edits and layout, the
  steps, one flow's drafts and saves (`session.ts`), the Source view's
  CodeMirror, and SprigEdit for the description (`sprig.ts`, from the
  submodule `web/vendor/sprigedit`).
- `src/generated/chrome.css` — the chrome's design tokens (light and dark,
  standard and touch density, the macOS overlay title bar), emitted by
  Airframe from `airframe.yaml` in this directory, which extends the shared
  `app-design` base (neutral greys, system fonts, no accent hue) and adds
  the start screen's brand sizes and the old token names as aliases
  (`design-system/tokens/`). `src/app.css` uses only them. Never edit the
  generated file: change the tokens and run `airframe --root web/app build`
  (`make app-chrome-check` checks it is current).
- `src/components/AppShell.tsx` — the window: the sidebar (the view's
  navigator), the toolbar (project menu, view switcher, problems, pane
  toggles) and the right pane (Inspector and Agent). There is no footer;
  the version is in About.
- The shell is shared: `src/components/AppShell.tsx`, `src/views/Open.tsx`
  (the start screen), `src/shell.ts`, `src/components/Slots.tsx`,
  `src/host/window-chrome.ts` and the `ShellHost` interface
  (`src/shell-host.ts`) are byte-identical in Starboard, Gantry and
  Airframe. What differs (name, links, views, the desktop app's opening)
  is in `src/shell-adapter.ts`, Starboard's `ShellHost`. Change a shared
  file in all three apps with the same diff and update
  `shared-shell.sha256`; `test/unit/shared-shell.test.ts` checks it.

## Development

From `web/` (corepack picks pnpm from `web/package.json`; run pnpm from
inside the directory, never `pnpm -C`):

```sh
make build wasm                    # from the repository root, once
cd web && pnpm install --frozen-lockfile
cd app
pnpm dev                           # http://localhost:5173/app/
pnpm test                          # unit tests (Vitest); after a build, the size budgets too
pnpm build && pnpm e2e             # Playwright on `vite preview`, under the CSP
pnpm exec playwright install chromium webkit firefox   # first time only
pnpm icons                         # re-render public/icons from docs/brand
```

The production build carries the deployment's Content-Security-Policy as
a meta tag, and `vite preview` also sends it as a header (`vite.config.ts`),
so the e2e tests prove the app, and the core's and ELK's workers (which a
meta tag does not reach), run under it.

Size budgets (`test/unit/budget.test.ts`, on `dist/`): the app shell (the
entry's static imports, the core's worker, `wasm_exec.js` and the service
worker registration) at most 250 kB of JS gzipped; `starboard.wasm` at most
8.25 MB raw and 2 MB brotli. Without a build the test skips and says so; with
`CI` set it fails instead.

Firefox runs the view-only specs (open, readonly-download, offline). On
macOS, Playwright's Firefox crashes its content process once the editor has
changed a file, so `readonly-download` is `fixme` there and runs in CI on
Linux (c65llc/starboard#9).

Each queued checkout can choose its own preview server port with
`CI=1 STARBOARD_E2E_PORT=4253 make web-e2e` from the repository root. The value is
validated before it reaches the server command; the default remains 4173. CI never
reuses an existing server, so an occupied port fails rather than testing another
checkout's build. Browser correctness uses two CI workers and performance one.


Browser and native editor gates share `127.0.0.1:43897` across the three tools
and their worktrees. Updated gates register in arrival order under
`~/.cache/uijig/browser-queue-v1/<port>`. A delayed older registered waiter keeps
its turn; nested commands verify and inherit their parent's lease. Mixed legacy
gates still exclude one another, but do not participate in ordered admission.

Let an owner finish, or normally interrupt a job you own. Never change the port
to run overlapping suites, or delete a live waiter's registration. Dead process
registrations are reclaimed automatically; malformed entries report their exact
file and recovery instructions. Cleanup closes only that gate's owned identity
connections, so an idle observer cannot keep a completed command alive. This is
coordination, not supervision of SIGKILL-orphaned children.

`make browser-gate-check` runs the process regressions and the queue module's
95% line coverage floor. The same command runs in the existing macOS, Linux and
Windows CI jobs without building the GUI or installing web dependencies.

A preview server port such as `STARBOARD_E2E_PORT` does not change the shared resource gate.

## Wireframe SVG save boundary

The desktop Host has an optional `exportSvg(filename, svg)` port. It accepts a
suggested basename, asks the native save dialog for the destination, and returns
true after an atomic save or false on cancellation. Project writes/history are
separate. The menu/controller and other host save ports are tracked in #134; this
boundary alone does not yet offer an Export menu command.

`saveWireframeSvg` uses this optional host port when available. Browser folder,
view-only and example hosts instead start an SVG Blob download without writing
project files or changing undo history. Object URLs survive the click and are
released later; cancellation and errors remain distinct. A shell with no save
port reports an actionable error. Menu/controller and rendered acceptance still
follow under #134; this helper alone introduces no visible Export command.

## Link widget tokens

Select an owned, unlinked widget in the Library. **Link to Tokens** appears when
the loaded design contract declares tokens for that widget. The action uses the
existing core operation and the normal serialized save/undo flow; Undo restores
the prior source. A view-only project keeps the change for download. Existing
base or linked definitions have no linking action. Errors name the original
cause and recovery; failed saves retain Save again.

### Creating a browser project

`createProjectFolder({scope, plan})` in `host/fsaccess.ts` selects an empty folder
before awaiting the core starter plan. It refuses existing entries, validates
bounded relative paths, checks each destination and writes the config last.
Cancellation throws the picker AbortError. Filesystem failures retain the cause
and explain possible partial files; failed Recent storage returns a warning with
the usable created host. Browser handles do not provide an external-writer lock.
The app dialog and native creation adapter are delivered separately in #134.

### Project creation lifecycle

The project-creation.ts controller accepts host creation and state-opening ports.
It guards pending changes and duplicate requests, copies platform selections and
binds all completions, warnings and errors to state.projectSession. This read-only
counter advances at open initiation and close; reload retains it. A creation that
finishes after another open intent is discarded even if the newer host has not
loaded yet. Opening ports advance session synchronously and confirm they remain
shown before navigation or notices. If pending changes appear during creation,
the created folder is retained and the user is told how to open it after saving.

### New Project

Choose **New Project…** in the start sidebar or File menu, enter platforms
(default web), then choose an empty folder. The app writes the CLI's canonical
starter files and opens the gallery. Existing or hidden entries require another
empty folder. Save or download pending changes before creating a project.

Creation is available in the desktop app and browsers with editable folder
access. Other browsers can open a project created with the CLI. The editor panel
leaves project creation to those hosts. Cancelling leaves the current project;
an error names any partial destination files and explains how to retry.

## Desktop project commands

On a writable project in the desktop app, the Project menu provides:

- **Capture Screens…** runs the configured capture.command after native confirmation.
- **Base…** provides Status, Fetch and Vendor. Enter a full 40-digit commit hash and
  preview it before Apply Update. Previews can fetch the Git cache.
- **Set Up Agent Skills…** previews and installs managed skills for selected agents,
  or detects existing agents when none are selected.

Save or download pending edits before running commands. Cancel Operation requests
cleanup while keeping the dialog open; completed or partial writes refresh only the
project that started the operation. Diagnostics are escaped and retained within
fixed limits, with bounded summaries and scrollable output. Browser projects and
the editor panel do not advertise these native-only actions. Advanced capture
options and symbolic base references remain available through the CLI.
