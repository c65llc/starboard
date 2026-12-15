# External link targets: verification

Site dogfood gap 10: the uijig sites' related-tools rows link the other
tools' sites, which a Starboard `to` could not say (every `to` had to be a
registered screen, or edge-unresolved).

- New tests `TestExternalTargetsAreNotEdges` (registry: an https:// or
  mailto: `to` is left out of Edges; `IsExternal` cases) and the
  edge-unresolved case "an external URL is not a screen" failed first, then
  pass.
- `go test ./...` passes; gofmt clean. The web app's map, flows and screen
  catalog read the model's edges, so external links stay out of them with no
  front-end change.
- Codex P1 follow-up: `IsExternal` now needs a host for http(s) (net/url), an address with @ for mailto:, and no whitespace; malformed targets (`https:///docs`, `https://#section`, `http:// `, `mailto:nobody`) are reported by edge-unresolved (new walk and lint cases).
