# Scene content insets

- **Status:** Active
- **Date:** 2026-12-12
- **Related:** #106

A design adapter needs the renderer-resolved content rectangle, including its
caption strip. Scalar padding alone cannot place children at their rendered
positions. Add top/right/bottom/left content insets in renderer units to layout
intent, using the renderer's existing per-region spacing calculation. Preserve
explicit zero and themed dimensions without changing SVG output.

Bounds remain authoritative for static fallbacks. Insets describe the content
rectangle before kind-specific strips, dots or dividers; they do not erase the
fallback notes. Collapsed regions expose zero insets. Schema v1 accepts legacy
layout objects without insets and strictly validates present inset objects.
New scene documents always include them. No new dependency or budget change.
