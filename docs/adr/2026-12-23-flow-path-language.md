# Give flows their own path language

- **Status:** Accepted
- **Date:** 2026-12-23
- **Related:** ../specs/2026-12-23-flow-editor.md

## Context

A flow's path was a Mermaid flowchart. Mermaid can say much that a flow
cannot mean, so an editor could not write back what it read, and the lint
rules could only search it for references. It names nodes, not screens.

## Decision

Write the path in a fenced `starboard-flow` block with one meaning a line:
a place, or a move that leaves it. Split the file into sections with `---`
lines. `internal/flows` parses, prints and converts it, and the app reaches
that code through the WebAssembly bridge instead of having its own.

Keep the fence although the section break already says where the path is:
Markdown viewers and formatters would otherwise join its lines together.

Do not store positions. A stored layout goes stale with every edit made
outside the canvas, and turns a one-word change into a diff nobody reads.

## Consequences

- GitHub shows the path as text, so `starboard generate` draws each flow to an
  SVG, and `generated/flows.md` shows them all.
- Every edit has one canonical form, so diffs show moves.
- Flowcharts with subgraphs, styles or labels that mix a reference with words
  have to be simplified by hand before they convert.
- Two formats are read until older projects have converted.
