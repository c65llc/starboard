# Starboard Penpot plugin

This workspace package is the input boundary for the #113 plugin stack. It
currently validates pasted/file-selected version 1 design scenes; it exposes no
Penpot draw command yet. Host, layout, reconciliation, UI and actual local Docker
acceptance follow as focused layers.

## Development

Use Node 24 and the root web workspace's pinned pnpm 12. From the repository root,
run `make build wasm`, then `cd web && pnpm install --frozen-lockfile && pnpm lint
&& pnpm build && CI=1 pnpm test`. The normal recursive build/test includes this
package. Its tests use actual `starboard export scene` output from every example.
Run the full local `make ci` before publication.

## Input API

`parseSceneInput(text)` returns newly owned SceneDocument objects in input order,
accepting one document or the CLI array. It refuses unknown members/versions,
invalid layout/paint/token data and duplicate screen/form-factor or widget IDs.
Limits are 4 MiB UTF-8, 512 scenes, 64 nesting levels and 100000 JSON objects.
SceneInputError describes recovery; invalid JSON retains its original syntax
cause without echoing source text in the public message.

The authoritative scene schema is compiled during the build into static code.
AJV is build-only; there is no runtime compiler or remote schema request. Generated
files stay in ignored `dist/`. Coverage targets authored input logic
separately from generated schema code; tests exercise both through the built API.
No configuration, account or credential is needed for this input layer.
