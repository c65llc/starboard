# Neutral scene geometry and token provenance

- **Status:** Proposed
- **Date:** 2026-12-12
- **Related:** #106; #107; #109; #119
- **Supersedes:** None

## Context

Figma, Penpot and Sketch should consume one core scene contract. Repeating
Starboard's layout, finishes or mode selection in each adapter would drift.
Many rendered values are mixed, contrast-selected, clamped or transformed, so
naming a source token does not mean the final value can bind to it directly.

## Decision

Reuse renderer geometry, resolved paint and actual selected modes. Keep widget
instances as references with overrides. Export only validated token sources;
neutral or unusable contracts yield empty binding maps. A direct paint-role
assignment may bind one source variable. Derived finishes and transformed font
or length values retain resolved values plus sorted source provenance.

Share one parsed contract between rendering and scene metadata. Descendants
reuse validated sources until restyled, including the renderer's parent-style
rule for collapsed previews. Adapters preserve resolved geometry for previews
that their native auto layout cannot reproduce directly.

## Consequences

Adapters can bind literal colors without reconstructing Starboard finishes.
Derived properties remain visually accurate and traceable, with conservative
binding support for fonts and sizes. Schema/host integration and real external
provider validation remain separate delivery layers before #106 closes.
