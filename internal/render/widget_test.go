// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package render

import (
	"encoding/xml"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/c65llc/starboard/internal/registry"
)

// svgSize is the width and height attributes of an SVG document's root.
func svgSize(t *testing.T, svg []byte) (string, string) {
	t.Helper()
	var root struct {
		Width  string `xml:"width,attr"`
		Height string `xml:"height,attr"`
	}
	require.NoError(t, xml.Unmarshal(svg, &root))
	return root.Width, root.Height
}

func TestWidgetIsItsRootAtItsNaturalHeight(t *testing.T) {
	card := &registry.Region{Name: "card", Kind: "card", Children: []*registry.Region{
		leaf("name", "header", "Plan name"),
		leaf("choose", "primary-action", "Choose plan"),
	}}
	w := &registry.Widget{ID: "price-card", Title: "Price card", Layout: []*registry.Region{card}}
	st := NeutralStyle()
	got := Widget(w, WidgetWidth, st)

	width, height := svgSize(t, got)
	assert.Equal(t, num(WidgetWidth+2*widgetMargin), width)
	assert.Equal(t, num(st.natural(card, WidgetWidth)+2*widgetMargin), height)
	assert.Contains(t, string(got), "<title>Price card — widget</title>")
	assert.Contains(t, string(got), ">Plan name</text>")
	assert.Contains(t, string(got), ">Choose plan</text>")
	assert.NotContains(t, string(got), `class="frame"`, "no device frame")
	assert.NotContains(t, string(got), "clip-path", "nothing is clipped")
	assert.Equal(t, string(got), string(Widget(w, WidgetWidth, st)), "byte-stable")
}

func TestWidgetWithoutRootOrHeightKeepsTheLeastHeight(t *testing.T) {
	st := NeutralStyle()
	least := num(st.minHeight() + 2*widgetMargin)

	_, h := svgSize(t, Widget(&registry.Widget{ID: "empty"}, 100, st))
	assert.Equal(t, least, h)

	spacer := &registry.Widget{ID: "gap", Layout: []*registry.Region{{Name: "gap", Kind: "spacer"}}}
	got := Widget(spacer, 100, st)
	_, h = svgSize(t, got)
	assert.Equal(t, least, h)
	assert.Contains(t, string(got), "<title>gap — widget</title>", "the ID stands in for a missing title")
}
