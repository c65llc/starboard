---
title: "desktop-notes"
description: "The desktop-notes example project: its app map, flows and screen wireframes, as Starboard generates them."
---

# desktop-notes

An invented note-taking app for macOS, Windows and the web: seven screens and four flows.

Everything on this page is Starboard's own output for [examples/desktop-notes](https://github.com/c65llc/starboard/tree/main/examples/desktop-notes): `starboard generate` drew the wireframes and wrote the screen catalog, and the diagrams are the project's Mermaid sources, drawn. The wireframes are grey boxes by design: they show each screen's regions and their order, not a visual design.

## App map

Every screen, grouped by area, with the links between them (from `generated/app-map.md`). The screen catalog below lists each screen's links in words.

[![The desktop-notes app map: every screen grouped by area, with the links between them](/examples/desktop-notes/app-map.svg)](/examples/desktop-notes/app-map.svg)

## Flows

<h3 id="flow-compare-and-delete-notes">Compare and delete notes</h3>

`compare-and-delete-notes` · status: shipped · starts at `library.main`

**Goal:** read two notes side by side, then throw away the one that is no
longer needed.

![Diagram of the flow “Compare and delete notes”; its steps are listed below it](/examples/desktop-notes/flows/compare-and-delete-notes.svg)

#### Steps

1. Open the first note in `@notes.window`: select it in `@library.main#notes`
   and choose Open in new window from `@library.main#more`.
2. Select the second note in `@library.main#notes` and read the two side by
   side.
3. Choose Delete from `@library.main#more`.
4. Tap `@notes.delete#delete`; the note moves to the trash.
   - `@notes.delete#cancel` closes the dialog and keeps the note.

[The flow's source](https://github.com/c65llc/starboard/blob/main/examples/desktop-notes/docs/flows/flows/compare-and-delete-notes.md)

<h3 id="flow-export-a-note">Export a note</h3>

`export-a-note` · status: shipped · starts at `library.main` · platforms: macos, windows

**Goal:** keep a copy of a note as a file another app can open.

![Diagram of the flow “Export a note”; its steps are listed below it](/examples/desktop-notes/flows/export-a-note.svg)

#### Steps

1. Select the note in `@library.main#notes`.
2. Choose Export from `@library.main#more`.
3. Choose a format in `@notes.export#format` and a place in
   `@notes.export#location`.
4. Tap `@notes.export#export`.

#### Platform adaptations

- **web:** `@notes.export` is proposed; the web app cannot export yet.

[The flow's source](https://github.com/c65llc/starboard/blob/main/examples/desktop-notes/docs/flows/flows/export-a-note.md)

<h3 id="flow-set-up-the-library">Set up the library</h3>

`set-up-the-library` · status: shipped · starts at `library.main`

**Goal:** make a notebook for a new subject and set the editor up the way
you like it.

![Diagram of the flow “Set up the library”; its steps are listed below it](/examples/desktop-notes/flows/set-up-the-library.svg)

#### Steps

1. Choose New notebook from `@library.main#app-menu`.
2. Name it in `@notebooks.new#name` and tap `@notebooks.new#create`; it is
   selected in `@library.main#notebooks`.
3. Choose Preferences from `@library.main#app-menu` to open
   `@settings.preferences`.
4. Pick a theme in `@settings.preferences#theme` and a font in
   `@settings.preferences#font`.

#### Platform adaptations

- **web:** there is no preferences window; steps 3 and 4 do not apply.

[The flow's source](https://github.com/c65llc/starboard/blob/main/examples/desktop-notes/docs/flows/flows/set-up-the-library.md)

<h3 id="flow-write-and-share-a-note">Write and share a note</h3>

`write-and-share-a-note` · status: shipped · starts at `library.main`

**Goal:** write a new note and let someone else read it.

![Diagram of the flow “Write and share a note”; its steps are listed below it](/examples/desktop-notes/flows/write-and-share-a-note.svg)

#### Steps

1. Pick a notebook in `@library.main#notebooks`, then tap
   `@library.main#new-note`.
2. Type a title in `@library.main#title` and the text in `@library.main#body`.
   - The note saves as you type; there is no save button.
3. Tap `@library.main#share`.
4. Type who to share with in `@sharing.share#people` and choose
   `@sharing.share#access`.
5. Tap `@sharing.share#send`; they appear in `@sharing.share#shared-with` the
   next time it opens.

[The flow's source](https://github.com/c65llc/starboard/blob/main/examples/desktop-notes/docs/flows/flows/write-and-share-a-note.md)

## Screens

The catalog `starboard generate` writes to `generated/screens.md`, with a wireframe for each form factor a screen is on.

### library

#### Library (`library.main`)

- Purpose: The main window, in three panes - notebooks, the notes in one, and the note being written.
- Presentation: window
- Status: shipped
- Platforms: macos, windows, web

![library.main on desktop](/examples/desktop-notes/wireframes/library.main.desktop.svg)
![library.main on web-wide](/examples/desktop-notes/wireframes/library.main.web-wide.svg)

Files:

- macos: [src/macos/Library/LibraryWindow.swift](https://github.com/c65llc/starboard/blob/main/examples/desktop-notes/src/macos/Library/LibraryWindow.swift)
- windows: [src/windows/Library/LibraryWindow.xaml](https://github.com/c65llc/starboard/blob/main/examples/desktop-notes/src/windows/Library/LibraryWindow.xaml)
- web: [src/web/pages/library.page.tsx](https://github.com/c65llc/starboard/blob/main/examples/desktop-notes/src/web/pages/library.page.tsx)

Screenshots: none.

Navigates to:

- `notebooks.new`
- `notes.delete`
- `notes.export`
- `notes.window`
- `settings.preferences`
- `sharing.share`

Reached from:

- `notebooks.new`
- `notes.delete`
- `notes.export`
- `sharing.share`

Used in flows:

- [Compare and delete notes](#flow-compare-and-delete-notes)
- [Export a note](#flow-export-a-note)
- [Set up the library](#flow-set-up-the-library)
- [Write and share a note](#flow-write-and-share-a-note)

#### New notebook (`notebooks.new`)

- Purpose: Name a new notebook to keep notes in.
- Presentation: dialog
- Status: shipped
- Platforms: macos, windows, web

![notebooks.new on desktop](/examples/desktop-notes/wireframes/notebooks.new.desktop.svg)
![notebooks.new on web-wide](/examples/desktop-notes/wireframes/notebooks.new.web-wide.svg)

Files:

- macos: [src/macos/Library/NewNotebookDialog.swift](https://github.com/c65llc/starboard/blob/main/examples/desktop-notes/src/macos/Library/NewNotebookDialog.swift)
- windows: [src/windows/Library/NewNotebookDialog.xaml](https://github.com/c65llc/starboard/blob/main/examples/desktop-notes/src/windows/Library/NewNotebookDialog.xaml)
- web: [src/web/components/NewNotebookDialog.tsx](https://github.com/c65llc/starboard/blob/main/examples/desktop-notes/src/web/components/NewNotebookDialog.tsx)

Screenshots: none.

Navigates to:

- `library.main`

Reached from:

- `library.main`

Used in flows:

- [Set up the library](#flow-set-up-the-library)

### notes

#### Delete note (`notes.delete`)

- Purpose: Confirm moving a note to the trash.
- Presentation: dialog
- Status: shipped
- Platforms: macos, windows, web

![notes.delete on desktop](/examples/desktop-notes/wireframes/notes.delete.desktop.svg)
![notes.delete on web-wide](/examples/desktop-notes/wireframes/notes.delete.web-wide.svg)

Files:

- macos: [src/macos/Notes/DeleteNoteDialog.swift](https://github.com/c65llc/starboard/blob/main/examples/desktop-notes/src/macos/Notes/DeleteNoteDialog.swift)
- windows: [src/windows/Notes/DeleteNoteDialog.xaml](https://github.com/c65llc/starboard/blob/main/examples/desktop-notes/src/windows/Notes/DeleteNoteDialog.xaml)
- web: [src/web/components/DeleteNoteDialog.tsx](https://github.com/c65llc/starboard/blob/main/examples/desktop-notes/src/web/components/DeleteNoteDialog.tsx)

Screenshots: none.

Navigates to:

- `library.main`

Reached from:

- `library.main`

Used in flows:

- [Compare and delete notes](#flow-compare-and-delete-notes)

#### Export note (`notes.export`)

- Purpose: Save a copy of a note as a file, in a format other apps read.
- Presentation: sheet
- Status: macos: shipped, windows: shipped, web: proposed
- Platforms: macos, windows, web

![notes.export on desktop](/examples/desktop-notes/wireframes/notes.export.desktop.svg)
![notes.export on web-wide](/examples/desktop-notes/wireframes/notes.export.web-wide.svg)

Files:

- macos: [src/macos/Notes/ExportSheet.swift](https://github.com/c65llc/starboard/blob/main/examples/desktop-notes/src/macos/Notes/ExportSheet.swift)
- windows: [src/windows/Notes/ExportSheet.xaml](https://github.com/c65llc/starboard/blob/main/examples/desktop-notes/src/windows/Notes/ExportSheet.xaml)
- web: `src/web/components/ExportSheet.tsx`

Screenshots: none.

Navigates to:

- `library.main`

Reached from:

- `library.main`

Used in flows:

- [Export a note](#flow-export-a-note)

#### Note window (`notes.window`)

- Purpose: One note in a window of its own, to read beside another or write full screen.
- Presentation: window
- Status: shipped
- Platforms: macos, windows, web

![notes.window on desktop](/examples/desktop-notes/wireframes/notes.window.desktop.svg)
![notes.window on web-wide](/examples/desktop-notes/wireframes/notes.window.web-wide.svg)

Files:

- macos: [src/macos/Notes/NoteWindow.swift](https://github.com/c65llc/starboard/blob/main/examples/desktop-notes/src/macos/Notes/NoteWindow.swift)
- windows: [src/windows/Notes/NoteWindow.xaml](https://github.com/c65llc/starboard/blob/main/examples/desktop-notes/src/windows/Notes/NoteWindow.xaml)
- web: [src/web/pages/note.page.tsx](https://github.com/c65llc/starboard/blob/main/examples/desktop-notes/src/web/pages/note.page.tsx)

Screenshots: none.

Navigates to:

- `sharing.share`

Reached from:

- `library.main`

Used in flows:

- [Compare and delete notes](#flow-compare-and-delete-notes)

### sharing

#### Share note (`sharing.share`)

- Purpose: Let other people read or edit a note.
- Presentation: sheet
- Status: shipped
- Platforms: macos, windows, web

![sharing.share on desktop](/examples/desktop-notes/wireframes/sharing.share.desktop.svg)
![sharing.share on web-wide](/examples/desktop-notes/wireframes/sharing.share.web-wide.svg)

Files:

- macos: [src/macos/Sharing/ShareSheet.swift](https://github.com/c65llc/starboard/blob/main/examples/desktop-notes/src/macos/Sharing/ShareSheet.swift)
- windows: [src/windows/Sharing/ShareSheet.xaml](https://github.com/c65llc/starboard/blob/main/examples/desktop-notes/src/windows/Sharing/ShareSheet.xaml)
- web: [src/web/components/ShareSheet.tsx](https://github.com/c65llc/starboard/blob/main/examples/desktop-notes/src/web/components/ShareSheet.tsx)

Screenshots: none.

Navigates to:

- `library.main`

Reached from:

- `library.main`
- `notes.window`

Used in flows:

- [Write and share a note](#flow-write-and-share-a-note)

### settings

#### Preferences (`settings.preferences`)

- Purpose: How the app looks, where notes are kept, and how they sync.
- Presentation: window
- Status: shipped
- Platforms: macos, windows

![settings.preferences on desktop](/examples/desktop-notes/wireframes/settings.preferences.desktop.svg)

Files:

- macos: [src/macos/Settings/PreferencesWindow.swift](https://github.com/c65llc/starboard/blob/main/examples/desktop-notes/src/macos/Settings/PreferencesWindow.swift)
- windows: [src/windows/Settings/PreferencesWindow.xaml](https://github.com/c65llc/starboard/blob/main/examples/desktop-notes/src/windows/Settings/PreferencesWindow.xaml)

Screenshots: none.

Navigates to: none.

Reached from:

- `library.main`

Used in flows:

- [Set up the library](#flow-set-up-the-library)
