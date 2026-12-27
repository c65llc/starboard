---
title: "Editing in VS Code"
description: "Install Starboard's VS Code extension from a release, lint as you type, hover and jump from screen references in any file, and create, format and fix screens and flows from the editor."
---

# Editing in VS Code

Starboard's VS Code extension puts the reference in the editor. It lints
your screens and flows as you type, answers `@screen` references in any
file, marks the code that implements a screen, and creates screens and
flows from the Command Palette. It runs the same core as the `starboard`
command, compiled to WebAssembly inside the extension, so what it reports
is what `starboard lint` reports, and what it writes is what the CLI
writes. Nothing leaves your machine: there is no account, no server and no
telemetry.

## Install

The extension is not on the Visual Studio Marketplace. Install it from the
GitHub release, which carries one `.vsix` per version, named
`starboard-vscode-<version>.vsix`, and its checksum,
`starboard-vscode.sha256`:

```bash
gh release download v0.4.0 --repo c65llc/starboard --pattern 'starboard-vscode*'
sha256sum -c starboard-vscode.sha256        # shasum -a 256 -c on macOS
code --install-extension starboard-vscode-0.4.0.vsix
```

Or, in VS Code, open the Command Palette and run **Extensions: Install
from VSIX…**, then pick the file. It needs VS Code 1.105 or newer. Update
by installing the next release's `.vsix` over it.

The extension starts in a workspace that holds a `starboard.yaml`.

## What it does

### Lint as you type

Every finding `starboard lint` reports shows in the Problems panel, on the
line it names. A finding's code is the rule's ID and links to the rule's
page. The extension follows the editor, not the disk: an unsaved change is
linted when you pause typing (300 ms by default), and closing a file
without saving puts the findings back to what is on disk.

### References

In any file (a flow, a source file or a comment, in any language), a
screen reference such as `@auth.sign-in` or `@auth.sign-in#form` does
three things:

- **Hover** shows a card for the screen: its title, ID, area,
  presentation, purpose and status, the flows that use it, the region if
  the reference names one, and a link to open the screen in a panel.
- **Go to Definition** opens the screen's entry in `screens.yaml`.
- **Completion** offers screen IDs after `@`, and region names after `#`.

This works in a Swift or Kotlin comment with no language extension
installed.

### The CodeLens

A source file that a screen lists in its `files` gets a lens on its first
line, `Starboard: <screen id>`. Click it to open that screen in a panel.

### Commands

In the Command Palette, in the **Starboard** category:

| Command | What it does |
| --- | --- |
| **New Screen** | Asks for the ID, title, area and presentation, then adds the screen to `screens.yaml` the way `starboard new screen` does. |
| **New Flow** | Asks for the ID and title, then writes `flows/<id>.md` the way `starboard new flow` does. |
| **Format Project** | Formats every file, as `starboard fmt` does. |
| **Fix Automatically** | Applies the fixes lint knows, as `starboard fix` does. |
| **Open Gallery** | Opens the [gallery](../browser/) of screens and flows in a panel. |
| **Open App Map** | Opens the app map in a panel. |
| **Open Screen…** | Picks a screen and opens it in a panel. |
| **Open Flow…** | Picks a flow and opens it in a panel. |

Each write edits the open buffers and then saves the files that had no
unsaved changes. A file you had already changed and not saved gets the
write in its buffer and stays unsaved, for you to save: your change is
kept, never overwritten, and nothing is written to disk behind it.

### The panels

The gallery, screen, flow and app map views are the web app's, in a VS Code panel.
They show wireframes, flows, the app map and the findings, and read the
project as the editor holds it, unsaved changes included. An edit made in a
panel is written as the commands write. If you have typed in a file since
the panel read it, the panel reads again instead of writing over your
change. If a write is refused (a file it would delete has unsaved changes,
say), the panel says why and reads the project again; make the change again
once the cause is fixed.

The panel needs no browser and no network. It runs only its own bundled
script, under a Content Security Policy that allows nothing else.

### Wireframe theme

If `starboard.yaml` links an Airframe design system, the panels show the same
"Wireframe theme" control as the web app, and the canvas, the gallery and the
screen previews follow it. The flow walkthrough draws in the chosen theme too. The panel
reads only the design system's contract file and `airframe.yaml`. See
[Theming wireframes with a design system](../design-systems/).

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
- **Undo and redo.** While the Starboard panel has focus, **Ctrl+Z**
  (**Cmd+Z** on macOS) undoes the last change made in the panel, back to
  100 changes. A change to a layout goes back to the screen and form
  factor it was made on, and puts the selection back where it was; **Ctrl+Shift+Z**
  (**Cmd+Shift+Z**, or **Ctrl+Y**) redoes it. The **Undo** and **Redo**
  buttons above the canvas do the same. In a text field (a label being
  edited, the inspector's fields) the field's own undo comes first.
  undo is for what you did to the layout. In a text editor, Cmd+Z is VS
  Code's own undo, not the canvas's; click the panel first to use the
  canvas's.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `starboard.lint.debounceMs` | `300` | How long, in milliseconds, to wait after the last keystroke before linting the project again. |

## Several projects in one workspace

Every folder in the workspace that holds a `starboard.yaml` is a project,
with its own copy of the core. A file belongs to the nearest project above
it, so a workspace can hold several projects, in several roots or one
inside another. A file under no project gets no findings, no hovers and no
lenses. Commands that need a project ask which one when the active file
does not say.

## Building it yourself

The extension lives in [`web/vscode/`](https://github.com/c65llc/starboard/tree/main/web/vscode), in the `web/`
pnpm workspace, and needs Node 24 and Go:

```bash
make vscode-test                        # the integration tests, in VS Code 1.105.0
make vscode-package                     # web/vscode/starboard-vscode-0.0.0-dev.vsix and its checksum
make vscode-package VERSION=0.4.0
```

Each release's `.vsix` is built by the release workflow and attached to
the release before it is published. [`docs/releasing.md`](https://github.com/c65llc/starboard/blob/main/docs/releasing.md)
has the procedure.
