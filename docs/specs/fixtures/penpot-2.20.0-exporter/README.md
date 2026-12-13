# Penpot 2.20.0 exporter and PAT captures

Captured from a second isolated localhost-only official Docker deployment on
2026-12-13. All identifiers belong to synthetic test data. Authentication values
are omitted; no personal file, password, cookie or token is included. Responses
are actual captures. Transit tags in export bodies are preserved, not ordinary
JSON field names. The PNG report records a functional render, not a snapshot
baseline. See the updated [specification](../../2026-12-12-penpot.md).

- `get-file-board.json`: persisted 128×96 blue board, revision 1.
- `get-file-pat.json`: same file through token-only RPC after enabling access tokens.
- `export-session.json`: successful headless WASM export with a synthetic session.
- `export-pat-refusal.json`: same request with PAT header only; actual HTTP 400.
- `png-report.json`: downloaded native output signature, dimensions, length and hash.

Pinned upstream source: `4651a5962ffe83925d775d1b80af4e702e9fab81`. Backend
image ID: `sha256:0a851b670861bc58386c352bfa3b951af3b55842510951cb44a2c8019f7e5291`.
Exporter image ID: `sha256:0f9594701fbdf085a1c143baf3660ff0c17db864201b4c2a7657651a29a5fe75`.
Hosted compatibility and PAT-only export remain unverified/unsupported by this probe.
