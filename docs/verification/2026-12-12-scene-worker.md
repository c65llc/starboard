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

The workspace type check exposed the panel proxy's required StarboardCore
implementation. New proxy and restricted-message tests then failed before its
read-only scene routes were added; the full/native gate must verify them before
publication. The native case reads unsaved editor content and rejects forged page
content for both screen and widget scenes, without writing or saving the buffer.

Not verified here: CLI scene export, MCP access, or imports into external design
tools. Those follow in focused layers; this one does not close #106.

At d7b8fc63702e450e2e7a7ee55f83e0137591787c, the complete integrated
`CI=1 make ci web-e2e vscode-test site` gate passed through the shared coordinator:
40 real-worker, 804 app and 54 extension units; 489 browser correctness cases,
6 serial performance cases, 43 native VS Code cases across all eight suites, and
90 website cases. The existing 24 browser capability skips remain unchanged.
WASM measured 7,432,226 bytes under the unchanged 8 MiB raw/2,000,000 Brotli
budgets. Every new scene/core-style function and renderer inset helper measures
100% statement coverage in the full Go profile. Native tests exercise unsaved
authoritative content and forged-page rejection for both scene targets.

Earlier integrated attempts failed goimports and schema-reference field naming;
those failures were fixed in the owning inset layer before this passing run. An
obsolete waiting gate was stopped before changing its source; it is not a pass.
Current-head Codex and every cloud CI check remain required before merge.


The current parent preserves omitted justification as an empty string. A failing
TypeScript contract check first rejected that actual Go output; the exported
SceneLayout type now admits it, and the real-worker scene regression checks the
unmodified empty value. Authoritative host edit validation and scene-read proxy
regressions are retained together after the current-main merge. Fresh full
workspace/browser/native/site gates remain required before publication.
