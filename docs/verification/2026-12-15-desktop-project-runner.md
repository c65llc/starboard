# Desktop project runner verification

- **Status:** Live
- **Date:** 2026-12-15
- **Related:** #134

Record failing-first tests and exact-head gates in each PR evidence table.
The execution layer must demonstrate fixed argument arrays, bounded retained
output, successful and nonzero process exits, cancellation, deadline and child
cleanup. No raw diagnostic output is sent to application logs.

Not verified by an internal runner layer: Tauri IPC authorization, registered-root
selection, native confirmation, packaged GUI interaction or the rendered dialogs.
These remain acceptance work for subsequent layers, as do native OS-specific
process-tree behaviors that cannot be established on the current host.
