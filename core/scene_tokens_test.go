// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package core

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestSceneReportsResolvedModesAndUsablePaintBindings(t *testing.T) {
	files := withDesign(t, "")
	requested := &Theme{Modes: map[string]string{"appearance": "obsolete", "density": "compact", "unknown": "other"}}
	got, err := Scene(files, "trip.timeline", "phone", requested)
	require.NoError(t, err)
	assert.Equal(t, map[string]string{"appearance": "light", "density": "compact"}, got.Modes)
	assert.Equal(t, SceneTokenBinding{Sources: []string{"surface"}, Direct: true}, got.Bindings["surface"])
	action := got.Regions[2]
	assert.Equal(t, SceneTokenBinding{Sources: []string{"accent"}, Direct: true}, action.Bindings["paint.fill"])
	assert.False(t, action.Bindings["paint.label"].Direct, "contrast-selected ink stays resolved")
	assert.Equal(t, []string{"text-sm"}, action.Bindings["paint.textSize"].Sources)
	got.Modes["appearance"] = "dark"
	assert.Equal(t, "obsolete", requested.Modes["appearance"])
	canonical, err := Scene(files, "trip.timeline", "phone", &Theme{Modes: map[string]string{"appearance": "light", "density": "compact"}})
	require.NoError(t, err)
	assert.Equal(t, canonical.Regions[2].Paint, action.Paint)
}

func TestNeutralOrMissingContractScenesHaveNoBindingsOrModes(t *testing.T) {
	neutral := withDesign(t, "")
	broken := withDesign(t, "")
	broken["brand/design-system/generated/json/tokens.json"] = "invalid contract"
	for _, test := range []struct {
		files Files
		theme *Theme
	}{{neutral, nil}, {broken, &Theme{}}, {trip(t), &Theme{}}} {
		got, err := Scene(test.files, "trip.timeline", "phone", test.theme)
		require.NoError(t, err)
		assert.Empty(t, got.Modes)
		assert.Empty(t, got.Bindings)
		var check func([]SceneRegion)
		check = func(nodes []SceneRegion) {
			for _, node := range nodes {
				assert.Empty(t, node.Bindings)
				check(node.Children)
				if node.Item != nil {
					check([]SceneRegion{*node.Item})
				}
			}
		}
		check(got.Regions)
	}
}

func TestSceneBindingsFollowInheritedPicksAndIgnoreCollapsedChildStyles(t *testing.T) {
	files := withDesign(t, "  tokens:\n    surface: accent\n")
	files[screensFile] = `screens:
  trip.timeline:
    area: trip
    layout:
      - region: panel
        kind: column
        style: {text: accent}
        children:
          - {region: child, kind: card, style: {surface: missing}}
      - region: sections
        kind: accordion
        children:
          - {region: first, kind: text}
          - {region: second, kind: card, style: {surface: surface}}
`
	got, err := Scene(files, "trip.timeline", "phone", &Theme{})
	require.NoError(t, err)
	child := got.Regions[0].Children[0]
	assert.Equal(t, SceneTokenBinding{Sources: []string{"accent"}, Direct: true}, child.Bindings["paint.fill"])
	assert.Equal(t, SceneTokenBinding{Sources: []string{"accent"}, Direct: true}, child.Bindings["paint.label"])
	collapsed := got.Regions[1].Children[1]
	require.True(t, collapsed.IsCollapsed)
	assert.Equal(t, SceneTokenBinding{Sources: []string{"accent", "ink"}}, collapsed.Bindings["paint.fill"])
	assert.NotContains(t, collapsed.Bindings, "layout.padding")
}

func TestWidgetSceneCarriesStandaloneTokenBindings(t *testing.T) {
	files := withDesign(t, "")
	files[screensFile] += `widgets:
  action:
    layout:
      - {region: choose, kind: primary-action}
`
	got, err := WidgetScene(files, "action", dark())
	require.NoError(t, err)
	assert.Equal(t, "dark", got.Modes["appearance"])
	require.Len(t, got.Regions, 1)
	assert.Equal(t, SceneTokenBinding{Sources: []string{"accent"}, Direct: true}, got.Regions[0].Bindings["paint.fill"])
	assert.Equal(t, SceneTokenBinding{Sources: []string{"surface"}, Direct: true}, got.Bindings["surface"])
}
