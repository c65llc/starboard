# Penpot 2.20.0 local protocol captures

Captured from the disposable Docker probe described in
[the specification](../../2026-12-12-penpot.md). JSON files are deliberately
compact: each is a complete recorded response, not a hand-written substitute.
Every RPC envelope preserves method, route, Accept value, request body, response
status, content type and body. `plugin-report.json` is the plugin's own result.
The synthetic account email is normalized to `fixture@example.invalid`; all
identifiers remain internally consistent across files. No credentials are stored.

Capture order:

1. `get-file-initial.json`: empty file, revision zero.
2. `plugin-report.json`: flex/grid, token, component and PNG probes.
3. `get-file-after-plugin.json`: saved shape tree, tokens and revision two.
4. `create-comment-thread.json`, `create-comment.json`, `get-comments.json`.
5. `resolve-comment-thread.json`, `get-comment-threads-resolved.json`.
6. `get-file-transit.json`: same file, different Accept negotiation.
7. `get-file-info.json`: ID-only response, unsuitable for revision checks.

The PNG result includes signature/IHDR bytes, not a pixel baseline. Tests that
parse the Transit fixture must use a Transit decoder. No network consumer has
been implemented here, and fixtures for its negative cases remain future work.
