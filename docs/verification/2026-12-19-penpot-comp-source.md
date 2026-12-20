# Penpot board source verification

- **Related:** #114
- **Status:** Offline identity layer

The source contract follows the workspace link produced by Penpot's
[Copy board link action](https://help.penpot.app/user-guide/designing/layers/).
It requires the exact configured instance and file, page and board UUIDs.
Optional team IDs and supported workspace presentation parameters are tolerated.
Malformed paths, unknown or repeated query parameters, credentials and
mismatched instances receive fixed corrective messages.

The public parser tests failed before the implementation existed. An additional
host and port normalization test exposed inconsistent origin comparison before
correction. Focused race tests cover 100% of statements, and the package passes
vet and golangci-lint. All fixtures use invented identifiers and perform no
network requests.

Registry integration, capture protection, provider transport, revision
freshness, rendering and a real local board round trip remain to be verified.
Hosted-service probes remain deferred under the compatibility specification.

## Registry and capture boundary

Penpot's configured instance and authored board source are retained through
registry parsing, formatting, shared core edits and browser property authoring.
The same form-factor map still supplies the offline committed image path to
comp consumers. A frame may have either Figma or Penpot metadata. The offline
rule rejects mismatched origins and invalid links without echoing credentials.

Failing-first regressions exposed loss of Penpot metadata in the editor and
runtime captures overwriting a provider PNG through a directory alias. The
shared capture guard now protects both providers before writing the capture
plan, and local-comp updates leave their provider-owned factors alone.

Focused registry, config, schema, core, lint and CLI tests and browser property
unit tests passed. The full gate and actual provider transport are still pending
for this layer.

### Current Penpot routing

The disposable local Penpot 2.20.0 editor uses query-string routing with
`screen=workspace`, as confirmed by its actual workspace address and the
[pinned upstream router](https://github.com/penpot/penpot/blob/2.20.0/frontend/src/app/main/router.cljs).
The generic Copy link action copies the current address, which may omit the
board identity. A local `get-file` response supplied the saved board ID and
revision (3). The parser accepts the current query route and the earlier hash
route, requires a board ID in either, and refuses mixed routes and duplicate
parameters. The current route regression failed before this correction. Opening the current
route with the real saved board ID selected the 250 × 210 test board in the
actual editor. The complete Penpot parser race suite passed at 100% statement
coverage, and all affected Go packages passed lint.

### Cross-provider pull destination protection

Automated review identified that a Figma-only pull could overwrite a
Penpot-owned PNG when the two provider entries named the same file or an
aliased directory. Failing-first CLI regressions reproduce exact and physical
collisions and an invalid destination parent before provider construction.
The pull preflight now checks Penpot-owned paths alongside all Figma-managed
destinations, even for a single selected screen. An independent Penpot
destination remains untouched while a Figma pull proceeds. The focused race
suite also verifies existing same-provider canonical sharing.
