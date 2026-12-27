---
title: "Release history"
description: "Every Starboard release, newest first, with its notes and a link to its downloads on GitHub."
---

# Release history

Every published release of Starboard, newest first. Downloads, checksums and installers are on each release's GitHub page. Feed: /releases/rss.xml.

## v0.17.1

December 27, 2026: https://github.com/c65llc/starboard/releases/tag/v0.17.1

## Changes

## 🐛 Bug Fixes

- fix(app): surface invalid destinations and make tutorial views reachable on mobile (#321) @dalbrecht

**Full Changelog**: https://github.com/c65llc/starboard/compare/v0.17.0...v0.17.1

## v0.17.0

December 24, 2026: https://github.com/c65llc/starboard/releases/tag/v0.17.0

## Changes

## 🚀 Features

- feat(website): match the icon border to the app (#319) @dalbrecht
- feat(app): redesign the flow editor (#317) @dalbrecht
- feat(website): give the hero icon a border (#316) @dalbrecht
- feat(app): undo everything, and keep a History (#315) @dalbrecht
- feat: fix third review findings, delete flows (#313) @dalbrecht
- feat(sketch): write portable screen archives (#314) @dalbrecht

## 🐛 Bug Fixes

- fix(app): keep flow edits made during a save (#320) @dalbrecht

## 📝 Documentation

- docs(website): pin tours to merged examples (#318) @dalbrecht

**Full Changelog**: https://github.com/c65llc/starboard/compare/v0.16.0...v0.17.0

## v0.16.0

December 22, 2026: https://github.com/c65llc/starboard/releases/tag/v0.16.0

## Changes

## 🚀 Features

- feat(storybook): link story references (#302) @dalbrecht
- feat(penpot): snapshot native drawing inventory (#304) @dalbrecht
- feat(figma): plan selection outline regions (#301) @dalbrecht
- feat(brand): adopt the new app icon and mark (#306) @dalbrecht
- feat(app): open a crowded map on its start (#311) @dalbrecht
- feat(app): rename and remove screens, tidy flows (#310) @dalbrecht
- feat(app): readable map, clear link errors (#309) @dalbrecht
- feat(app): link a screen's rulings to Gantry (#308) @dalbrecht
- feat(app): edit in fields, zoom and list problems (#307) @dalbrecht
- feat(penpot): decode board outline input (#300) @dalbrecht
- feat(comps): preserve Penpot comp sources (#299) @dalbrecht
- feat(penpot): coordinate reviewed redraws (#298) @dalbrecht
- feat(app): address the desktop UI review (#291) @dalbrecht
- feat(model): retain Storybook link references (#297) @dalbrecht
- feat(figma): validate selection outline input (#293) @dalbrecht
- feat(penpot): plan safe in-place redraws (#296) @dalbrecht
- feat(penpot): validate board source identities (#294) @dalbrecht
- feat(editor): author complete layout properties (#292) @dalbrecht
- feat(core): expose authored instance properties (#290) @dalbrecht

## 🐛 Bug Fixes

- fix(shell): dismiss open menu on Escape (#295) @dalbrecht
- fix(e2e): use native Firefox ARIA reflection (#289) @dalbrecht
- fix(extends): retain timeout diagnostics (#287) @dalbrecht

## 📝 Documentation

- docs(tutorials): match the reviewed app (#312) @dalbrecht

## 🔧 Maintenance & Refactor

- test(map): isolate pointer release gestures (#305) @dalbrecht

**Full Changelog**: https://github.com/c65llc/starboard/compare/v0.15.0...v0.16.0

## v0.15.0

December 19, 2026: https://github.com/c65llc/starboard/releases/tag/v0.15.0

## Changes

## 🚀 Features

- feat(app): time Play's after: triggers that name a duration token (#282) @dalbrecht
- feat(app): add Play, the screens as a prototype (#278) @dalbrecht
- feat(core): resolve transition tokens for Play (#277) @dalbrecht
- feat(app): choose the state a screen is drawn in (#276) @dalbrecht
- feat(render): draw a screen in any of its states (#275) @dalbrecht
- feat(flows): name a screen state in a flow reference (#274) @dalbrecht
- feat(model): add transition token refs (#273) @dalbrecht
- feat(lint): add interaction quality rules (#271) @dalbrecht
- feat(model): add on triggers and actions to regions (#270) @dalbrecht
- feat(model): check screen states and add in on regions (#269) @dalbrecht
- feat(desktop): add a Settings switch to deny git access (#266) @dalbrecht

## 🐛 Bug Fixes

- fix(ui): keep pending downloads reachable (#286) @dalbrecht
- fix(ui): preserve new screen pointer focus (#285) @dalbrecht
- fix(map): count links that only a layout override has (#268) @dalbrecht

## 📝 Documentation

- docs(tutorials): say Play times token-named delays (#283) @dalbrecht
- docs(tutorials): add states and Play tutorials (#281) @dalbrecht
- docs(guides): model states, interactions and motion (#280) @dalbrecht
- docs(agents): add agent guides and home page section (#272) @dalbrecht
- docs(site): feature tutorials and page art (#265) @dalbrecht

**Full Changelog**: https://github.com/c65llc/starboard/compare/v0.14.0...v0.15.0

## v0.14.0

December 16, 2026: https://github.com/c65llc/starboard/releases/tag/v0.14.0

## Changes

## 🚀 Features

- feat(app): serialize native project commands (#260) @dalbrecht
- feat(app): expose desktop CLI command dialogs (#261) @dalbrecht
- feat(site): show the native Starboard editor (#262) @dalbrecht
- feat(desktop): link same-project records (#258) @dalbrecht
- feat(app): expose native project command port (#259) @dalbrecht
- feat(desktop): run fixed project commands (#254) @dalbrecht
- feat(desktop): authorize project command jobs (#255) @dalbrecht
- feat(editor): redesign Starboard workspaces (#253) @dalbrecht
- feat(desktop): give Starboard its own workspace (#250) @dalbrecht
- feat(core): expose pure project initialization (#244) @dalbrecht
- feat(app): create projects in empty folders (#245) @dalbrecht
- feat(desktop): initialize selected empty folders (#247) @dalbrecht
- feat(app): guard project creation ownership (#248) @dalbrecht
- feat(app): add New Project workflow (#249) @dalbrecht
- feat(comps): validate comp patch artifacts (#235) @dalbrecht
- feat(comps): add optional Figma workflow pull (#236) @dalbrecht
- feat(app): link library widgets to tokens (#239) @dalbrecht
- feat(comps): route public Figma pull command (#233) @dalbrecht

## 🐛 Bug Fixes

- fix(shell): dismiss narrow inspector panes (#263) @dalbrecht
- fix(flows): restore desktop diagram previews (#251) @dalbrecht

## 🔧 Maintenance & Refactor

- chore(site): refresh Starboard social preview (#264) @dalbrecht
- chore(design): pin the desktop palette (#257) @dalbrecht
- test(comps): verify real Gantry fidelity (#234) @dalbrecht

**Full Changelog**: https://github.com/c65llc/starboard/compare/v0.13.1...v0.14.0

## v0.13.1

December 14, 2026: https://github.com/c65llc/starboard/releases/tag/v0.13.1

## v0.13.0

December 13, 2026: https://github.com/c65llc/starboard/releases/tag/v0.13.0

## Changes

## 🚀 Features

- feat(core): accept source-valued scalar edits (#169) @dalbrecht
- feat(core): preserve parameter scalar sources (#168) @dalbrecht
- feat(editor): author shared widget definitions (#144) @dalbrecht
- feat(mcp): add read-only scene queries (#166) @dalbrecht
- feat(core): expose scenes through workers (#164) @dalbrecht
- feat(cli): export stable design scenes (#165) @dalbrecht
- feat(scene): expose resolved content insets (#163) @dalbrecht
- feat(scene): include token provenance (#160) @dalbrecht
- feat(schema): expose design scene contract (#161) @dalbrecht
- feat(scene): track validated token sources (#155) @dalbrecht
- feat(core): expose resolved scene documents (#149) @dalbrecht
- feat(scene): map region layout intent (#148) @dalbrecht
- feat(editor): scope canvas edits to widgets (#126) @dalbrecht
- feat(desktop): align the menu bar and add project commands (#133) @dalbrecht
- feat(site): layer app hero and connect toolkit (#132) @dalbrecht

## 🐛 Bug Fixes

- fix(core): remove malformed layout entries (#142) @dalbrecht
- fix(editor): reject invalid widget writes (#130) @dalbrecht
- fix(test): coordinate local browser resources (#145) @dalbrecht
- fix(desktop): offer to move a translocated app to Applications (#129) @dalbrecht

## 📝 Documentation

- docs(queue): explain protected queued merges (#182) @dalbrecht
- docs(penpot): record local API evidence (#152) @dalbrecht

## 🔧 Maintenance & Refactor

- ci(queue): validate GitHub merge groups (#179) @dalbrecht
- perf(wasm): use classic JSON runtime (#162) @dalbrecht
- refactor(render): share region paint decisions (#147) @dalbrecht
- test(drivers): await native completion signals (#158) @dalbrecht
- ci(gates): apply solo workflow policy (#141) @dalbrecht
- refactor(desktop): use the updater shared from tarmac (#128) @dalbrecht

**Full Changelog**: https://github.com/c65llc/starboard/compare/v0.12.0...v0.13.0

## v0.12.0

December 12, 2026: https://github.com/c65llc/starboard/releases/tag/v0.12.0

## Changes

## 🚀 Features

- feat(core): expose widget editing geometry (#103) @dalbrecht

## 🐛 Bug Fixes

- fix(desktop): retry a broken update download and say why it failed (#125) @dalbrecht

## 🔧 Maintenance & Refactor

- chore: pin app-design, Airframe and Gantry to releases (#101) @dalbrecht

**Full Changelog**: https://github.com/c65llc/starboard/compare/v0.11.0...v0.12.0

## v0.11.0

December 12, 2026: https://github.com/c65llc/starboard/releases/tag/v0.11.0

## Changes

## 🚀 Features

- feat(site): monochrome C65 logo in the footer, coloured on hover (#124) @dalbrecht
- feat(site): serve /llms.txt, checked against the binary (#123) @dalbrecht
- feat(site): release history page and release RSS feed (#122) @dalbrecht
- feat(capture): plan only the platforms --platform names (#99) @dalbrecht
- feat(app): open uijig.com example projects with ?demo= (#97) @dalbrecht
- feat: link params and per-screen form factors (#98) @dalbrecht

## 🐛 Bug Fixes

- fix(render): narrow boxes keep their label, not their name (#100) @dalbrecht
- fix(lint): edge-parity skips links a form factor cannot have (#102) @dalbrecht

## 🔧 Maintenance & Refactor

- ci: give the web job 45 minutes (#105) @dalbrecht

**Full Changelog**: https://github.com/c65llc/starboard/compare/v0.10.0...v0.11.0

## v0.10.0

December 11, 2026: https://github.com/c65llc/starboard/releases/tag/v0.10.0

## Changes

## 🚀 Features

- feat: follow the shared chrome rulings and shell widgets from app-design (#95) @dalbrecht
- feat(extends): share widgets across repos through a pinned base (#94) @dalbrecht
- feat(app): draw a library thumbnail for every region kind (#93) @dalbrecht
- feat(app): edit screen properties and variants (#83) @dalbrecht
- refactor(app): share the shell through a ShellHost adapter (#90) @dalbrecht
- feat(core): render a widget on its own (#89) @dalbrecht
- feat(app): neutral native window chrome (#82) @dalbrecht
- feat: dogfood fixes (widget link report, label-too-long, comma hint, kindInfo, capture errors, comp: pending) (#84) @dalbrecht
- feat: every standard layout container, alignment, padding and freeform positioning (#86) @dalbrecht
- feat(agent): find Claude Code and Codex on this computer and offer them first (#85) @dalbrecht
- feat(desktop): offer the CLI on the start screen and stop the false PATH warning (#80) @dalbrecht
- feat: link a widget to the tokens its design system declared (#79) @dalbrecht
- feat: compose design tokens into reusable widgets (#78) @dalbrecht

## 📝 Documentation

- docs(site): show the editor on the landing page; add layout and widget guides (#92) @dalbrecht

## 🔧 Maintenance & Refactor

- refactor(app): share the shell through a ShellHost adapter (#90) @dalbrecht
- chore(app): re-pin app-design to Airframe 1709afd and vendor it (#88) @dalbrecht
- chore(app): pin app-design and the Airframe CLI to Airframe main (#87) @dalbrecht

**Full Changelog**: https://github.com/c65llc/starboard/compare/v0.9.0...v0.10.0

## v0.9.0

December 10, 2026: https://github.com/c65llc/starboard/releases/tag/v0.9.0

## Changes

## 🚀 Features

- feat(app): add an agent chat panel that edits the project (#77) @dalbrecht
- feat(release): sign and notarise the macOS desktop app (#76) @dalbrecht

**Full Changelog**: https://github.com/c65llc/starboard/compare/v0.8.0...v0.9.0

## v0.8.0

December 10, 2026: https://github.com/c65llc/starboard/releases/tag/v0.8.0

## Changes

## 🚀 Features

- feat(render): draw design-system finishes in themed wireframes and the site hero (#74) @dalbrecht
- feat(site): link the uijig end-to-end walkthrough from the docs footer (#75) @dalbrecht

**Full Changelog**: https://github.com/c65llc/starboard/compare/v0.7.1...v0.8.0

## v0.7.1

December 10, 2026: https://github.com/c65llc/starboard/releases/tag/v0.7.1

## v0.7.0

December 9, 2026: https://github.com/c65llc/starboard/releases/tag/v0.7.0

## Changes

## 🚀 Features

- feat(desktop): update itself from signed GitHub releases (#69) @dalbrecht

## 🐛 Bug Fixes

- fix(release): keep the .app so the updater tarball can be made (#70) @dalbrecht

## 📝 Documentation

- docs(site): show comps, fidelity and starboard capture on the landing page (#68) @dalbrecht

**Full Changelog**: https://github.com/c65llc/starboard/compare/v0.6.0...v0.7.0

## v0.6.0

December 9, 2026: https://github.com/c65llc/starboard/releases/tag/v0.6.0

## Changes

## 🚀 Features

- feat(capture): --comps, and a CI workflow that captures comps (#65) @dalbrecht

## 🐛 Bug Fixes

- fix(capture): comps hide the release version the pages print (#67) @dalbrecht

## 🔧 Maintenance & Refactor

- chore: the first comps, captured in CI (#66) @dalbrecht
- chore(capture): capture Starboard's own site and app (#64) @dalbrecht

**Full Changelog**: https://github.com/c65llc/starboard/compare/v0.5.0...v0.6.0

## v0.5.0

December 8, 2026: https://github.com/c65llc/starboard/releases/tag/v0.5.0

## Changes

## 🚀 Features

- feat(capture): starboard capture plans screenshots and records Gantry frames (#63) @dalbrecht
- feat(screens): a design comp per screen, with fidelity state and comp lints (#62) @dalbrecht

## 🔧 Maintenance & Refactor

- ci(release): run the v7 autolabeler; require a release label (#59) @dalbrecht

**Full Changelog**: https://github.com/c65llc/starboard/compare/v0.4.1...v0.5.0

## v0.4.1

December 8, 2026: https://github.com/c65llc/starboard/releases/tag/v0.4.1

## Changes

- docs(site): link Airframe's and Gantry's sites from every footer (#58) @dalbrecht

**Full Changelog**: https://github.com/c65llc/starboard/compare/v0.4.0...v0.4.1

## v0.4.0

December 7, 2026: https://github.com/c65llc/starboard/releases/tag/v0.4.0

## Changes

- docs: point install examples at v0.4.0, drop nonexistent v0.1.0/v0.2.0 (#57) @dalbrecht
- refactor(app): canvas useMove hook and Plan 10 test gaps (#56) @dalbrecht
- chore(site): migrate to starboard.uijig.com (#27) @dalbrecht

## 🚀 Features

- Canvas follow-ups: touch drags, announcements, failed-edit undo, inks (#54) @dalbrecht
- Airframe-themed wireframes (Plan 11) (#42) @dalbrecht
- feat: adopt design tools and Sagegrouse (#26) @dalbrecht
- Direct manipulation: edit screens on the canvas (Plan 10) (#31) @dalbrecht
- feat(app): the gallery home (Plan 9) (#29) @dalbrecht
- feat(desktop): Starboard's desktop app (Plan 8) (#25) @dalbrecht
- feat(vscode): Starboard's VS Code extension (Plan 7) (#24) @dalbrecht

## 🐛 Bug Fixes

- fix(desktop): watcher confinement, Windows paths, own Undo/Redo (#52) @dalbrecht
- fix(core): themed walkthrough, contract cache, style helper (#53) @dalbrecht

## 📝 Documentation

- test: deflake map-zoom and diagnostics tests; docs (#55) @dalbrecht
- docs: plan 11, Airframe-themed wireframes (#41) @dalbrecht
- docs: plan 10, direct manipulation (#30) @dalbrecht
- docs: design for visual editing; Plan 9, the gallery (#28) @dalbrecht
- docs: design for the VS Code extension and the desktop app; Plan 7 (#23) @dalbrecht

**Full Changelog**: https://github.com/c65llc/starboard/compare/v0.3.2...v0.4.0

## v0.3.2

November 28, 2026: https://github.com/c65llc/starboard/releases/tag/v0.3.2

## Changes

- fix(app): draw a map layout in its own task, not the one it arrived in (#22) @dalbrecht
- feat(site): allow Cloudflare Web Analytics on the website, not the app (#21) @dalbrecht

**Full Changelog**: https://github.com/c65llc/starboard/compare/v0.3.1...v0.3.2

## v0.3.1

November 28, 2026: https://github.com/c65llc/starboard/releases/tag/v0.3.1

## Changes

- fix(app): never leave the app blank after an update (#19) @dalbrecht
- fix(app): show the release version in the app's header (#17) @dalbrecht

**Full Changelog**: https://github.com/c65llc/starboard/compare/v0.3.0...v0.3.1

## v0.3.0

November 28, 2026: https://github.com/c65llc/starboard/releases/tag/v0.3.0

## Features

- feat(app): find a screen on the app map (#11) @dalbrecht
- feat(app): Find announces the true match count (#13) @dalbrecht
- feat(app): focus the app map on a screen's neighbourhood (#14) @dalbrecht
- feat(app): zoom and pan the app map (#15) @dalbrecht
- feat(mcp): return unified diffs from a preview with format diff (#6) @dalbrecht

## Fixes

- fix(site): wrap the license text so /agpl/ never scrolls (#5) @dalbrecht

## Docs and tests

- docs: design and plan for the app map's find, focus and zoom (#9) @dalbrecht
- test(app): guard the e2e fixture import (#12) @dalbrecht

**Full Changelog**: https://github.com/c65llc/starboard/compare/v0.2.1...v0.3.0

## v0.2.1

November 27, 2026: https://github.com/c65llc/starboard/releases/tag/v0.2.1

This release adds an MCP server and performance and reliability fixes. (The repository was rebuilt on 2026-11-27 to remove a personal email from its history; GitHub reserves the tags of published releases, so v0.1.0 and v0.2.0 remain listed in its history only, and this is the first release in the rebuilt repository.)

## New
- **MCP server:** `starboard mcp` serves the screen registry, flows and rendered wireframes to agents over the Model Context Protocol, with validated edits and a `--read-only` mode.
- **Site:** every page footer credits C65 LLC with its mark.

## Faster
- The app walks only the directories a project's config can reach.
- The app map keeps its main-thread tasks short, and the 300-screen load check runs inside the page.

## Fixed
- Follow-ups from plans 2, 3 and 4 (skills, linting and app details).
- Deterministic autosave and app-map timing tests.

## Publishing
- The website deploys from the `live` branch through Cloudflare Workers Builds, with no Cloudflare token stored in GitHub, plus a case-insensitive `.git` guard and a post-push tag check.
