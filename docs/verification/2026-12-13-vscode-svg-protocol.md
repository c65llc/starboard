# VS Code SVG protocol verification

- **Status:** Message guards locally verified; backend/save capability remains pending
- **Date:** 2026-12-13
- **Related:** #134

The nine consumer cases initially produced three failures: `exportSvg` was unknown,
a valid boundary-sized payload was refused, and successful boolean replies had no
guard. They now pass with the existing panel guard suite: 40 focused tests total.
The transport admits exactly four owned fields, a safe bounded SVG basename,
nonempty renderer text within the existing character cap, and a safe request ID.
It refuses paths/URIs, unknown/inherited fields, malformed data and oversized text.
The size-boundary test checks the unchanged packet identity without logging the
large fixture. Saved/cancelled replies must be strictly true/false.

A separate existing-save-boundary check for trailing line terminators passed
without production changes; no filename bug or fix is claimed. Workspace lint and
all types pass. The exact-head full build/browser gate is recorded with its tested
commit in PR evidence before publication. No new dependency, lock, generated file,
shared shell, CI configuration, test budget or capability change was made.

Not verified: renderer authorization consumption in Panel, dialog/write adapters,
dirty-buffer protection, exact filesystem bytes, actual VS Code save UI or Corten.
This layer does not expose VscodeHost.exportSvg. Message shape validation alone
never authorizes a filesystem write; backend enforcement remains required.
