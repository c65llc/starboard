// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package core

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestRenderWidgetLayoutMatchesSVGAndCanonicalRegionPaths(t *testing.T) {
	f := withDesign(t, "")
	f[screensFile] += widgetScreens[strings.Index(widgetScreens, "widgets:"):]
	for _, theme := range []*Theme{nil, dark()} {
		layout, err := RenderWidgetLayout(f, "price-card", theme)
		require.NoError(t, err)
		svg, err := RenderWidget(f, "price-card", theme)
		require.NoError(t, err)
		assert.Equal(t, svg, layout.SVG)
		assert.Equal(t, layout.Root.W+2*layout.Root.X, layout.Width)
		assert.Equal(t, layout.Root.H+2*layout.Root.Y, layout.Height)
		require.Len(t, layout.Regions, 3)
		assert.Equal(t, "layout[0].children[1]", layout.Regions[2].Path)
		assert.True(t, layout.Regions[2].Shown)
		assert.Contains(t, strings.ToLower(svg), `fill="`+layout.Surface+`"`)
	}
}

func TestRenderWidgetLayoutPreservesActionableErrors(t *testing.T) {
	for _, test := range []struct {
		files Files
		cause error
	}{
		{widgetProject(), ErrUnknownWidget}, {trip(t), ErrUnknownWidget},
		{Files{}, ErrNoProject}, {Files{"starboard.yaml": "{"}, ErrNotLoaded},
	} {
		_, expected := RenderWidget(test.files, "missing", nil)
		require.Error(t, expected)
		_, actual := RenderWidgetLayout(test.files, "missing", nil)
		assert.EqualError(t, actual, expected.Error())
		assert.ErrorIs(t, actual, test.cause)
	}
}

func TestRenderWidgetLayoutExpandsInstancePaths(t *testing.T) {
	f := widgetProject()
	f[screensFile] += `  plan-row:
    title: Plan row
    layout:
      - region: plans
        kind: row
        children:
          - {region: basic, widget: price-card, set: {name: {label: Basic tier}}}
`
	layout, err := RenderWidgetLayout(f, "plan-row", nil)
	require.NoError(t, err)
	require.Len(t, layout.Regions, 4)
	assert.Contains(t, layout.SVG, "Basic tier")
	assert.Equal(t, "layout[0].children[0].children[1]", layout.Regions[3].Path)
	assert.True(t, layout.Regions[3].Shown)
}
