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

func TestWidgetLink(t *testing.T) {
	fsys := travelApp(t)
	ok(t, fsys, "starboard_widget_set", map[string]any{"id": "price-card", "fields": priceCardFields}, nil)
	failsWith := func(want string) {
		t.Helper()
		assert.Contains(t, fails(t, fsys, "starboard_widget_link", map[string]any{"id": "price-card"}), want)
	}
	failsWith("no usable design token contract")

	fsys["starboard.yaml"] = append(fsys["starboard.yaml"], "design:\n  path: brand\n  contract: tokens.json\n"...)
	fsys["brand/tokens.json"] = []byte(`{"version": 1, "tokens": {"surface": {"type": "color", "value": "#fff"}}}`)
	failsWith("declares no tokens for the widget")

	fsys["brand/tokens.json"] = []byte(`{"version": 1, "tokens": {"surface": {"type": "color", "value": "#fff"},
  "price-card-card-surface": {"type": "color", "value": "#fff", "widget": "price-card"}}}`)
	var prev writeResult
	ok(t, fsys, "starboard_widget_link", map[string]any{"id": "price-card", "preview": true}, &prev)
	assert.Equal(t, []string{registryFile}, prev.Written)
	assert.NotContains(t, string(fsys[registryFile]), "price-card-card-surface", "a preview writes nothing")

	var got struct{ RecordVersion string }
	ok(t, fsys, "starboard_widget_get", map[string]any{"id": "price-card"}, &got)
	ok(t, fsys, "starboard_widget_link", map[string]any{"id": "price-card", "baseVersion": got.RecordVersion}, nil)
	assert.Contains(t, string(fsys[registryFile]), "surface: price-card-card-surface")
	assert.Contains(t, string(fsys[registryFile]), "tokens: price-card")
	formatted(t, fsys)

	for _, tc := range []struct {
		args map[string]any
		want string
	}{
		{map[string]any{}, "id is required"},
		{map[string]any{"id": "price-card", "format": "diff"}, "format shapes a"},
		{map[string]any{"id": "price-card", "baseVersion": "sha256:x"}, "conflict"},
		{map[string]any{"id": "nope"}, "that widget does not exist"},
		{map[string]any{"id": 3}, ""},
	} {
		msg := fails(t, fsys, "starboard_widget_link", tc.args)
		assert.Contains(t, msg, tc.want, "%v", tc.args)
	}
	delete(fsys, "starboard.yaml")
	fails(t, fsys, "starboard_widget_link", map[string]any{"id": "price-card"})
}

const (
	shellPin  = "0123456789abcdef0123456789abcdef01234567"
	shellYAML = "widgets:\n  app-header:\n    title: App header\n    layout:\n      - {region: header, kind: header, label: Trip planner}\n"
)

// travelAppExtending is the travel app extending base shell through a
// vendored copy, with overrides appended to its extends block.
func travelAppExtending(t *testing.T, overrides string) project.MemFS {
	t.Helper()
	fsys := travelApp(t)
	fsys["starboard.yaml"] = append(fsys["starboard.yaml"], []byte("extends:\n  name: shell\n  repo: ../shell\n  commit: "+shellPin+"\n"+overrides)...)
	fsys[".starboard/base/shell/screens.yaml"] = []byte(shellYAML)
	fsys[project.LockFile] = project.LockFor(project.BaseInfo{
		Name: "shell", Repo: "../shell", Commit: shellPin,
		Digest:  project.BaseDigest(map[string][]byte{"screens.yaml": []byte(shellYAML)}),
		Widgets: []string{"app-header"},
	})
	return fsys
}

func TestBaseWidgetsAreReadOnly(t *testing.T) {
	fsys := travelAppExtending(t, "")
	var list struct {
		Widgets []struct{ ID, Base string }
	}
	ok(t, fsys, "starboard_widget_get", map[string]any{}, &list)
	require.Len(t, list.Widgets, 1)
	assert.Equal(t, "app-header", list.Widgets[0].ID)
	assert.Equal(t, "shell", list.Widgets[0].Base)

	var got struct {
		RecordVersion string
		Widget        core.Widget
	}
	ok(t, fsys, "starboard_widget_get", map[string]any{"id": "app-header"}, &got)
	assert.Equal(t, "shell", got.Widget.Base)
	assert.NotEmpty(t, got.RecordVersion)

	before := string(fsys[registryFile])
	for _, args := range []map[string]any{
		{"id": "app-header", "fields": map[string]any{"title": "Mine"}},
		{"id": "app-header", "delete": true},
	} {
		assert.Contains(t, fails(t, fsys, "starboard_widget_set", args), "belongs to the base this project extends")
	}
	assert.Contains(t, fails(t, fsys, "starboard_widget_link", map[string]any{"id": "app-header"}), "belongs to the base")
	assert.Equal(t, before, string(fsys[registryFile]), "nothing is written")
	assert.NotContains(t, fsys, ".starboard/base/shell/x")
}

func TestBaseWidgetOverride(t *testing.T) {
	fsys := travelAppExtending(t, "  overrides:\n    - widget: app-header\n      reason: The travel app's header has the trip switcher.\n")
	ok(t, fsys, "starboard_widget_set", map[string]any{"id": "app-header", "fields": map[string]any{
		"title":  "Trip header",
		"layout": []any{map[string]any{"region": "header", "kind": "header", "label": "Trips"}},
	}}, nil)
	assert.Contains(t, string(fsys[registryFile]), "  app-header:\n    title: Trip header\n")
	var list struct {
		Widgets []struct{ ID, Base, Title string }
	}
	ok(t, fsys, "starboard_widget_get", map[string]any{}, &list)
	require.Len(t, list.Widgets, 1)
	assert.Empty(t, list.Widgets[0].Base)
	assert.Equal(t, "Trip header", list.Widgets[0].Title)
}
