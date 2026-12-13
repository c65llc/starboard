# Figma frame identities

This internal package parses an HTTPS Figma design/file frame URL into its file
key and colon-separated REST node ID. It has no network access or credential
configuration and uses only the standard library. It supports the offline
`comp-source-invalid` rule and the explicit network client's preflight checks.

Call `ParseSource` with the authored comp URL. It returns a `Source` or a typed
`InvalidSourceError`; displayed failures describe the invalid property without
echoing the URL. Common copied-link UI/share parameters are allowed; credentials,
ports, hostile hosts and ambiguous node IDs are rejected.

Use the repository Go module; no extra installation is required. Run
`go test -race ./internal/figma` from the root. The invalid-URL tests include
credential redaction and the parser maintains complete statement coverage.
