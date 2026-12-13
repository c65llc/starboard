# Starboard CLI

This application package parses the command table, loads project files, invokes
pure core/application operations and reports status through supplied streams.
Build from the repository root with `make build`; run `bin/starboard --help` for
commands and flags. Public `Run(args, stdin, stdout, stderr)` returns 0 for clean
success, 1 for findings, and 2 for usage or operational failures. Output failures
are reported through stderr. Project configuration lives in `starboard.yaml`.

`starboard comps check [--screen ID]... [--json]` checks recorded Figma file versions.
Set FIGMA_TOKEN through the process environment for a nonempty Figma selection.
Selectors and selected source paths/URLs/dimensions are validated before provider
construction; empty selections need no Figma token. Requests batch by provider
file. The command reports recorded metadata versions; absent PNG/cache files do
not trigger renders, downloads or cache writes. JSON contains checked count and
stale target identity/path/version fields, excluding source URLs and credentials.
The supplied Retry-After wait appears in rate-limit errors; no retry is automatic.

Run `go test -race ./internal/cli` for the complete CLI suite. Recorded local HTTPS
fixtures exercise the actual API adapter without global transport overrides or
live accounts. The full default gate is `make ci`; if an upstream tool release is
invalid, track the failure rather than disable checksum verification. No package
installation or dependency beyond the root Go module is required.
