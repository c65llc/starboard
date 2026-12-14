# Browser SVG save boundary verification

- **Status:** Live
- **Date:** 2026-12-13
- **Related:** #134

The focused consumer suite first failed because the save module did not exist.
The initial implementation passed all 15 cases. Additional cases cover malformed
host replies and browser allocation failures. Tests use a real DOM anchor and
Node's Blob implementation, with click, object-URL and timer boundaries controlled.
They verify exact UTF-8 renderer text and image/svg+xml MIME, download naming,
attached-then-removed links, delayed URL cleanup on success and click failure,
read-only/memory/folder hosts without project writes, shell dialog delegation,
cancellation, original causes, invalid suggested basenames and missing shell ports.
A browser outcome means a download was started, not that its destination was saved.

The new private layer inherits accepted main's fair test admission. Its first
legacy-gate waiter was cancelled before it owned resources or started a test;
the active resource owner was preserved. The actual failing-first test then ran
through the accepted gate. The README-only integration conflict retained both
the fair-admission instructions and native export documentation.

Not verified: a rendered File menu flow or actual browser download event, request
staleness/notice ownership, VS Code save dialogs, interactive native dialogs or
Corten. No visible Export command is introduced by this helper. Full local gate,
current-head review and every latest original CI job remain publication/merge
requirements. No dependencies, lock files, generated artifacts, shared shell or
CI changes belong to this feature.
