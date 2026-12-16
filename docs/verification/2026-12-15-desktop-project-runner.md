# Desktop project runner verification

- **Status:** Live
- **Date:** 2026-12-15
- **Related:** #134

Record failing-first tests and exact-head gates in each PR evidence table.
The execution layer must demonstrate fixed argument arrays, bounded retained
output, successful and nonzero process exits, cancellation, deadline and child
cleanup. A real detached-child regression initially exceeded output-collection
limits; readiness-based readers now drain for a bounded interval after CLI exit
and label incomplete diagnostics. The test handshakes child readiness and always
releases the cooperative child, including when an assertion fails.
No raw diagnostic output is sent to application logs.

Not verified by an internal runner layer: Tauri IPC authorization, registered-root
selection, native confirmation, packaged GUI interaction or the rendered dialogs.
These remain acceptance work for subsequent layers, as do native OS-specific
process-tree behaviors that cannot be established on the current host.

All native actions now prepend --exact-root. Go CLI and real bundled-CLI
regressions prove a missing selected config cannot cause discovery or skill writes
in a parent project; the normal interactive CLI still supports ancestor discovery.
Ten native runner tests passed, alongside the CLI regression suite.

A full gate caught the existing VS Code SVG menu probe waiting on a paint frame.
Two failing-first regressions reproduce a stopped webview paint clock and a prior
identical export notice. The test-only probe now observes bounded DOM readiness
and dismisses the previous notice through its real control. This changes no
export authority or production command. The actual VS Code lane is rerun before
the next full gate; the failed attempt is retained as failed evidence.

The configuration type check uses the confined filesystem metadata API without
opening file data first. A failing-first metadata-only fixture proves that a
nonregular file can be classified even when data opens are refused. The complete
filesystem and CLI suites passed after the boundary gained StatFS delegation.

The accepted-main gate also exposed two existing ELK fixture timeouts. The
40-screen determinism fixture still runs the real solver twice, with its first
solve prepared in fixture setup; the assertion performs the second solve. The
graph-input contract captures the actual preprocessed graph through its injected
engine instead of redundantly invoking ELK three times. Every assertion and the
real 300-screen stress case remain active; timeout settings and CI configuration
were not changed. The failed full attempt is retained as failed evidence.
