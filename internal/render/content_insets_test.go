// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package render_test

import (
	"testing"

	"github.com/c65llc/starboard/internal/registry"
	"github.com/c65llc/starboard/internal/render"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestContentInsetsForRegionMatchActualRenderedContent(t *testing.T) {
	padding := 12
	region := registry.Region{Kind: "column", Layout: registry.Layout{Padding: &padding}, Children: []*registry.Region{{Kind: "text"}}}
	style := render.NeutralStyle()
	insets := style.ContentInsetsForRegion(region)
	_, _, boxes := render.WidgetBoxes(&registry.Widget{ID: "content", Layout: []*registry.Region{&region}}, render.WidgetWidth, style)
	require.Len(t, boxes, 2)
	assert.Equal(t, boxes[1].X-boxes[0].X, insets.Left)
	assert.Equal(t, boxes[1].Y-boxes[0].Y, insets.Top)
	assert.Equal(t, boxes[0].X+boxes[0].W-boxes[1].X-boxes[1].W, insets.Right)
	assert.Equal(t, boxes[0].Y+boxes[0].H-boxes[1].Y-boxes[1].H, insets.Bottom)
	assert.Equal(t, render.NeutralStyle(), style)
}
