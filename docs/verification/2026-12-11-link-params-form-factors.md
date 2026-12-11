# Verification: link params and per-screen form factors

- **Date:** 2026-12-11
- **Change:** `params` on a linking region or navigation item (the state a link opens its screen in), and `formFactors` on a screen (the form factors it exists at); `duplicate-edge`, `edge-parity` and `unknown-form-factor` take both into account; generate and capture skip form factors a screen leaves out
- **Code:** `internal/registry/`, `internal/schema/screens.schema.json`, `internal/format/yaml.go`, `internal/lint/rules_quality.go`, `internal/lint/rules_model.go`, `internal/generate/`, `internal/capture/`, `core/core.go`, `web/core/src/types.ts`, `web/app/src/screens/logic.ts`

## Verified

| Check | How | Result |
|-------|-----|--------|
| `params` parses as a mapping of single values with lower-case keys; it is refused without a `to`, when empty, or with a list or mapping value | `internal/registry/parse_test.go` | pass |
| The schema and the parser agree on params with and without `to`, empty params, nav item params and screen `formFactors` | `TestSchemasAgreeWithParsers` | pass |
| Links to one screen with different params are distinct edges; the same params twice is still a duplicate | `internal/lint/rules_quality_test.go` | pass |
| `edge-parity` does not ask for a link to a screen at a form factor the screen leaves out | `internal/lint/rules_quality_test.go` | pass |
| `unknown-form-factor` reports a screen form factor that is undefined or on none of its platforms, and a layout written for a form factor the screen leaves out | `internal/lint/rules_model_test.go`, rule doc examples | pass |
| Generated docs and capture plans list only the form factors a screen has | `internal/generate/generate_test.go`, `internal/capture/capture_test.go` | pass |
| An instance's `set` can give a widget region's link params; set params on a region that links nowhere are refused; the widget itself is unchanged | `TestWidgetSetParams`, `internal/registry/widget_test.go`, schema agreement, `TestRule_duplicate_edge` | pass |
| `starboard fmt` writes `params` and `formFactors` in key order | `internal/format` tests | pass |
| The editor's Override layout keeps region and nav item params when it copies the default layout | `web/app/test/unit/screens-logic.test.ts` | pass |
| A real project: the UI Jig model-shop example (15 screens, category chips with params, a phone-only filters sheet) lints clean with `--strict` and captures 27 of 27 shots | `starboard lint --strict`, `starboard capture` | pass |
| Go tests, gofmt, go vet, web type check | `go test ./...`, `tsc --noEmit` | pass |

## Not verified

- Editing `params` or a screen's `formFactors` in the web, desktop or VS Code apps: the Inspector has no field for either yet, so they are written in YAML only. The apps were not opened with a project that uses them.
- The MCP tools and `core.Edit` setting `params` directly: the field round-trips through core JSON, but no edit test sets it.
- Flow walks across a link with params: the walk shows the target screen, not the state the params describe.
