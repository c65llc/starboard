# Flow editor and flow sections

- **Status:** Accepted
- **Date:** 2026-12-23
- **Related:** ../adr/2026-12-23-flow-path-language.md, ../reference/flow-files.md

## Problem

A flow was free Markdown holding a Mermaid flowchart. People edited both as
text beside a picture that only followed, node names such as `A` and `B`
meant nothing, and the same path was written again in the steps.

## Design

1. **Four sections.** Front matter, description, path and steps, with a `---`
   line between them. Each has its own editor, and none shows its syntax.
2. **A path language.** Places and the moves that leave them, in terms of
   screens and regions only. It holds no positions: the picture arranges
   itself. Nothing in it, or in the app, mentions how it is drawn.
3. **A canvas.** Drag a screen from the list onto the canvas, onto a line or
   onto a card; drag a region's dot to another card, or to empty space;
   drag a card onto a line to put it there. Everything can be done from the
   keyboard and the inspector too.
4. **Structured steps.** A row for each step: where it happens, what the
   person does, and what happens otherwise. Rows reorder by dragging or
   from the keyboard.
5. **A WYSIWYG description**, using SprigEdit, that completes `@` references.
6. **Visual or Source.** One switch shows the whole file as text, for what
   the editors do not cover.
7. **Pictures for reviewers.** `starboard generate` draws each flow to an SVG
   and lists them in `generated/flows.md`, since GitHub shows a path as text.

Core owns the grammar. The app sends `setFlowPath`, `setFlowSteps` and
`setFlowDescription`, so the command line, agents and the app write the same
text.

## Older flows

They are still read, checked and walked through. `starboard migrate flows`,
or Convert in the app, rewrites them; `flow-format-old` says which ones are
left. A diagram that a path cannot hold whole is refused with a reason, never
converted in part.
