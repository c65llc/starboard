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

`starboard comps pull [--screen ID]... [--json]` snapshots loaded source and
selected PNG files before requesting file-batched, version-pinned images. It
preserves original image bytes and commits PNGs before recorded versions. Managed
destination/source aliases and newer edits are refused. Partial failures report
completed primary paths; serialize writers and reload after failure. Derived
fingerprint cache errors remain warnings. Machine reports omit source URLs,
credentials and signed references. Empty selections need no provider or token.

Comp pull preflight compares both replacement slots and current readable-file
identity against loaded sources. A final source symlink can read from a selected
PNG slot even though replacing the symlink itself would be independent. Reject
that overlap before provider construction; unrelated internal symlinks retain
the existing atomic replacement semantics.
