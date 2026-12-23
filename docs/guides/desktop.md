---
title: The desktop app
description: Download Starboard's desktop app from a release for macOS, Windows or Linux, open it the first time, install the starboard command from it, open a project folder, and edit it in place with changes from other editors picked up as they land.
art:
  image: /editor/screen-editor.webp
  tools: [starboard]
  alt: "The Starboard desktop app editing a screen."
---

Starboard's desktop app is the web app in a window of its own, with the
disk behind it. It shows the same pages as the
[browser app](../browser/): wireframes, flows, the app map and the lint
findings, from the same core as the `starboard` command. The difference
is the file access: on every OS the app reads and writes your project
folder directly, with no browser permission prompt to answer again after a
reload. Nothing leaves your machine: there is no account, no server and no
telemetry. The one request it makes on its own is the check for a newer
signed release on GitHub (see [Updates](#updates)). Beyond that, only if you set up the [Agent panel](../agent-panel/) does the app send anything: the project's files go to the AI provider or coding agent you chose, as the agent reads them.

## Download

Each [release](https://github.com/c65llc/starboard/releases) carries one
bundle per OS, named for its version, and `starboard-desktop.sha256`, the
checksums of every desktop file. The
[home page's Download section](https://starboard.uijig.com/#download)
links the current release's bundle for each OS, puts yours first and walks
through installing it:

| OS | File |
|----|------|
| macOS (Apple silicon and Intel) | `Starboard_<version>_universal.dmg` |
| Windows (64-bit) | `Starboard_<version>_x64-setup.exe` |
| Linux (64-bit) | `Starboard_<version>_amd64.AppImage` |

```bash
gh release download v0.4.0 --repo c65llc/starboard --pattern 'Starboard_*' --pattern 'starboard-desktop.sha256'
sha256sum --ignore-missing -c starboard-desktop.sha256   # shasum -a 256 on macOS
```

The release's other desktop files, `Starboard_<version>_universal.app.tar.gz`,
the `.sig` files and `latest.json`, are for the app's own updates (below);
there is nothing to do with them by hand.

## Updates

Once installed, the app keeps itself up to date. At launch, and from
**Check for Updates…** (in the **Starboard** menu on macOS, the **Help**
menu elsewhere), it looks at the newest release on GitHub.
When there is a newer one, it asks whether to download it; once the
download is verified, it asks again before it closes to install it, so
save any unsaved work first. On Windows the release's own installer runs;
on macOS and Linux the app is replaced in place. Then it opens again.

On macOS the app can only replace itself once it is in a folder it can
change. An app opened from where it was downloaded, instead of after being
dragged to Applications, runs as a temporary, read-only copy (macOS's App
Translocation), and one opened inside its disk image is read-only too. In
either case, when an update is out, Starboard says so and offers to move
itself to Applications (or `~/Applications` if you cannot write to
`/Applications`) and open again from there, where it offers the update.

An update is installed only if it is signed with Starboard's release key:
the app checks the signature, and that it was made for the version
offered, before it installs anything. Only the AppImage updates itself on
Linux. Set `STARBOARD_NO_UPDATE_CHECK=1` to skip the check at launch;
**Check for Updates…** still works.

A copy installed before the app could update itself needs one last
download by hand.

## Command line tools

The app carries the `starboard` command, so installing the app is all it
takes to get the command line too. Until it is installed, the start
screen offers it: choose **Install Command Line Tools…** there, or
**Install Command Line Tools…** in the **Starboard** menu (macOS) or the
**Help** menu (Windows and Linux) at any time. Confirm, then open
a new terminal window and run:

```bash
starboard version
```

| OS | What it does |
|----|--------------|
| macOS | Links `/usr/local/bin/starboard` to the command inside `Starboard.app`. macOS asks for your password if you cannot write to `/usr/local/bin`. Because it is a link, each update of the app updates the command too. |
| Windows | Copies `starboard.exe` to `%LOCALAPPDATA%\uijig\bin` and adds that folder to your own PATH (no administrator needed). |
| Linux | Copies `starboard` to `~/.local/bin`. If that folder is not on your PATH yet, the app says how to add it. |

On Windows and Linux the app checks its copy each time it opens and
replaces it when an update has brought a newer one. If a `starboard`
that the app did not install is already there, the app asks before it
replaces it.

On macOS, move the app to Applications and open it from there first: a
link to an app still on the disk image, or not yet moved, would stop
working, so the app asks you to move it. If the app is already in
Applications and still says so, quit it, drag it out of Applications to
the Desktop and back in with Finder, and open it again.

Prefer the terminal? On macOS the same link is one command:

```bash
sudo ln -sf /Applications/Starboard.app/Contents/MacOS/starboard /usr/local/bin/starboard
```

The command is also published on its own, for machines without the app:
each release carries `starboard_<version>_<os>_<arch>` archives, and
`go install github.com/c65llc/starboard/cmd/starboard@latest` builds it.

## Open it the first time

The macOS app is signed with a Developer ID and notarised by Apple; the
Windows and Linux bundles are not code signed yet, so those ask before
they run one the first time.

- **macOS:** open the `.dmg` and drag Starboard to Applications, then open
  it. macOS checks it once and asks whether to open an app downloaded from
  the internet; choose **Open**. Later launches open straight away.
- **Windows:** run the installer. SmartScreen says it protected your PC;
  choose **More info**, then **Run anyway**.
- **Linux:** make the AppImage executable, then run it:

  ```bash
  chmod +x Starboard_0.4.0_amd64.AppImage
  ./Starboard_0.4.0_amd64.AppImage
  ```

  On Ubuntu 24.04 and newer, an AppImage needs `libfuse2`: install it
  (`sudo apt install libfuse2t64`), or run the file with
  `--appimage-extract-and-run`.

## Open a project

Choose **Open Folder…** and pick the folder holding `starboard.yaml`.
The folder is listed under **Recent**, newest first, so the next launch
is one click. If a recent project has moved or been deleted, choosing it
says so and removes it from the list; it never opens a different folder.

## Git access

Settings… (Cmd+, on macOS; File → Settings… on Windows and Linux) has an
**Allow Git access** switch, on by default. It is for the whole app, every
project, and is kept in the app's settings file in your config folder.

Turned off, Starboard runs no `git` and reads nothing in a project's `.git`
folder: it shows no branch, and actions that need git (such as fetching or
pulling) are refused before they start, with a message naming the setting.
Every program the app starts, its command line tool and a local agent, gets
`UIJIG_DENY_GIT=1`, and the `starboard` command then runs no git either. (A
local agent's own use of git is up to the agent.)

`UIJIG_DENY_GIT=1` works without the app too: set it in your shell and
`starboard`, like the other uijig command line tools, runs no git. If the app
itself is started with it set, the switch stays off and says why.

## Menus

The menu bar is laid out the same way in Starboard, Airframe and Gantry,
as each platform expects:

- **Starboard** (macOS only): About Starboard (the version), Check for
  Updates…, Settings… (Cmd+,; [Git access](#git-access), and on to the agent's settings), Install Command Line
  Tools…, Hide and Quit.
- **File**: Open Folder… (Cmd/Ctrl+O), Open Recent (the same recent
  projects as the start screen), New Screen… (Cmd/Ctrl+N), Close Window
  and Close Project (Shift+Cmd/Ctrl+W), which goes back to the start
  screen, as **Close Project** in the toolbar's project menu does. On
  Windows and Linux, Settings… and Quit are here too.
- **Edit**: Undo and Redo on every platform: in a text field they undo
  your typing, and anywhere else your last change, which the menu names
  ([Undo, and History](#undo-and-history)). Cut,
  Copy, Paste and Select All are the standard ones.
- **View**: Gallery, Screens, Flows and App map (Cmd/Ctrl+1 to 4), then
  the sidebar (Ctrl+Cmd+S on macOS, Ctrl+B elsewhere), the inspector
  (Alt+Cmd/Ctrl+I), the agent (Alt+Cmd/Ctrl+A) and the problems
  (Shift+Cmd/Ctrl+M) and Show History; macOS adds Enter Full Screen.
- **Project**: what the command line does to a project. **Fix Problems**
  is `starboard lint --fix`, **Format Files** is `starboard fmt` and
  **Generate Pages** is `starboard generate`. The toolbar's project menu
  has them too, in the browser as well.
- **Window**: Minimize and Zoom (macOS and Windows).
- **Help**: Starboard Help, Release Notes, Report an Issue and Source
  Code, which open in your browser. On Windows and Linux it
  also has Check for Updates…, Install Command Line Tools… and About
  Starboard (the version).

**Open Example Project** opens `examples/travel-app`, bundled with
the app, without touching your disk.

Opening a folder lands on the gallery: a card for each screen and flow,
as in the [browser app](../browser/).

The app only reads and writes inside the folder you opened. It never
asks for, or sends, a path outside it.

## Edit

Editing works in place on every OS. Screens change through forms and
flows through their Markdown, each redrawn as you go, and every edit
goes through the core and the formatter before it is written, so what
lands on disk is what `starboard fmt` would write. There is no **Not
saved to disk** list and no **Download changes**: a save is a write to
your files. If a write fails (the disk is full, or one file is read-only),
the app says so and **Save again** retries every change not yet saved.

The app writes only what core makes: `starboard.yaml`, and `.md`, `.yaml`
and `.svg` files in the content root. Anything else in the project is
read, never written.

## Undo, and History

**Edit → Undo** (Cmd/Ctrl+Z) takes back the last thing you did, and the menu
names it: **Undo New Screen**. It covers every change the app writes: edits,
new and renamed records, the Project menu's commands and an agent's
proposals you applied. In a text field it is the field's own undo first.
**Redo** makes the change again. The last 100 are kept while the project is
open.

Undo never writes over someone else's change. When a file changed since (an
editor, an agent, `git checkout`), the app says which file and writes
nothing; your other steps still work. Undoing the change that made a file
deletes the file, only while it holds exactly what the app wrote.

**View → Show History** lists every change to the project's own files, newest
first: yours, a local agent's, another program's, and what changed while the
app was closed. Narrow it to the record you are looking at with **Show
changes to**. A change opens to its differences, and **Restore** puts one
file, or all of them, back to before or after it. The app shows what
would change and any new errors first, and Undo takes a restore back. The wireframes drawn from a screen are made again, not kept.

History is for this computer and your account alone: it is in the app's data
folder, not in the project, for 30 days and up to 200 MB. **Clear History…**
in Settings… deletes it. It is best effort: when it cannot be written, your
edits still save.

### Git

Starboard expects a project to be in git. One that isn't shows **Not in git**
in History, with the commands that set it up. With [Git access](#git-access)
on, History marks each file git does not have as it is now, and **Show
Versions in Git** lists the commits of a record's file, to look at or to
restore. The app reads git and never writes it: commit its changes as you
would your own.

## Editing on the canvas

On a screen's layout tab the wireframe is a canvas: you edit it where you
see it. The region tree and the inspector beside it stay in step with
whatever you do there, and every change is one edit, through the core and
the formatter, as every edit is.

- **Select.** Click a region, or Tab to the canvas and use the arrow keys
  (they go in tree order; Home and End go to the first and last). The
  region is selected in the tree and the inspector. Escape, or a click on
  the empty canvas, clears the selection.
- **Edit a label.** Double-click a region, or select it and press Enter.
  Type the new label and press Enter to keep it; Escape drops it.
- **Move a region.** Drag it: the line shows where it would land, and
  where the core would refuse it, turns red and dotted, with the core's
  reason written beside it (a region cannot go inside itself). Release to drop, or press Escape to put it
  down. From the keyboard, select the region and press M, or choose
  **Move**; the arrow keys step through the places it can go, Enter drops
  it there and Escape cancels. Each place is announced.
- **Add a region.** The row of kinds above the canvas is a toolbar: Tab to
  it, Left and Right move along it (Home and End jump), and Enter or Space
  adds a region of that kind right after the selected region, or at the
  end of the layout if nothing is selected, and selects it. Or press a
  kind and drag it onto the canvas: it lands where the line shows, by the
  same rules as a move.
- **Undo and redo.** **Ctrl+Z** (**Cmd+Z** on macOS) undoes the last
  change, going back to the screen and form factor it was made on, and
  puts the selection back where it was; **Ctrl+Shift+Z**
  (**Cmd+Shift+Z**, or **Ctrl+Y**) redoes it. The **Undo** and **Redo**
  buttons above the canvas do the same. In a text field (a label being
  edited, the inspector's fields) undo stays the field's own: the canvas's
  undo is for what you did to the layout. **Edit → Undo** and **Edit →
  Redo** do the same as the shortcuts.

## Wireframe theme

If `starboard.yaml` links an Airframe design system, the app shows the
"Wireframe theme" control and draws the gallery, the canvas, the screen pages, the reference
previews and the flow walkthrough storyboard in the design system's tokens. It watches the design system's contract file, even inside a folder
it otherwise skips, so rebuilding Airframe updates the wireframes. See
[Theming wireframes with a design system](../design-systems/).

## Reloads

Edit `screens.yaml`, or any file in the project, in another editor, and
within about a second the app shows the change. A file made or deleted
shows too: a new flow an agent writes appears, and a deleted one goes,
because the app lists the project's folders again and reads it afresh
when they differ. It reloads through the same path the browser app uses,
so an edit in progress in the app is saved first and the app's own saves
never cause a reload.

The app does not watch `.git`, `node_modules`, `target`, `dist`,
`build`, `out`, `.venv` or `coverage` folders, which can be large and are
never the project's own files. A change under one of them to a file the
app reads, or a file made or deleted there in a folder it lists, shows
the next time the app's window comes to the front: the app checks the
files it read and lists its folders again then, as it does when the
watcher says something changed.
