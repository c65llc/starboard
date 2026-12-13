// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package scene_test

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/c65llc/starboard/internal/registry"
	"github.com/c65llc/starboard/internal/render"
	"github.com/c65llc/starboard/internal/scene"
)

func TestLayoutIntentCoversEveryRegionKind(t *testing.T) {
	modes := map[string]string{
		"column": "vertical", "section": "vertical", "card": "vertical", "sidebar": "vertical",
		"disclosure": "vertical", "popover": "vertical", "scroll": "vertical", "accordion": "vertical",
		"row": "horizontal", "bar": "horizontal", "footer": "horizontal", "split": "horizontal",
		"carousel": "horizontal", "tab-group": "horizontal", "wrap": "horizontal", "grid": "grid",
		"overlay": "none", "freeform": "none", "spacer": "none", "divider": "none",
		"tabs": "none", "nav": "none", "menu": "none", "header": "none", "text": "none",
		"list": "none", "media": "none", "map": "none", "banner": "none", "form": "none",
		"field": "none", "action": "none", "primary-action": "none",
	}
	require.Len(t, modes, len(registry.Kinds), "a new kind needs an explicit scene mapping")
	for kind := range registry.Kinds {
		t.Run(kind, func(t *testing.T) {
			expected, ok := modes[kind]
			require.True(t, ok)
			got := scene.LayoutFor(registry.Region{Kind: kind}, render.NeutralStyle())
			assert.Equal(t, expected, got.Mode)
			assert.Equal(t, kind == "wrap", got.Wrap)
			assert.Equal(t, kind == "scroll" || kind == "carousel" || kind == "freeform", got.Clip)
		})
	}
}

func TestPreviewKindsExplainTheirDesignToolFallback(t *testing.T) {
	for _, kind := range []string{"scroll", "carousel", "freeform", "overlay", "popover", "tab-group", "accordion", "disclosure", "split", "list", "form", "tabs", "nav", "menu"} {
		got := scene.LayoutFor(registry.Region{Kind: kind}, render.NeutralStyle())
		assert.NotEmpty(t, got.Note, kind)
	}
	got := scene.LayoutFor(registry.Region{Kind: "future-kind"}, render.NeutralStyle())
	assert.Equal(t, "none", got.Mode)
	assert.Contains(t, got.Note, "future-kind")
}

func TestLayoutIntentResolvesSpacingAndPreservesZeroOverrides(t *testing.T) {
	st := render.NeutralStyle()
	st.Gap = 18
	st.Pad = 9
	defaults := scene.LayoutFor(registry.Region{Kind: "grid"}, st)
	assert.Equal(t, 18.0, defaults.Gap)
	assert.Equal(t, 9.0, defaults.Padding)
	assert.Equal(t, registry.DefaultColumns, defaults.Columns)
	assert.Equal(t, "stretch", defaults.Align)
	assert.Equal(t, "", defaults.Justify)
	zero := 0
	got := scene.LayoutFor(registry.Region{Kind: "grid", Columns: 3, Layout: registry.Layout{Padding: &zero, Gap: &zero, Align: "center", Justify: "space-between"}}, st)
	assert.Equal(t, 0.0, got.Padding)
	assert.Equal(t, 0.0, got.Gap)
	assert.Equal(t, 3, got.Columns)
	assert.Equal(t, "center", got.Align)
	assert.Equal(t, "space-between", got.Justify)
	assert.Equal(t, 9.0, st.Pad, "export does not mutate the renderer style")
	assert.Zero(t, scene.LayoutFor(registry.Region{Kind: "row"}, st).Columns)
}

func TestWidthIntentKeepsExplicitPixelsAndParentFractions(t *testing.T) {
	tests := []struct {
		width registry.Width
		mode  string
		value float64
	}{
		{registry.Width{}, "auto", 0}, {registry.Width{Px: 240}, "fixed", 240},
		{registry.Width{Num: 1, Den: 3}, "fraction", 1.0 / 3}, {registry.Width{Num: 2, Den: 3}, "fraction", 2.0 / 3},
	}
	for _, tt := range tests {
		got := scene.LayoutFor(registry.Region{Kind: "card", Width: tt.width}, render.NeutralStyle())
		assert.Equal(t, tt.mode, got.Width.Mode)
		assert.Equal(t, tt.value, got.Width.Value)
	}
}

func TestFractionIntentMatchesMixedRowGeometryRatherThanGrowWeights(t *testing.T) {
	st := render.NeutralStyle()
	for _, middle := range []registry.Width{{Num: 1, Den: 3}, {Px: 60}} {
		row := registry.Region{Kind: "row", Children: []*registry.Region{
			{Kind: "card", Width: registry.Width{Num: 1, Den: 3}},
			{Kind: "card", Width: middle}, {Kind: "card"},
		}}
		_, _, boxes := render.WidgetBoxes(&registry.Widget{ID: "mixed", Layout: []*registry.Region{&row}}, render.WidgetWidth, st)
		require.Len(t, boxes, 4)
		available := boxes[0].W - 2*st.Pad - 2*st.Gap
		first := scene.LayoutFor(*row.Children[0], st).Width
		require.Equal(t, "fraction", first.Mode, "fractional widths are parent-relative, not normalized grow weights")
		assert.InDelta(t, available*first.Value, boxes[1].W, 0.001)
		assert.InDelta(t, available-boxes[1].W-boxes[2].W, boxes[3].W, 0.001, "auto children share the remainder after fractions and fixed widths")
	}
}

func TestLayoutIntentShouldPreserveRendererFreeformClipping(t *testing.T) {
	freeform := registry.Region{Kind: "freeform", Children: []*registry.Region{
		{Kind: "card", Name: "outside", Position: &registry.Position{X: 5000, Y: 0, Width: 50}},
	}}
	style := render.NeutralStyle()
	_, _, boxes := render.WidgetBoxes(&registry.Widget{ID: "clipped", Layout: []*registry.Region{&freeform}}, render.WidgetWidth, style)
	require.Len(t, boxes, 2)
	assert.False(t, boxes[1].Shown, "the renderer clips positioned content outside the freeform interior")
	intent := scene.LayoutFor(freeform, style)
	assert.Equal(t, "none", intent.Mode, "positioned children keep their resolved absolute layout")
	assert.True(t, intent.Clip, "an adapter must preserve the renderer's freeform clipping")
}

func TestLayoutIntentShouldDistinguishOmittedFromStartJustification(t *testing.T) {
	for _, kind := range []string{"action", "primary-action", "card"} {
		t.Run(kind, func(t *testing.T) {
			row := registry.Region{Kind: "row", Children: []*registry.Region{
				{Kind: kind, Label: "One"}, {Kind: kind, Label: "Two"},
			}}
			style := render.NeutralStyle()
			widget := &registry.Widget{ID: "sizing", Layout: []*registry.Region{&row}}
			_, _, omitted := render.WidgetBoxes(widget, render.WidgetWidth, style)
			require.Len(t, omitted, 3)
			defaultIntent := scene.LayoutFor(row, style)
			row.Layout.Justify = "start"
			_, _, explicit := render.WidgetBoxes(widget, render.WidgetWidth, style)
			require.Len(t, explicit, 3)
			assert.Greater(t, omitted[1].W, explicit[1].W, "omitted justification shares the row; explicit start hugs leaf content")
			assert.Equal(t, "", defaultIntent.Justify, "an adapter must retain the omitted sizing behavior")
			assert.Equal(t, "start", scene.LayoutFor(row, style).Justify)
		})
	}
}

func TestContentInsetsMatchRendererChildOffsets(t *testing.T) {
	for _, kind := range []string{"column", "row", "grid"} {
		for _, themed := range []bool{false, true} {
			for _, padding := range []*int{nil, new(int), func() *int { n := 12; return &n }()} {
				st := render.NeutralStyle()
				if themed {
					st.Pad = 11
					st.Caption = 29
					st.Gap = 17
				}
				region := registry.Region{Kind: kind, Columns: 2, Layout: registry.Layout{Padding: padding}, Children: []*registry.Region{{Kind: "text", Name: "first"}, {Kind: "text", Name: "second"}, {Kind: "text", Name: "third"}, {Kind: "text", Name: "fourth"}}}
				_, _, boxes := render.WidgetBoxes(&registry.Widget{ID: "insets", Layout: []*registry.Region{&region}}, render.WidgetWidth, st)
				require.Len(t, boxes, 5)
				got := scene.LayoutFor(region, st).Insets
				wantPad, wantTop := st.Pad, st.Caption
				if padding != nil {
					wantPad = float64(*padding)
					wantTop += wantPad
				}
				assert.Equal(t, wantPad, got.Left)
				assert.Equal(t, wantPad, got.Right)
				assert.Equal(t, wantPad, got.Bottom)
				assert.Equal(t, wantTop, got.Top)
				assert.InDelta(t, boxes[1].X-boxes[0].X, got.Left, 0.001, kind)
				assert.InDelta(t, boxes[1].Y-boxes[0].Y, got.Top, 0.001, kind)
				assert.InDelta(t, boxes[0].X+boxes[0].W-(boxes[4].X+boxes[4].W), got.Right, 0.001, kind)
				assert.InDelta(t, boxes[0].Y+boxes[0].H-(boxes[4].Y+boxes[4].H), got.Bottom, 0.001, kind)
			}
		}
	}
}
