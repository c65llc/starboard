# Execute project commands through the bundled CLI

- **Status:** Accepted
- **Date:** 2026-12-15
- **Related:** #134
- **Extends:** Desktop filesystem and menu boundaries

## Context

Capture executes a project-defined command, while base and skill operations need
the CLI's native git and managed-file behavior. Generic host writes intentionally
refuse some files those commands manage. A webview-selected program or shell
string would unnecessarily enlarge the native execution boundary.

## Decision

Use a closed action enum and fixed argument arrays with the CLI shipped beside
the desktop executable. Validate agent names and require an immutable 40-digit
commit for GUI base updates so preview and apply target the same commit. Retain
bounded output without logging it, null stdin, disable Git terminal prompting,
and provide cancellation and a deadline. Native IPC will separately authorize a
registered root and current config, confirm project code execution, and serialize
jobs. All native actions prepend --exact-root, so removal of the selected
config cannot redirect CLI discovery to a parent project. The UI owns session-safe reload and result presentation.

## Consequences

The app reuses actual CLI behavior without new dependencies or arbitrary program
selection. Advanced CLI capture flags and symbolic update refs remain available
in the CLI. Unix process groups and Windows taskkill follow the existing desktop
agent's lifecycle approach; detached daemons and native platform behavior need
explicit verification rather than a sandbox-containment claim.
