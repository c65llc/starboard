# SVG export menu binding verification

- **Status:** Live
- **Date:** 2026-12-13
- **Related:** #134

The menu binding consumer suite failed first because the module did not exist.
The implementation then passed 20 focused menu/shell tests, including 12 binding
cases. It binds the current screen/form factor or whole widget and current theme
to one controller per menu source. Reactive reads include host, files, model,
fresh-read counter, route, chosen form factor and theme. Tests change every input
away and back while rendering and verify that no stale save starts. Recomputing
menus preserves ownership between overlapping requests. Independent sources can
be disposed independently; lazy initialization avoids reading circular app/shell
imports before the app is ready.

The command is added through Starboard's own adapter. Shared shell files remain
unchanged. View-only browser hosts can export without project-write permission.
Missing/removed documents and other views are unavailable. Shells without an SVG
save capability are unavailable until their corresponding port is implemented.
No new shortcut, toolbar or styling is introduced.

Not verified by these unit cases: actual rendered menu/keyboard/download behavior,
SVG bytes compared with the real core, view-only pending edits, inherited widget
exports, browser CSP/axe/console health, VS Code save dialogs, interactive native
dialogs or Corten. Rendered acceptance follows in a focused test layer before this
menu is treated as accepted. Full local build/gates, current-head Codex and all
latest original CI jobs remain required before merge. #134 remains open for its
six command groups.
