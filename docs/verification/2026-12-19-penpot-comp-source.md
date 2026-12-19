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
