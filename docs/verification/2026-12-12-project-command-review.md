# Project command review fixes

Related: PR #133 and #134.

Codex identified two remaining defects at 6aa0237: project history had no
keyboard/menu listener outside Screens, and a successful late command could
replace a newly opened project's notice. Shell-lifetime handling now delegates
to the existing history while leaving Screens' canvas focus restoration intact.
The command's read identity guards both recording and feedback.

The initial six regressions failed before implementation. The focused history
and native-menu suite now passes all 73 tests, covering Gallery/Flows/App map,
native Edit menu dispatch, local text undo, listener cleanup and late commands.
A shadow-root editor regression separately failed before the composed-path fix.
Workspace lint/type checks passed before that final one-line fix.

Full local `make ci` and `CI=1 make web-e2e` passed against source commit
`20b382b`: lint/type checks, full builds, 39 core + 791 app + 51 extension unit
tests, 489 browser correctness cases and six performance cases. All 24 existing
capability skips remain unchanged. The new real UI regression passes in Chromium
and WebKit. The author's concurrent `602a4ad` fix is integrated without rewriting
either history. Current-head Codex review and cloud CI remain pending.

The browser flow exercises Format Files -> undo -> redo in Gallery, Flows and
App map against a writable memory project, with axe verification. Browser plugin
is not available; the repository's regular Playwright suite is used. Native
desktop interaction and additional mobile viewport checks are not verified here.
No third-party dependency versions, snapshots or test timeouts changed.

Dependency integration: Tarmac #3 was reviewed clean at its head and passed all
three Rust platform lanes. The repository permits squash merges only, so it
merged as `710a3fd`. GitHub's Git API confirms both that commit and the previous
pin have tree `56cc60a1d6478df0372344ac9950f52a118cd72a`. Cargo's pin and lock source
now name the reachable main commit; no third-party package version changed.
Locked Cargo metadata and the full `make desktop-test` gate passed with this pin:
desktop frontend/CLI builds, 156 Rust tests and 63 Tauri-host/menu tests. The UI
source is unchanged from the full Go/web gate above; only the identical Git
source's revision and verification text changed afterward. Age gate: zero added
or upgraded third-party package versions; the internal Git source is unchanged.

Codex's next pass found that outside-Screens history feedback overwrote the
state's precise save-failure notice. Four new regressions first reproduced both
write failures and post-write stat failures for undo and redo. The handler now
preserves those recovery notices. All 78 focused history/native-menu tests pass;
the full `make ci web-test` gate passed at `b997fe3` (full builds, Go
race/coverage/lint/WASM/design checks and all workspace tests). The author
concurrently added a write-failure regression in `98e1c6e`; it is retained
alongside all four undo/redo write/confirmation regressions. The merged head
will run the focused history suite again; current-head CI and review remain
required.
