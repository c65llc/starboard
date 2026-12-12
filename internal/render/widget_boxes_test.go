// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package render

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/c65llc/starboard/internal/registry"
)

func TestWidgetBoxesMatchesTheExistingDrawing(t *testing.T) {
	w := &registry.Widget{ID: "toolbar", Title: "Toolbar", Layout: []*registry.Region{{Name: "bar", Kind: "row", Children: []*registry.Region{leaf("title", "header", "Title"), leaf("done", "action", "Done")}}}}
	st := NeutralStyle()
	svg, root, regions := WidgetBoxes(w, WidgetWidth, st)
	assert.Equal(t, string(Widget(w, WidgetWidth, st)), string(svg))
	assert.Equal(t, Box{Path: "layout", X: widgetMargin, Y: widgetMargin, W: WidgetWidth, H: st.natural(w.Root(), WidgetWidth), Axis: "column", Shown: true}, root)
	require.Len(t, regions, 3)
	for i, path := range []string{"layout[0]", "layout[0].children[0]", "layout[0].children[1]"} {
		assert.Equal(t, path, regions[i].Path)
		assert.True(t, regions[i].Shown)
		assert.Greater(t, regions[i].W, float64(0))
		assert.Greater(t, regions[i].H, float64(0))
		assert.GreaterOrEqual(t, regions[i].X, root.X)
		assert.GreaterOrEqual(t, regions[i].Y, root.Y)
		assert.LessOrEqual(t, regions[i].X+regions[i].W, root.X+root.W)
		assert.LessOrEqual(t, regions[i].Y+regions[i].H, root.Y+root.H)
	}
	assert.Equal(t, "row", regions[0].Axis)
	assert.Empty(t, regions[1].Axis)
	width, height := svgSize(t, svg)
	assert.Equal(t, num(root.W+2*root.X), width)
	assert.Equal(t, num(root.H+2*root.Y), height)
}

func TestWidgetBoxesWithoutRootKeepsAnEmptyRegionArray(t *testing.T) {
	svg, root, regions := WidgetBoxes(&registry.Widget{ID: "empty"}, 100, NeutralStyle())
	assert.Equal(t, string(Widget(&registry.Widget{ID: "empty"}, 100, NeutralStyle())), string(svg))
	require.NotNil(t, regions)
	assert.Empty(t, regions)
	assert.Equal(t, float64(100), root.W)
	assert.Equal(t, NeutralStyle().minHeight(), root.H)
}

func TestWidgetBoxesRecordsTheListTemplateOnce(t *testing.T) {
	w := &registry.Widget{ID: "rows", Layout: []*registry.Region{{Name: "rows", Kind: "list", Item: leaf("entry", "text", "Entry"), Empty: &registry.Empty{Label: "Nothing yet"}}}}
	svg, _, regions := WidgetBoxes(w, WidgetWidth, NeutralStyle())
	assert.Equal(t, string(Widget(w, WidgetWidth, NeutralStyle())), string(svg))
	require.Len(t, regions, 2)
	assert.Equal(t, "layout[0].item", regions[1].Path)
	assert.True(t, regions[1].Shown)
}

func TestWidgetBoxesRetainsUndrawnCollapsedDescendants(t *testing.T) {
	w := &registry.Widget{ID: "answers", Layout: []*registry.Region{box("answers", "accordion", box("open", "section", leaf("answer", "text", "A")), box("closed", "section", leaf("hidden", "text", "H")))}}
	_, _, regions := WidgetBoxes(w, WidgetWidth, NeutralStyle())
	require.Len(t, regions, 5)
	assert.True(t, regions[2].Shown)
	assert.Equal(t, "layout[0].children[1].children[0]", regions[4].Path)
	assert.False(t, regions[4].Shown)
}
