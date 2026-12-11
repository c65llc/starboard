# Outliner shared properties and layout variations

Related: #81 and c65llc/corten#9.

The core model exposes authored screen metadata separately from computed defaults.
The inspector edits states, platform scope/status/files, notes, comps and fidelity;
region controls add width, style tokens, widget overrides and structured list/navigation
properties. Values are typed before dispatch, and edits retain existing source/history
conflict protection. A form-factor override can return to the shared layout and be undone.

Verified:

- A failing core regression preceded implementation; authored state and per-platform
  status remain distinguishable from absent properties.
- Invalid property-shape tests and read-only widget-part regressions pass.
- `make ci` passes, including lint, race tests, scoped coverage, MCP script contracts,
  generated design checks and examples. Core coverage is 98.6% (floor unchanged).
- Frontend lint/build/tests pass: 38 core, 612 app and 50 VS Code unit tests.
- New outliner browser test passes in Chromium and WebKit: edit shared metadata,
  refuse invalid input without a source write, create/edit/reset a phone override,
  reopen the saved data and check accessibility.

Not verified: the full browser suite, native desktop/VS Code integration hosts or a
complete arbitrary widget-contract editor. The inspector's structured property controls
use JSON for maps and arrays; the existing core owns detailed schema validation.
