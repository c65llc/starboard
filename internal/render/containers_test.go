// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package render

import (
	"strconv"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/c65llc/starboard/internal/registry"
)

// boxesOf draws s on a phone and returns its boxes by path, and its root.
func boxesOf(t *testing.T, s *registry.Screen) (map[string]Box, Box, string) {
	t.Helper()
	svg, root, got := WireframeBoxes(s, "phone", formFactor(t, "phone"), NeutralStyle())
	out := map[string]Box{}
	for _, b := range got {
		out[b.Path] = b
	}
	return out, root, string(svg)
}

func screenOf(layout ...*registry.Region) *registry.Screen {
	return &registry.Screen{ID: "a.b", Title: "T", Presentation: "root", Layout: layout}
}

func TestContainerAxes(t *testing.T) {
	want := map[string]string{
		"column": "column", "section": "column", "card": "column", "sidebar": "column", "scroll": "column",
		"overlay": "column", "accordion": "column", "disclosure": "column", "popover": "column",
		"row": "row", "bar": "row", "footer": "row", "split": "row", "carousel": "row", "tab-group": "row",
		"grid": "grid", "wrap": "grid",
	}
	for kind := range registry.Containers {
		assert.Equal(t, want[kind], axis(kind), kind)
	}
	for kind := range registry.Kinds {
		if !registry.Containers[kind] {
			assert.Empty(t, axis(kind), kind)
		}
	}
}

func TestFooterPinsAboveTabs(t *testing.T) {
	tabs := &registry.Region{Name: "tabs", Kind: "tabs", Items: []registry.NavItem{{Label: "A"}}}
	b, root, _ := boxesOf(t, screenOf(leaf("x", "text", "X"), box("foot", "footer", leaf("pay", "action", "Pay")), tabs))
	assert.InDelta(t, root.Y+root.H, b["layout[2]"].Y+b["layout[2]"].H, eps, "tabs at the bottom")
	assert.InDelta(t, b["layout[2]"].Y-NeutralStyle().Gap, b["layout[1]"].Y+b["layout[1]"].H, eps, "the footer just above")
	assert.InDelta(t, 48, b["layout[1]"].H, eps)

	// Without tabs, the footer is the bottom.
	b, root, _ = boxesOf(t, screenOf(leaf("x", "text", "X"), box("foot", "footer")))
	assert.InDelta(t, root.Y+root.H, b["layout[1]"].Y+b["layout[1]"].H, eps)

	// Not last: it stacks like a bar.
	b, _, _ = boxesOf(t, screenOf(box("foot", "footer"), leaf("x", "text", "X")))
	assert.Less(t, b["layout[0]"].Y, b["layout[1]"].Y)
}

func TestGridAndWrapLines(t *testing.T) {
	cells := []*registry.Region{leaf("a", "card", ""), leaf("b", "card", ""), leaf("c", "card", ""), leaf("d", "card", ""), leaf("e", "card", "")}
	g := box("g", "grid", cells...)
	g.Columns = 3
	b, _, _ := boxesOf(t, screenOf(g))
	c := func(i int) Box { return b["layout[0].children["+strconv.Itoa(i)+"]"] }
	assert.InDelta(t, c(0).W, c(1).W, eps)
	assert.InDelta(t, c(0).Y, c(2).Y, eps, "three to a line")
	assert.InDelta(t, c(0).X, c(3).X, eps, "the fourth starts the next line")
	assert.Greater(t, c(3).Y, c(0).Y)
	assert.InDelta(t, b["layout[0]"].Y+b["layout[0]"].H, c(4).Y+c(4).H+NeutralStyle().Pad, eps, "as tall as its lines")

	// Unset columns: two.
	b, _, _ = boxesOf(t, screenOf(box("g", "grid", cells[:3]...)))
	assert.InDelta(t, b["layout[0].children[0]"].X, b["layout[0].children[2]"].X, eps)

	// A wrap sizes each child to its label and wraps when the next does not fit.
	chips := make([]*registry.Region, 8)
	for i := range chips {
		chips[i] = leaf("chip-"+strconv.Itoa(i), "action", "Chip")
	}
	b, _, _ = boxesOf(t, screenOf(box("w", "wrap", chips...)))
	first, second := b["layout[0].children[0]"], b["layout[0].children[1]"]
	assert.Less(t, first.W, 300.0)
	assert.InDelta(t, first.Y, second.Y, eps)
	last := b["layout[0].children[7]"]
	assert.Greater(t, last.Y, first.Y, "wrapped onto a later line")
	assert.InDelta(t, b["layout[0]"].Y+b["layout[0]"].H, last.Y+last.H+NeutralStyle().Pad, eps)
}

func TestSidebarDividerAndPopoverWidths(t *testing.T) {
	b, _, svg := boxesOf(t, screenOf(
		box("r", "row", box("side", "sidebar", leaf("s", "field", "Search")), leaf("rule", "divider", ""), leaf("main", "text", "Main")),
		box("pop", "popover", leaf("f", "field", "Filter")),
	))
	row := b["layout[0]"]
	assert.InDelta(t, (row.W-2*NeutralStyle().Pad-2*NeutralStyle().Gap)/3, b["layout[0].children[0]"].W, eps, "a third of a phone's row")
	assert.InDelta(t, dividerT, b["layout[0].children[1]"].W, eps, "a thin upright rule")
	assert.Contains(t, svg, `class="rule" d="M`)
	assert.InDelta(t, popoverW, b["layout[1]"].W, eps)
	assert.Contains(t, svg, `class="pointer"`)
	assert.Contains(t, svg, `class="shadow"`)

	// On a wide layout the sidebar stops at sidebarW.
	_, _, got := WireframeBoxes(screenOf(box("r", "row", box("side", "sidebar"), leaf("main", "text", "Main"))), "desktop", formFactor(t, "desktop"), NeutralStyle())
	for _, x := range got {
		if x.Path == "layout[0].children[0]" {
			assert.InDelta(t, sidebarW, x.W, eps)
		}
	}
}

func TestCollapsedChildrenAreTheirStrips(t *testing.T) {
	people := box("people", "list")
	people.Label = "People"
	b, _, svg := boxesOf(t, screenOf(
		box("tg", "tab-group", box("overview", "column", leaf("dates", "text", "Dates")), people),
		box("acc", "accordion", box("open", "section", leaf("answer", "text", "A")), box("closed", "section", leaf("hidden", "text", "H"))),
	))
	tab := b["layout[0].children[1]"]
	assert.True(t, tab.Shown)
	assert.InDelta(t, stripH, tab.H, eps, "an unselected tab is its box")
	panel := b["layout[0].children[0]"]
	assert.Greater(t, panel.Y, tab.Y, "the first child is the open panel below the strip")
	assert.True(t, b["layout[0].children[0].children[0]"].Shown)
	assert.False(t, b["layout[0].children[1].children"].Shown)

	closed := b["layout[1].children[1]"]
	assert.InDelta(t, stripH, closed.H, eps)
	assert.False(t, b["layout[1].children[1].children[0]"].Shown, "a closed section's contents are not drawn")
	assert.True(t, b["layout[1].children[0].children[0]"].Shown)
	assert.Contains(t, svg, ">▸ closed<")
	assert.Contains(t, svg, ">People<")
}

func TestScrollAndCarouselClipWithoutTheMarker(t *testing.T) {
	long := make([]*registry.Region, 12)
	for i := range long {
		long[i] = leaf("row-"+strconv.Itoa(i), "card", "")
	}
	s := screenOf(box("sc", "scroll", long...), box("car", "carousel", leaf("one", "card", ""), leaf("two", "card", ""), leaf("three", "card", "")))
	b, _, svg := boxesOf(t, s)
	assert.NotContains(t, svg, marker, "a scroll area's hidden rows are its design, not an overflow")
	assert.Contains(t, svg, `clip-path="url(#sb-clip-1)"`)
	assert.Contains(t, svg, `clip-path="url(#sb-clip-2)"`)
	assert.Contains(t, svg, `class="thumb"`)
	assert.False(t, b["layout[0].children[11]"].Shown)
	sc := b["layout[0]"]
	for _, c := range []string{"layout[1].children[1]"} {
		assert.True(t, b[c].Shown, "the next slide peeks in")
		assert.LessOrEqual(t, b[c].X+b[c].W, b["layout[1]"].X+b["layout[1]"].W)
	}
	assert.False(t, b["layout[1].children[2]"].Shown)
	assert.Equal(t, 3, strings.Count(svg, `class="dot"`))
	assert.True(t, sc.Shown)
	assertWellFormed(t, []byte(svg))
}

func TestOverlayLayersOverTheFirst(t *testing.T) {
	b, _, _ := boxesOf(t, screenOf(box("hero", "overlay", leaf("photo", "media", ""), leaf("caption", "header", "Caption"))))
	photo, caption := b["layout[0].children[0]"], b["layout[0].children[1]"]
	assert.Greater(t, caption.Y, photo.Y)
	assert.Less(t, caption.Y+caption.H, photo.Y+photo.H+eps, "drawn over the photo, at its foot")
	assert.Greater(t, caption.X, photo.X)
}

func TestCardWithChildren(t *testing.T) {
	plain, withKids := leaf("c", "card", "C"), box("c", "card", leaf("x", "text", ""), leaf("y", "action", ""))
	st := NeutralStyle()
	assert.InDelta(t, cardH, st.natural(plain, 300), eps)
	assert.InDelta(t, st.Caption+24+st.Gap+40+st.Pad, st.natural(withKids, 300), eps)
	assert.True(t, isCaptioned(withKids))
	assert.False(t, isCaptioned(plain))
}

func TestNaturalOfNewKinds(t *testing.T) {
	st := NeutralStyle()
	for _, kind := range []string{"grid", "wrap", "sidebar", "scroll", "disclosure", "popover", "overlay", "tab-group", "accordion"} {
		assert.InDelta(t, st.minHeight(), st.natural(box("x", kind), 300), eps, kind)
	}
	assert.InDelta(t, st.Caption+cardH+dotsH+st.Pad, st.natural(box("x", "carousel"), 300), eps)
	assert.InDelta(t, st.Caption+24+dotsH+st.Pad, st.natural(box("x", "carousel", leaf("a", "text", "")), 300), eps)
	assert.InDelta(t, 0, st.natural(leaf("x", "spacer", ""), 300), eps)
	assert.InDelta(t, dividerT, st.natural(leaf("x", "divider", ""), 300), eps)
	assert.InDelta(t, st.Caption+stripH+st.Gap+24+st.Pad, st.natural(box("x", "tab-group", leaf("a", "text", ""), leaf("b", "text", "")), 300), eps)
	assert.InDelta(t, st.Caption+24+2*(st.Gap+stripH)+st.Pad, st.natural(box("x", "accordion", leaf("a", "text", ""), leaf("b", "text", ""), leaf("c", "text", "")), 300), eps)
	// A wrap is as tall as the lines its width makes.
	chips := []*registry.Region{leaf("a", "action", "Label"), leaf("b", "action", "Label")}
	require.Less(t, st.natural(box("w", "wrap", chips...), 600), st.natural(box("w", "wrap", chips...), 80))
	// Slides: a lone slide is the whole width; with a width, its own.
	assert.InDelta(t, 100, slideWidth(leaf("a", "card", ""), 100, 1), eps)
	assert.InDelta(t, 80, slideWidth(leaf("a", "card", ""), 100, 2), eps)
	assert.InDelta(t, 50, slideWidth(&registry.Region{Width: registry.Width{Num: 1, Den: 2}}, 100, 2), eps)
	assert.InDelta(t, 30, slideWidth(&registry.Region{Width: registry.Width{Px: 30}}, 100, 2), eps)
	assert.InDelta(t, 30, st.chipWidth(&registry.Region{Width: registry.Width{Px: 30}}, 100), eps)
	assert.InDelta(t, 50, st.chipWidth(&registry.Region{Width: registry.Width{Num: 1, Den: 2}}, 100), eps)
}
