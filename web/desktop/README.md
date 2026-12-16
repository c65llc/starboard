# @c65llc/starboard-desktop

Starboard's desktop app: a [Tauri v2](https://v2.tauri.app) window around
the web app (`web/app`), for macOS, Windows and Linux. It gives every
platform, Safari's and Firefox's users included, editing in place through
native file access confined to the project folder the user opened.

### Project command execution boundary

The src-tauri/src/project_commands.rs module defines the fixed Capture, Base and
Skills action vocabulary and bundled-CLI runner. Arguments are validated data;
commands never select an executable through the page or PATH. Diagnostic
retention is bounded, stdin is closed, and cancellation/deadline handling uses OS
process-tree termination. Raw output is returned for escaped display, never logged.

This execution layer alone exposes no IPC or menu action. Registered-root and
configuration checks, native confirmation, serialized jobs and session-safe app
controls are separate acceptance layers in #134. Advanced capture options and
symbolic base-update refs remain available through the CLI.


## How it fits together

- **The page is the web app's own, built for the desktop.**
  `web/app/vite.config.desktop.ts` builds `src/desktop.tsx` into
  `web/app/dist-desktop`, which `tauri.conf.json` names as `frontendDist`
  and Tauri embeds in the app. The page is served from `/` with no CSP meta
  tag: the policy is `tauri.conf.json`'s, which Tauri sends with the page,
  and the window freezes `Object.prototype` (`freezePrototype`). No service
  worker is registered and the update prompt never shows: the app is
  already local.
- **The `tauri` host** (`web/app/src/host/tauri.ts`) reads and writes
  through the Rust commands, and checks every answer. It reads a project
  as the browser's read-write host does, listing only what core's `scope`
  reaches, and checks each write with `checkChanges` before sending it.
  Core runs in the page's worker, as in the browser. On the Open screen,
  **Open folder…** is the native dialog and **Recent** is the list Rust
  keeps; a folder named on the command line opens at once.
- **Rust** (`src-tauri/src/`) does file I/O, updates (`update.rs`) and
  installs the command line tools (`cli.rs`), and sends the agent panel's
  provider requests (`agent.rs`) and runs its local agent (`acp.rs`).
  It runs the bundled CLI for fixed project actions through the registered-root,
  configuration and confirmation boundary in `project_jobs.rs`. Other processes
  are the update's installer, the command line tools' `osascript` (macOS) or
  Windows PowerShell, and the user's own coding agent.
  - `agent.rs`: the agent panel's provider keys, in the OS keychain
    (`keyring`), and its requests: the page sends each without a key, and
    Rust adds the key saved for that origin and sends it with `reqwest`.
    Only the provider's own API path and three page headers are allowed,
    over https or to this machine, so the page can't send a key elsewhere.
  - `acp.rs`: the agent panel's local agent: a preset (Claude Code, Codex,
    Gemini CLI) or the command the user typed, kept in the app's config
    folder and never read from a project, run through the login shell in
    the project's folder. Rust is its Agent Client Protocol client (JSON
    lines on stdio), offers it no file system or terminal, hands it the
    bundled `starboard` CLI as its MCP server, and passes its progress and
    permission requests to the page (agent-update, agent-permission,
    agent-exit).
  - `confine.rs`: the one guard every path goes through. A path is
    project-relative, written with `/`; `..`, absolute paths, backslashes,
    drive and verbatim prefixes, symbolic links and junctions that lead out
    of the root, and anything in a `.git` folder (in any case) are refused.
  - `fsops.rs`: list, read, stat and atomic writes (a hidden temporary
    file beside the target, synced, then renamed). It writes and deletes
    only `.md`, `.yaml` and `.svg` files, the kinds core makes, judged by
    the name as written and by where it resolves. A text is written only
    to `starboard.yaml` (by that name) or under the content root, in no
    hidden folder, as written and as resolved. A write that resolves to
    `starboard.yaml` under any other name is refused, and a
    `starboard.yaml` written must keep the content setting exactly as Rust
    reads it now (a reformat is fine), so the page cannot move the content
    root. Deletions are only of names under `<content>/generated/`, as
    written and as resolved (a link there is removed, never followed). A
    write that fails part way stops there, says which file, and leaves no
    temporary file behind.
  - `roots.rs`: the roots the user opened, by `root_id`, and
    `read_content`, which reads the content root from `starboard.yaml` on
    disk for every write; the page never names it. A project whose
    `starboard.yaml` is a link (or, on Windows, a junction), or not a
    regular file, is refused at open and at every write, with a notice to
    replace the link with the file. The `content:` line is read by a line
    scan, not a YAML parser, that refuses what it cannot follow cheaply
    (unplain top-level keys, quoted top-level values, anchors, aliases,
    tags, block scalars, and quotes or flow collections it sees running
    onto an unindented line), refusing every write in that project with a
    notice to use the CLI. It does not follow every form YAML allows, so a
    hand-crafted `starboard.yaml` can be read differently by core; only the
    project's author can write one, who could set the content root
    directly, and whatever Rust reads, it writes only `.md`, `.yaml` and
    `.svg` files. `internal/config`'s golden test writes
    `testdata/scan-content.json` and proves that each form the scan
    accepts there, `examples/travel-app`'s own included, is read by core as
    the same value.
  - `recents.rs`: the ten most recent projects, by canonical path, in
    `<config dir>/starboard/recents.json`. A recent project that has moved
    or been deleted is said to be gone and is taken off the list; nothing
    else is opened in its place.
  - `watch.rs`: follows the open project on disk (`notify`; `.git`,
    `node_modules`, `target`, `dist`, `build`, `out`, `.venv` and
    `coverage` are never watched, in any mode) and, once changes have been
    quiet for 200 ms, sends `files-changed` with no payload. The watch
    starts on a thread of its own, so opening a large tree never waits for
    it. The page answers by listing again the folders core's scope walks,
    and asking again whether each file scope names outside them is there:
    a file made or deleted there (other than by the app) reads the project
    again (`reload`); otherwise it runs the web app's own check
    (`checkDisk`), whose stamps decide whether anything it read changed.
    The app's own writes reload nothing, and an edit being saved is saved
    first. The watch moves to another project only when the page has
    read it (the `follow` command, D17): an open that fails part way keeps
    the project shown, and its watch. Window focus gives
    the same answer, so it catches a change in a folder that is not
    watched, a file made or deleted there included.
  - `navigation.rs`: the window never leaves the app (D16). Navigation
    to anything but the app's own origin (`tauri://localhost` on macOS and
    Linux, `http(s)://tauri.localhost` on Windows) is refused, so a link
    to a web page cannot replace the open project; About shows the
    docs' and source's addresses as text instead.
  - `menu.rs`: the menu bar, laid out by `tarmac_desktop::menu` the same
    way in all three uijig apps. macOS: **Starboard** (About, Check for
    Updates…, Settings… ⌘,, Install Command Line Tools…, Services, Hide,
    Quit), **File** (Open Folder… ⌘O, Open Recent, New Screen… ⌘N, Close
    Window ⌘W, Close Project ⇧⌘W), **Edit** (the app's own Undo and Redo,
    then Cut, Copy, Paste, Select All), **View** (Gallery, Screens, Flows,
    App map as ⌘1–⌘4, the sidebar ⌃⌘S, inspector ⌥⌘I, agent ⌥⌘A, Show
    Problems ⇧⌘M, Enter Full Screen), **Project** (Fix Problems, Format
    Files, Generate Pages: `starboard lint --fix`, `fmt` and `generate`),
    **Window** and **Help** (Starboard Help, Release Notes, Report an
    Issue, Source Code, opened in the browser). Windows and
    Linux have no app menu: Settings… and Quit end File, and Check for
    Updates…, Install Command Line Tools… and About end Help. Open
    Folder… and Open Recent send the page `menu-open`, Close Project
    `menu-close`, Undo and Redo `menu-undo` and `menu-redo`. The page owns
    the rest (web/app `src/menu-commands.ts`): it sends its commands
    through `menu_commands` and runs the one chosen when the menu sends
    `menu-command`, so the toolbar's project menu and the menu bar list
    the same commands. About is the native About panel, with the version,
    copyright, license and website: the window itself shows no version.
  - `main.rs`: on macOS the window has the overlay title bar (the traffic
    lights over the page's toolbar, which is the drag region; the page
    sets `data-chrome="mac-overlay"` to leave room for them).
  - `update.rs`: updates (`tauri-plugin-updater`), through the updater the
    three uijig desktop apps share, `tarmac_desktop::update` from
    [tarmac](https://github.com/c65llc/tarmac) (pinned in `Cargo.toml`);
    this file gives it only the app's name, menu wording, releases page and
    opt-out variable. At launch and from
    **Check for Updates…**, it reads the newest release's
    `latest.json` on GitHub and, if it names a newer version, asks in a
    native dialog before downloading anything. The download is kept only
    if its signature checks against the public key in `tauri.conf.json`
    and names that version (`requireSignedVersion`). A second dialog then
    asks to restart, saying to save unsaved work first, as quitting would;
    only then is it installed and the app restarted. The check times out
    after 30 s and the download after 15 min.
    On Windows the install is the release's own NSIS setup. The page has no part in it: no command,
    event or permission. Development builds (`0.0.0…`) and Linux builds
    other than the AppImage do not check, and `STARBOARD_NO_UPDATE_CHECK=1`
    turns the launch check off. The signing side is in
    `docs/releasing.md` (Desktop updates).
  - `cli.rs`: **Install Command Line Tools…** (the Starboard menu on
    macOS, Help elsewhere). The app carries the
    `starboard` CLI beside its own executable (`bundle.externalBin`,
    built by `make desktop-cli` into `src-tauri/binaries/`, named for the
    Rust target triple as Tauri expects). On macOS the menu links
    `/usr/local/bin/starboard` to it, asking for an administrator's
    password through `osascript` only when the user cannot write there;
    an app run from the disk image or translocated is asked to move to
    Applications first. On Windows it copies it to
    `%LOCALAPPDATA%\uijig\bin` and adds that folder to the user's PATH
    with PowerShell (the folder passed in an environment variable); on
    Linux it copies it to `~/.local/bin`. A copy is noted in
    `<config dir>/starboard/cli-installed` and replaced at each launch when
    the app carries a different one. Anything at the target the app did not
    install is replaced only when the user confirms. The page has no part
    in it.
  - `main.rs`: the commands. A page names a root only by the id that
    `open_dialog` (the native folder dialog), `open_recent` (a path already
    in the recents) or `open_arg` (the folder named on the command line)
    gave it. The window may call the commands and listen for events
    (`core:event:allow-listen`: `files-changed` and `menu-open`), nothing
    else.

## Commands

From the repository root:

- `make desktop-cli`: builds the `starboard` CLI the app carries into
  `src-tauri/binaries/` (`make desktop-app` runs it; `tauri-build` needs
  it before any cargo command). `DESKTOP_CLI_VERSION` and
  `DESKTOP_CLI_TARGET` (default: `dev`, this machine) are what the release
  sets.
- `make desktop-test`: builds the desktop bundle, then runs `cargo test`
  here and the tauri host's Vitest in `web/app`.
- `make desktop-build`: the app and its bundles for this OS (`tauri
  build`; `.app` and `.dmg`, NSIS's `-setup.exe` or the AppImage), not
  signed with a developer certificate. Its version is `0.0.0-dev`, which
  never checks for updates.

Every crate is pinned exactly (`=x.y.z`) and locked in the committed
`Cargo.lock`, each version published at least three days before it was
added; the only Tauri plugins are `tauri-plugin-dialog` and
`tauri-plugin-updater`. The icons are made
from `web/app/public/icons/icon-512.png` with `pnpm tauri icon`, keeping
those `tauri.conf.json` names and `icon.png`.

### New Project folder boundary

The initialize_project command accepts a bounded pure-core starter plan and lets
only the native folder picker choose its destination. It requires an empty folder
including hidden entries, refuses Git metadata and non-scaffold paths, confines
each write, and exclusively creates each file. Config is published last; failures
preserve their original cause and explain how to inspect partial files. Successful
creation opens the folder through the normal registered-root and Recent boundary.
The app dialog and session lifecycle remain a separate delivery layer in #134.

### Native project command authorization

The project_command and cancel_project_command IPC pair accepts registered root
IDs, fresh UUID request IDs, a fixed action and the app's exact current config.
Native code checks the config before confirmation and before execution. Capture
requires a native project-code confirmation; mutating base and skills actions
also require confirmation. Status and dry-run previews do not change project files.

One slot covers authorization, confirmation and execution. Cancellation addresses
only its root/request pair and is remembered even if it arrives before execution.
A blocking task retains its ticket through child cleanup. Close and quit cancel
and wait; a cleanup timeout prevents shutdown and explains how to retry. No generic
shell or program-selection capability is granted. Frontend controls are a separate
#134 layer.
