# Native SVG export uses a dialog-selected destination

- **Status:** Accepted
- **Date:** 2026-12-13
- **Related:** #134
- **Extends:** Existing confined desktop Host writes

## Context

Project writes are confined to a user-opened project and its writable source
files. Exporting a rendered SVG is a distinct user action: the destination can
be outside that project, and exporting must not enter its edit/undo transaction.

## Decision

Expose an optional Host.exportSvg basename/content method. The desktop RPC
validates the opened root and suggested basename before showing its existing
native save dialog. The caller cannot pass a destination path. Only the dialog's
chosen local SVG path reaches the existing atomic write helper. Cancellation
returns false; invalid destinations and IO failures retain actionable typed
refusals, including the original IO description. No new dependency is needed.

## Consequences

Normal project reads/writes keep their confinement policy. The new save action
requires an explicit destination choice and writes exact renderer bytes without
partial-file replacement. The thin native dialog glue still needs interactive
verification; pure filename/cancellation/write/error logic is covered headlessly.
Browser/VS Code save ports and the menu/request controller are subsequent layers.
