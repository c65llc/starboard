# VS Code SVG saves use the editor filesystem

- **Status:** Accepted
- **Date:** 2026-12-13
- **Related:** #134
- **Extends:** Native SVG dialog-selected destination boundary

## Context

An SVG export is separate from project edits and undo. The untrusted panel may
suggest a basename and present a known renderer result, but cannot choose a URI.
VS Code workspaces can use remote filesystem providers, so Node filesystem writes
would bypass the editor's provider and cannot serve this boundary.

## Decision

Use the editor save dialog and `workspace.fs.writeFile` with exact UTF-8 bytes.
Require a current consumed renderer/source grant before the dialog and after a
fresh source read when it returns. Reject non-SVG destinations and known dirty
destination buffers immediately before writing. Preserve original read/dialog/
write causes in typed actionable errors. Cancellation writes nothing. Inject the
dialog function for headless tests; do not expose a page-controlled destination.

## Consequences

Remote providers remain supported by the editor boundary; no new dependency is
required. A save does not enter the project edit transaction or undo history.
This does not add an OS lock or promise an atomic remote replacement. Real editor
buffers/files and interactive dialog behavior require the separate integration
acceptance layer; memory-backed unit ports alone do not prove those behaviors.

Dirty destination checks conservatively compare NFC-normalized case-equivalent
paths within the same scheme, authority, query and fragment. This protects a
dirty file whose dialog URI uses another spelling. A case-sensitive provider can
therefore refuse a distinct case-equivalent path; save the dirty buffer or choose
another destination. General filesystem aliases and external writer locks remain
outside this guarantee.
