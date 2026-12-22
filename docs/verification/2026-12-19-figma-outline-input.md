# Figma selection outline transport verification

- **Related:** #109, #107
- **Status:** Offline input model

The failing-first tests expected a versioned outline input boundary that did not
exist. The bounded parser now decodes frame, component, instance and group roots,
retains known Starboard region markers, authored raw properties and native text,
layout, bindings, sizing, positioning, geometry and reaction data. It rejects
unsupported versions, malformed or non-UTF-8 JSON, duplicate node IDs and object
keys (including aliases of typed fields), unknown transport fields, invalid
source markers, contradictory authored metadata and inputs exceeding stated
size, depth or node limits. Authored property map keys remain case-sensitive.
A later test first failed on absent advanced layout properties; the same parser
now retains even/around alignment, overlapping item spacing, grid spacing and
reaction metadata for the planner's review findings.

`go test ./internal/figma -count=1 -coverprofile=...` passes with 100% statement
coverage, including the existing Figma source parser. `go vet ./internal/figma`
and the configured `golangci-lint run ./internal/figma/...` pass with zero issues.
No network, credentials, project writes or new dependencies were used.

Structural proposal, target `core.Edit`, CLI/MCP actions, REST node projection,
actual plugin selection export and drawing round-trip remain subsequent layers.

## Automated review correction

The initial structural validation counted scene nodes after the tree had been
decoded. The node budget is now enforced while streaming the input, ahead of
tree allocation. A failing-first regression establishes that this limit takes
precedence during preliminary validation. A companion test confirms that
ordinary authored metadata does not count as scene nodes. The Figma package
race tests, 100% statement coverage, vet and golangci-lint all pass.

The follow-up review regression exercises Unicode case aliases recognized by
Go's JSON decoder, duplicate root and bounds fields, case-sensitive bound
variable maps and rejection of unrelated Unicode field names. The streaming
pass now uses Unicode simple-fold equivalence for typed fields; focused race
coverage, vet and lint pass.

## Offline projection

The planner's failing-first tests cover authored region names, kinds, interactions
and widget metadata, preserving the original JSON types while keeping expanded
widget drawings out of the proposed tree. Hand-built frame fixtures map column,
row, wrap, grid, freeform, text and accent-bound action layouts. New region
names are deterministic and avoid reserved authored names, all new regions are
proposed, and unsupported layers, sizing, spacing and bindings receive ordered
review findings. The hand-built fixture passes the actual registry parser.

A further failing test verified that a selection with no importable regions
must be refused before it can propose a replacement. Conflicting authored
screen identities and duplicate authored region names are also refused.
Tests pass with 100% statement coverage in the Figma package, including the
projection, and vet and golangci-lint report no issues.

Core target-specific edit validation, CLI/MCP integration, full project lint
and actual plugin round-trip remain to be verified in subsequent layers.

The automated review identified retained list-item template names missing from
name reservation. The failing-first regression reproduced duplicate `price`
and `entry` regions when new native siblings were inferred. The prepass now
reserves each retained item's named region, nested children and nested item
before inference, while skipping the expanded static list drawing. Duplicate
and malformed retained identities are refused. The corrected proposal passes
the actual registry parser, and the Figma race suite has 100% statement
coverage, with passing vet and lint.
