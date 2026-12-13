// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package core

import (
	"encoding/json"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/c65llc/starboard/internal/render"
)

func TestSceneMatchesEveryExampleScreenAndFormFactor(t *testing.T) {
	configs, err := filepath.Glob("../examples/*/starboard.yaml")
	require.NoError(t, err)
	require.NotEmpty(t, configs)
	for _, config := range configs {
		files := Files{}
		dir := filepath.Dir(config)
		require.NoError(t, filepath.WalkDir(dir, func(name string, entry fs.DirEntry, err error) error {
			if err != nil || entry.IsDir() {
				return err
			}
			data, err := os.ReadFile(name) //nolint:gosec // static paths discovered under the repository examples
			if err != nil {
				return err
			}
			rel, err := filepath.Rel(dir, name)
			if err != nil {
				return err
			}
			files[filepath.ToSlash(rel)] = string(data)
			return nil
		}))
		model, err := Model(files)
		require.NoError(t, err)
		for _, screen := range model.Screens {
			for _, factor := range screen.FormFactors {
				for _, theme := range []*Theme{nil, {}} {
					t.Run(filepath.Base(dir)+"/"+screen.ID+"/"+factor, func(t *testing.T) {
						expected, err := RenderLayout(files, screen.ID, factor, theme)
						require.NoError(t, err)
						got, err := Scene(files, screen.ID, factor, theme)
						require.NoError(t, err)
						assert.Equal(t, 1, got.Version)
						assert.Equal(t, screen.ID, got.Screen)
						assert.Empty(t, got.Widget)
						assert.Equal(t, factor, got.FormFactor)
						assert.Equal(t, screen.Title, got.Title)
						assert.Equal(t, screen.Area, got.Area)
						assert.Equal(t, screen.Presentation, got.Presentation)
						assert.Equal(t, expected.Width, got.Width)
						assert.Equal(t, expected.Height, got.Height)
						assert.Equal(t, expected.Root, got.Root)
						assert.Equal(t, expected.Surface, got.Surface)
						boxes := map[string]render.Box{}
						for _, box := range expected.Regions {
							boxes[box.Path] = box
						}
						assertSceneBoxes(t, got.Regions, boxes)
						first, err := json.Marshal(got)
						require.NoError(t, err)
						again, err := Scene(files, screen.ID, factor, theme)
						require.NoError(t, err)
						second, err := json.Marshal(again)
						require.NoError(t, err)
						assert.Equal(t, string(first), string(second))
					})
				}
			}
		}
	}
}

func assertSceneBoxes(t *testing.T, nodes []SceneRegion, boxes map[string]render.Box) {
	t.Helper()
	require.NotNil(t, nodes)
	for _, node := range nodes {
		box, ok := boxes[node.Path]
		require.True(t, ok, node.Path)
		assert.Equal(t, box, node.Bounds)
		assertSceneBoxes(t, node.Children, boxes)
		if node.Item != nil {
			assertSceneBoxes(t, []SceneRegion{*node.Item}, boxes)
		}
	}
}

func TestScenePreservesListsNavigationAndDefaultFormFactor(t *testing.T) {
	f := trip(t)
	got, err := Scene(f, "trip.timeline", "", nil)
	require.NoError(t, err)
	expected, err := RenderLayout(f, "trip.timeline", "", nil)
	require.NoError(t, err)
	assert.Equal(t, expected.Root, got.Root)
	assert.Equal(t, "phone", got.FormFactor)
	require.Len(t, got.Regions, 4)
	list := got.Regions[1]
	require.NotNil(t, list.Item)
	assert.Equal(t, "activity.editor", list.Item.To)
	assert.Equal(t, "No activities yet", list.Empty.Label)
	assert.Equal(t, "editLogistics", got.Regions[2].Requires)
	assert.Equal(t, "trip.timeline", got.Regions[3].Items[0].To)
	assert.Equal(t, "#C9C9C1", got.Regions[2].Paint.Fill)
	assert.Equal(t, "#FFFFFF", got.Regions[0].Children[0].Paint.Surface)
}

func TestWidgetSceneRetainsReferencesRatherThanInlineDefinitions(t *testing.T) {
	f := widgetProject()
	f[screensFile] += `  plan-row:
    title: Plan row
    layout:
      - region: plans
        kind: row
        children:
          - {region: basic, widget: price-card, set: {name: {label: Basic tier}}}
`
	got, err := WidgetScene(f, "plan-row", nil)
	require.NoError(t, err)
	expected, err := RenderWidgetLayout(f, "plan-row", nil)
	require.NoError(t, err)
	assert.Equal(t, expected.Width, got.Width)
	assert.Equal(t, expected.Height, got.Height)
	assert.Equal(t, expected.Root, got.Root)
	assert.Equal(t, "plan-row", got.Widget)
	assert.Empty(t, got.Screen)
	require.Len(t, got.Regions, 1)
	require.Len(t, got.Regions[0].Children, 1)
	instance := got.Regions[0].Children[0]
	assert.Equal(t, "price-card", instance.Widget)
	assert.Empty(t, instance.Children)
	assert.Nil(t, instance.Item)
	require.NotNil(t, instance.Set["name"].Label)
	assert.Equal(t, "Basic tier", *instance.Set["name"].Label)
	assertSceneBoxes(t, got.Regions, map[string]render.Box{expected.Regions[0].Path: expected.Regions[0], expected.Regions[1].Path: expected.Regions[1]})
}

func TestSceneUsesInheritedRegionalPaintAndProposedMenuOutlines(t *testing.T) {
	f := withDesign(t, "")
	f[screensFile] = `screens:
  trip.timeline:
    area: trip
    layout:
      - region: panel
        kind: column
        style: {surface: accent}
        children:
          - {region: child, kind: card}
      - region: actions
        kind: bar
        children:
          - region: more
            kind: menu
            items: [{label: Edit, to: trip.timeline, status: proposed}]
`
	got, err := Scene(f, "trip.timeline", "phone", &Theme{})
	require.NoError(t, err)
	assert.Equal(t, "#b67c0d", strings.ToLower(got.Regions[0].Children[0].Paint.Fill))
	assert.True(t, got.Regions[1].Children[0].Paint.Dashed)
}

func TestSceneErrorsMatchExistingRenderContracts(t *testing.T) {
	for _, f := range []Files{{}, {"starboard.yaml": "{"}, trip(t)} {
		_, want := RenderLayout(f, "missing", "phone", nil)
		_, got := Scene(f, "missing", "phone", nil)
		require.Error(t, want)
		assert.EqualError(t, got, want.Error())
		_, want = RenderWidgetLayout(f, "missing", nil)
		_, got = WidgetScene(f, "missing", nil)
		require.Error(t, want)
		assert.EqualError(t, got, want.Error())
	}
	f := trip(t)
	_, want := RenderLayout(f, "trip.timeline", "missing", nil)
	_, got := Scene(f, "trip.timeline", "missing", nil)
	assert.EqualError(t, got, want.Error())
}

func TestSceneKeepsAuthoredPositionsWhenFreeformContentIsClippedAway(t *testing.T) {
	files := trip(t)
	files[screensFile] = `screens:
  trip.timeline:
    area: trip
    layout:
      - region: board
        kind: freeform
        children:
          - {region: visible, kind: card, position: {x: 0, y: 0, width: 40, height: 40}}
          - {region: outside, kind: card, position: {x: 9999, y: 9999, width: 40, height: 40}}
`
	got, err := Scene(files, "trip.timeline", "phone", nil)
	require.NoError(t, err)
	require.Len(t, got.Regions, 1)
	require.Len(t, got.Regions[0].Children, 2)
	visible, hidden := got.Regions[0].Children[0], got.Regions[0].Children[1]
	assert.True(t, visible.Bounds.Shown)
	assert.False(t, hidden.Bounds.Shown)
	assert.Equal(t, &Position{X: 9999, Y: 9999, Width: 40, Height: 40}, hidden.Position)
	assert.Equal(t, "none", got.Regions[0].Layout.Mode)
	assert.Equal(t, "layout[0].children[1]", hidden.Bounds.Path)
}
