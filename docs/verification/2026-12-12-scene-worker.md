# Scene worker exposure verification

- **Date:** 2026-12-12
- **Related:** #106

Go boundary tests first failed with unknown scene/widgetScene functions; the
fake-transport client test failed because core.scene did not exist. Both passed
after implementation. The full strict JSON bridge suite measures 100% statement
coverage, including both new decoders, rejected extra/invalid arguments, unknown
source errors and neutral/default/dark themes compared with the actual Go API.

Real-WASM tests check scene document/region/layout/paint/binding keys against
TypeScript definitions, neutral renderer geometry and stable results, selected
mode and token provenance, widget geometry and actionable error propagation.
The Node entry exports the same result types as the browser entry. Full build,
unit and site evidence must be recorded with its tested commit before publishing
this layer. Go/fake-transport success alone is not real-WASM acceptance.

Not verified here: VS Code's restricted message facade and native panel, CLI
scene export, MCP access, or imports into external design tools. Those follow
in focused layers; this one does not close #106.
