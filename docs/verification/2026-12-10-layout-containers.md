# Verification: layout containers, alignment and freeform positioning

- **Date:** 2026-12-10
- **Change:** new region kinds (footer, grid, wrap, split, sidebar, scroll, carousel, overlay, tab-group, accordion, disclosure, popover, freeform, spacer, divider; card with children), the container keys `align`, `justify`, `padding` and `gap`, `columns` on a grid, `position` on a freeform's child, and the `position-outside-freeform` rule
- **Code:** `internal/registry/`, `internal/schema/screens.schema.json`, `internal/format/yaml.go`, `internal/render/render.go`, `internal/lint/lint.go`, `core/core.go`, `web/core/src/types.ts`, `web/app/src/screens/canvas.ts`, `web/app/src/components/Inspector.tsx`

## Verified

| Check | How | Result |
|-------|-----|--------|
| Every new kind parses, takes or refuses children, and is in the schema; `columns`, `align`, `justify`, `padding`, `gap` and `position` are checked and refused where they don't apply | `internal/registry` tests, `internal/schema` tests | pass |
| `position` outside a freeform is reported, also after an edit moves the region out | `internal/registry` tests, `core/edit_test.go`, `docs/rules/position-outside-freeform.md` example test | pass |
| `starboard fmt` writes the new keys in order and position as a leaf | `internal/format` tests, rule example canonical check | pass |
| Each container's axis, pinning (footer above tabs), grid and wrap lines, sidebar and popover widths, collapsed strips, clipping in scroll, carousel and freeform, overlay layering, padding, gap, align and justify in stacks, rows and wraps | `internal/render/containers_test.go` | pass |
| A row measures its children at the widths it draws them at; a clipped container keeps its whole box for layout | `internal/render/containers_test.go` (both failed before the fix) | pass |
| Light, dark and themed renders of four container screens (desktop, tablet, two phone) match the neutral layout, with no neutral colours left; existing goldens unchanged | `internal/render/theme_test.go`, goldens | pass |
| A themed render's widest text still fits a justified bar | `TestThemeExtremesStayValid` | pass |
| core JSON carries the new fields and core.Edit `set` writes them, `position.x` included | `core/edit_test.go` | pass |
| Canvas drop slots for grid and wrap; Inspector Columns, Align, Justify, Padding, Gap and Position fields | `web/app/test/unit/canvas.test.ts`, `inspector.test.ts` | pass |
| Kind reference: each new kind's example is in the docs verbatim with its rendered svg | `TestKindReference` | pass |
| Full gates | `make ci`, `make web-test` | pass |

## Not verified

- Dragging onto grid and wrap slots, and editing the new Inspector fields, in a real browser: covered only by unit tests, not an e2e spec.
- The desktop and VS Code apps with the new kinds; they share the web app's code but were not opened.
- How the new kinds look against a designer's expectations in a design tool: the wireframes were compared by eye with Figma auto layout's behaviour, not with Figma itself.
- The component library groups in the native shell redesign, which will list the new kinds once both land.
