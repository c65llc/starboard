// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package mcp

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/c65llc/starboard/core"
	"github.com/c65llc/starboard/internal/project"
)

var priceCardFields = map[string]any{
	"title":   "Price card",
	"purpose": "A plan's name and the button to choose it.",
	"layout": []any{map[string]any{
		"region": "card", "kind": "section", "style": map[string]any{"surface": "surface"},
		"children": []any{
			map[string]any{"region": "name", "kind": "header", "label": "Plan name"},
			map[string]any{"region": "choose", "kind": "primary-action", "label": "Choose plan"},
		},
	}},
}

func TestWidgetSetGetAndPlace(t *testing.T) {
	fsys := travelApp(t)
	var r writeResult
	ok(t, fsys, "starboard_widget_set", map[string]any{"id": "price-card", "fields": priceCardFields, "preview": true, "format": "diff"}, &r)
	assert.Equal(t, []string{registryFile}, r.Written)
	_, changed := fsys[registryFile]
	require.True(t, changed)
	assert.NotContains(t, string(fsys[registryFile]), "price-card", "a preview writes nothing")

	var w struct{ RecordVersion string }
	ok(t, fsys, "starboard_widget_set", map[string]any{"id": "price-card", "fields": priceCardFields}, &w)
	require.NotEmpty(t, w.RecordVersion)
	formatted(t, fsys)
	assert.Contains(t, string(fsys[registryFile]), "widgets:\n  price-card:\n    title: Price card\n")

	// Place two instances, one in a list item.
	var sc struct {
		Screen        core.Screen
		RecordVersion string
	}
	ok(t, fsys, "starboard_screen_get", map[string]any{"id": "trip.timeline"}, &sc)
	ok(t, fsys, "starboard_screen_set", map[string]any{"id": "trip.timeline", "baseVersion": sc.RecordVersion, "fields": map[string]any{
		"layout": []any{
			map[string]any{"region": "pro", "widget": "price-card", "set": map[string]any{"name": map[string]any{"label": "Pro"}}},
			map[string]any{"region": "plans", "kind": "list", "item": map[string]any{"widget": "price-card"}},
		},
	}}, nil)

	var got struct {
		RecordVersion string
		Widget        core.Widget
		Instances     []instanceRef
	}
	ok(t, fsys, "starboard_widget_get", map[string]any{"id": "price-card"}, &got)
	assert.Equal(t, w.RecordVersion, got.RecordVersion)
	assert.Equal(t, "Price card", got.Widget.Title)
	assert.Equal(t, map[string]string{"surface": "surface"}, got.Widget.Layout[0].Style)
	assert.Equal(t, []instanceRef{
		{Screen: "trip.timeline", Path: "layout[0]", Region: "pro"},
		{Screen: "trip.timeline", Path: "layout[1].item", Region: ""},
	}, got.Instances)

	var list struct {
		Widgets []struct {
			ID        string
			Title     string
			Instances int
		}
	}
	ok(t, fsys, "starboard_widget_get", map[string]any{}, &list)
	require.Len(t, list.Widgets, 1)
	assert.Equal(t, 2, list.Widgets[0].Instances)

	// An update with the version read, then a stale one.
	ok(t, fsys, "starboard_widget_set", map[string]any{"id": "price-card", "baseVersion": got.RecordVersion, "fields": map[string]any{"title": "Plan card"}}, nil)
	assert.Contains(t, fails(t, fsys, "starboard_widget_set", map[string]any{"id": "price-card", "baseVersion": got.RecordVersion, "fields": map[string]any{"title": "X"}}), "conflict")

	// Delete it: the instances are left for lint.
	var del writeResult
	ok(t, fsys, "starboard_widget_set", map[string]any{"id": "price-card", "delete": true}, &del)
	assert.Contains(t, ruleIDs(del.Lint.Errors), "widget-unknown")
}

func TestWidgetToolErrors(t *testing.T) {
	fsys := travelApp(t)
	for _, tc := range []struct {
		name string
		args map[string]any
		want string
	}{
		{"starboard_widget_get", map[string]any{"id": "nope"}, "unknown widget"},
		{"starboard_widget_get", map[string]any{"id": 3}, ""},
		{"starboard_widget_set", map[string]any{"fields": map[string]any{"title": "T"}}, "id is required"},
		{"starboard_widget_set", map[string]any{"id": "w"}, "fields is empty"},
		{"starboard_widget_set", map[string]any{"id": "w", "delete": true, "fields": map[string]any{"title": "T"}}, "not both"},
		{"starboard_widget_set", map[string]any{"id": "w", "fields": map[string]any{"id": "v"}}, "may not set id"},
		{"starboard_widget_set", map[string]any{"id": "w", "fields": map[string]any{"title": "T"}, "format": "diff"}, "format shapes a preview"},
		{"starboard_widget_set", map[string]any{"id": "w", "fields": 3}, ""},
		{"starboard_widget_set", map[string]any{"id": "Bad ID", "fields": map[string]any{"title": "T"}}, "widget ID"},
		{"starboard_widget_set", map[string]any{"id": "w", "baseVersion": "sha256:x", "fields": map[string]any{"title": "T"}}, "conflict"},
		{"starboard_widget_set", map[string]any{"id": "w", "delete": true}, "that widget does not exist"},
	} {
		msg := fails(t, fsys, tc.name, tc.args)
		if tc.want != "" {
			assert.Contains(t, msg, tc.want, "%v", tc.args)
		}
	}
}

func TestWidgetToolsNeedAProject(t *testing.T) {
	fsys := travelApp(t)
	delete(fsys, "starboard.yaml")
	fails(t, fsys, "starboard_widget_get", map[string]any{})
	fails(t, fsys, "starboard_widget_set", map[string]any{"id": "w", "fields": map[string]any{"title": "T"}})
}

func TestWidgetVersionHelper(t *testing.T) {
	fsys := travelApp(t)
	ok(t, fsys, "starboard_widget_set", map[string]any{"id": "price-card", "fields": priceCardFields}, nil)
	p, _, err := project.Load(fsys)
	require.NoError(t, err)
	assert.Empty(t, widgetVersion(p, "nope"))
	assert.NotEmpty(t, widgetVersion(p, "price-card"))
	p.Sources["docs/flows/screens.yaml"] = []byte("widgets: [\n")
	assert.Equal(t, hash(p.Sources["docs/flows/screens.yaml"]), widgetVersion(p, "price-card"))
}
