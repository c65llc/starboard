# Design scene export

- **Status:** Active
- **Related:** #106; consumed by #107, #109 and #119

## Contract

`core.Scene(files, screenID, formFactor, theme)` and
`core.WidgetScene(files, widgetID, theme)` return a versioned, neutral design
document. A document identifies its screen/form factor or widget, title and area,
contains the renderer's full dimensions and root box, and retains authored region
order and source paths. Every region carries name, kind, label, navigation,
requires/status, bounds/visibility, layout intent and resolved paint.

Geometry comes from the same renderer pass as the SVG, including clipping,
presentation chrome and widget geometry. The exporter does not approximate layout
again. Widget instances retain their widget ID and instance overrides rather than
embedding a second copy of the shared definition. Referenced widget definitions
can be exported separately. Hidden regions remain identifiable with `shown: false`.

## Layout mappings

- Column/section/card/sidebar/disclosure/popover: vertical layout.
- Row/bar/footer/split: horizontal layout; split keeps its divider note.
- Wrap: horizontal layout with wrapping; grid: grid with resolved columns.
- Freeform: no auto layout; explicit positions and resolved bounds.
- Scroll: vertical layout, clipped viewport and scrolling annotation.
- Carousel: horizontal clipped preview, with a carousel annotation.
- Overlay: resolved absolute placement, with an overlay annotation.
- Tab-group/accordion: resolved visible state and an annotation naming the
  inactive/collapsed content; no invented interactive behavior.
- List: preserve its authored item template, first drawn item bounds and repeated
  preview semantics. Navigation items retain their labels and links.
- Header/text/media/map/banner/form/field/action/primary-action/menu/tabs/nav,
  spacer and divider: explicit leaf/navigation mapping or stated annotation.

Padding, gap, alignment, justification, columns and width intent (fixed,
parent-relative fraction or parent-controlled auto) are explicit. An omitted width is not falsely
labelled hug: the renderer may stretch it according to its parent and kind.
Fractions multiply the parent
available width before auto children divide the remainder; they are not
normalized grow weights. Resolved geometry stays authoritative, including caption strips and static
previews that design-tool auto layout cannot reproduce by itself. All current kinds must be covered by a shared tested
mapping table; adding a kind without a mapping fails tests.

## Paint and tokens

First extract a shared renderer paint decision so the SVG and scene cannot drift.
Paint includes fill, outline, label/name inks, font, text size and radius. Neutral
projects carry the existing neutral palette and no token names. Valid theme roles
retain their canonical Airframe token names, including default role mappings and
inherited regional styles. Derived finishes retain their resolved value and name
their source tokens; they must not pretend a mixed colour is a direct variable
binding. Proposed outlines and lock/name annotations remain separate semantics.
Documents carry the actual resolved `modes`, including base fallback for stale
choices. Document `bindings.surface` identifies its background token. Region
`bindings` keys address `paint.surface`, `paint.fill`, `paint.stroke`,
`paint.label`, `paint.name`, `paint.font`, `paint.textSize`, `paint.nameSize`,
`paint.radius`, `layout.gap` and `layout.padding`. Each binding has sorted,
unique `sources` and a `direct` flag. Direct bindings have one usable paint-role
source. Derived finishes and transformed/clamped fonts or lengths retain their
resolved value and provenance. Neutral/unusable contracts emit empty maps;
ignored raw style picks are not exported as bindings.

Grey-box annotations are optional presentation data, hidden by default in design
tools; authored names and navigation metadata are always retained.

## Delivery and verification

Expose the versioned JSON Schema from `internal/schema`, both calls through the
WASM/client/VS Code facade, the read-only MCP tool `starboard_scene_get`, and
`starboard export scene [--screen ID] [--form-factor F] [--out DIR]`. Export order
and JSON bytes are deterministic; output paths must never derive unchecked path
segments from IDs. Preserve existing render/error contracts and offline lint.

Tests compare exported bounds with render geometry for every example/form factor,
exercise every kind/fallback and neutral/themed/regional/widget behavior, and cover
CLI determinism, schema validation and both bridges. No Figma runtime or plugin
node-writing is claimed by this foundation; those belong to #107.
