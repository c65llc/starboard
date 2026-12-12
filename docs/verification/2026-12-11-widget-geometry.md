# Widget geometry verification

- **Related:** #96, c65llc/corten#9
- **Scope:** First widget-authoring layer; the PR evidence table records the tested source commit.

The initial tests failed because widget geometry was absent. The first implementation
then failed canonical-path/bounds checks: walking from an empty prefix returned `[0]`
rather than the model/SVG's `layout[0]`. The new API now shares widget drawing and error
resolution with existing previews; emitted SVGs remain byte-identical.

Go tests cover sizes and margins, region paths, list-template bounds recorded once,
undrawn collapsed descendants, empty roots, expanded instances, light/dark themes,
and existing typed/actionable errors. New geometry functions and widget resolution
measure 100% coverage. The full `make ci` gate passes, including race tests, package
coverage floors, WASM vet, lint, strict examples and existing SVG drift checks.

The worker bridge test first failed with unknown function. The proxy test first failed
with missing method. Real WASM tests now verify shape, SVG, paths, sizes and themes;
proxy/protocol tests verify exact argument forwarding and rejection of malformed
requests. Full web lint/typecheck, production/embed/extension builds and unit suites
pass (39 core, 751 app, 51 extension tests). Browser correctness: 481 passed, 20 existing
capability skips. Performance: 6 passed, 4 existing capability skips. No retries,
quarantine, changed deadlines, new dependencies or regenerated assets.

Real VS Code 1.105.0/macOS panel suite: 16 passed. The new case verifies geometry reads
the extension's own unsaved buffer, ignores forged page contents, and changes neither
the buffer nor disk. It restores its isolated fixture in finally. The runner removes
its temporary workspace; its downloaded editor cache is outside the checkout.

Not verified: new widget-definition controls (not implemented in this layer), editing
or history for widget targets, native Corten macOS/Android consumption, complete
assistive-technology/environment review, or framework generation/performance. #96
remains open until the structured editor and dogfood acceptance are complete.
