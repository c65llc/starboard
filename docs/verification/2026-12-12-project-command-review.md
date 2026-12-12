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
No dependencies, lockfiles, snapshots or test timeouts changed.
