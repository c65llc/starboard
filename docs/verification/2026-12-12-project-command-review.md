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

Pending: full local Go/web/build/browser gates and current-head Codex review/CI.
The browser flow exercises Format Files -> undo -> redo in Gallery, Flows and
App map against a writable memory project, with axe verification. Browser plugin
is not available; the repository's regular Playwright suite is used. Native
desktop interaction and additional mobile viewport checks are not verified here.
No dependencies, lockfiles, snapshots or test timeouts changed.
