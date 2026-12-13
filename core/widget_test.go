// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package core

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/c65llc/starboard/internal/config"
)

const widgetScreens = `screens:
  plans.home:
    title: Plans
    area: plans
    purpose: Every plan side by side.
    presentation: root
    layout:
      - region: pro
        widget: price-card
        set:
          name: {label: Pro}
widgets:
  price-card:
    title: Price card
    purpose: A plan's name and the button to choose it.
    layout:
      - region: card
        kind: section
        style: {surface: surface-raised}
        children:
          - {region: name, kind: header, label: Plan name}
          - {region: choose, kind: primary-action, label: Choose plan}
`

func widgetProject() Files {
	return Files{
		config.FileName: "version: 1\nplatforms:\n  web:\n    formFactors: [web-wide]\nareas: [plans]\n",
		screensFile:     widgetScreens,
	}
}

func TestModelWidgets(t *testing.T) {
	m, err := Model(widgetProject())
	require.NoError(t, err)
	require.Len(t, m.Widgets, 1)
	w := m.Widgets[0]
	assert.Equal(t, "price-card", w.ID)
	assert.Equal(t, "Price card", w.Title)
	assert.Equal(t, "A plan's name and the button to choose it.", w.Purpose)
	assert.Equal(t, 13, w.Line)
	require.Len(t, w.Layout, 1)
	assert.Equal(t, "layout[0]", w.Layout[0].Path)
	assert.Equal(t, map[string]string{"surface": "surface-raised"}, w.Layout[0].Style)
	assert.Equal(t, "layout[0].children[1]", w.Layout[0].Children[1].Path)
	assert.Equal(t, []string{"accent", "border", "font", "radius", "surface", "text"}, m.StyleRoles)

	pro := m.Screens[0].Layout[0]
	assert.Equal(t, "price-card", pro.Widget)
	assert.Equal(t, "section", pro.Kind)
	assert.Empty(t, pro.InWidget)
	label := "Pro"
	assert.Equal(t, map[string]SetFields{"name": {Label: &label}}, pro.Set)
	require.Len(t, pro.Children, 2)
	assert.Equal(t, "pro/name", pro.Children[0].Name)
	assert.Equal(t, "Pro", pro.Children[0].Label)
	assert.Equal(t, "price-card", pro.Children[0].InWidget)
}

func TestModelSetTo(t *testing.T) {
	f := widgetProject()
	f[screensFile] = `screens:
  plans.home:
    title: Plans
    area: plans
    presentation: root
    layout:
      - region: pro
        widget: price-card
        set:
          choose: {to: plans.home}
widgets:
  price-card:
    title: Price card
    layout:
      - region: card
        kind: section
        children:
          - {region: choose, kind: primary-action, label: Choose plan}
`
	m, err := Model(f)
	require.NoError(t, err)
	to := "plans.home"
	assert.Equal(t, map[string]SetFields{"choose": {To: &to}}, m.Screens[0].Layout[0].Set)
}

func TestEditWidgetOps(t *testing.T) {
	cases := []struct {
		name string
		ops  []EditOp
		want string
	}{
		{"set in a widget", []EditOp{{Op: "set", Widget: "price-card", Path: "layout[0].children[1]", Key: "label", Value: "Choose"}},
			"          - {region: choose, kind: primary-action, label: Choose}\n"},
		{"style a widget region", []EditOp{{Op: "set", Widget: "price-card", Path: "layout[0].children[0]", Key: "style.text", Value: "accent"}},
			"          - {region: name, kind: header, label: Plan name, style: {text: accent}}\n"},
		{"insert into a widget", []EditOp{{Op: "insertRegion", Widget: "price-card", Path: "layout[0]", Index: 1,
			Value: map[string]any{"region": "price", "kind": "text", "label": "Price"}}},
			"          - {region: price, kind: text, label: Price}\n"},
		{"move in a widget", []EditOp{{Op: "moveRegion", Widget: "price-card", Path: "layout[0].children[1]", Index: 0}},
			"        children:\n          - {region: choose, kind: primary-action, label: Choose plan}\n"},
		{"set on an instance", []EditOp{{Op: "set", Screen: "plans.home", Path: "layout[0]", Key: "set.choose.label", Value: "Go Pro"}},
			"          choose: {label: Go Pro}\n"},
		{"status on an instance", []EditOp{{Op: "set", Screen: "plans.home", Path: "layout[0]", Key: "status", Value: "proposed"}},
			"        status: proposed\n"},
		{"add a widget", []EditOp{{Op: "addWidget", Value: map[string]any{
			"id": "plan-row", "title": "Plan row",
			"layout": []any{map[string]any{"region": "row", "kind": "row"}},
		}}}, "  plan-row:\n    title: Plan row\n    layout:\n      - {region: row, kind: row}\n"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got, err := Edit(widgetProject(), tc.ops)
			require.NoError(t, err)
			assert.Contains(t, got.Files[screensFile], tc.want)
			for _, d := range got.Diagnostics {
				if d.Rule != "generated-stale" { // the test project generates nothing
					assert.NotEqual(t, "error", string(d.Severity), "%v", d)
				}
			}
		})
	}
}

func TestEditRemovesStrayInstanceKey(t *testing.T) {
	f := widgetProject()
	f[screensFile] = strings.Replace(f[screensFile], "        widget: price-card\n", "        widget: price-card\n        label: Stray\n", 1)
	got, err := Edit(f, []EditOp{{Op: "set", Screen: "plans.home", Path: "layout[0]", Key: "label", Value: nil}})
	require.NoError(t, err)
	assert.NotContains(t, got.Files[screensFile], "Stray", "removing a key an instance may not have repairs the file")
}

func TestEditRemoveWidget(t *testing.T) {
	got, err := Edit(widgetProject(), []EditOp{{Op: "removeWidget", Widget: "price-card"}})
	require.NoError(t, err)
	assert.NotContains(t, got.Files[screensFile], "price-card:\n")
	rules := []string{}
	for _, d := range got.Diagnostics {
		rules = append(rules, d.Rule)
	}
	assert.Contains(t, rules, "widget-unknown", "the instance is left behind and reported")
}

func TestEditWidgetErrors(t *testing.T) {
	cases := []struct {
		name string
		f    func(Files)
		op   EditOp
		want error
		msg  string
	}{
		{"unknown widget", nil, EditOp{Op: "set", Widget: "nope", Path: "layout[0]", Key: "label", Value: "x"}, ErrUnknownWidget,
			"op 0 (set): unknown widget: nope; use one of price-card"},
		{"remove unknown widget", nil, EditOp{Op: "removeWidget", Widget: "nope"}, ErrUnknownWidget, ""},
		{"no widgets", func(f Files) { f[screensFile] = "screens: {}\n" }, EditOp{Op: "removeWidget", Widget: "nope"}, ErrUnknownWidget,
			"op 0 (removeWidget): unknown widget: nope; there are no widgets yet, so add one with addWidget"},
		{"widgets not a mapping", func(f Files) { f[screensFile] = "widgets: [1]\n" }, EditOp{Op: "removeWidget", Widget: "w"}, ErrNotLoaded, ""},
		{"widget not a mapping", func(f Files) { f[screensFile] = "widgets:\n  w: 3\n" }, EditOp{Op: "set", Widget: "w", Path: "layout[0]", Key: "label", Value: "x"}, ErrBadEdit,
			"op 0 (set): invalid edit: widget w is not a mapping"},
		{"path in a widget", nil, EditOp{Op: "set", Widget: "price-card", Path: "layout[3]", Key: "label", Value: "x"}, ErrBadPath,
			"op 0 (set): invalid region path: layout[3]: widget price-card has no layout[3]"},
		{"inside an instance", nil, EditOp{Op: "set", Screen: "plans.home", Path: "layout[0].children[0]", Key: "label", Value: "x"}, ErrBadPath,
			"op 0 (set): invalid region path: layout[0].children[0]: the region is inside an instance of widget price-card, which has no regions of its own in plans.home; edit widget price-card instead"},
		{"label on an instance", nil, EditOp{Op: "set", Screen: "plans.home", Path: "layout[0]", Key: "label", Value: "x"}, ErrBadEdit,
			"op 0 (set): invalid edit: layout[0]: the region is an instance of widget price-card, which has no label of its own; change a label or link with set.<region>, or edit widget price-card"},
		{"kind on an instance", nil, EditOp{Op: "set", Screen: "plans.home", Path: "layout[0]", Key: "kind", Value: "text"}, ErrBadEdit, ""},
		{"style on an instance", nil, EditOp{Op: "set", Screen: "plans.home", Path: "layout[0]", Key: "style.surface", Value: "accent"}, ErrBadEdit, ""},
		{"insert into an instance", nil, EditOp{Op: "insertRegion", Screen: "plans.home", Path: "layout[0]", Index: 0,
			Value: map[string]any{"region": "x", "kind": "text"}}, ErrBadEdit,
			"op 0 (insertRegion): invalid edit: layout[0]: the region is an instance of widget price-card, whose regions are the widget's; add the region to widget price-card instead"},
		{"move into an instance", func(f Files) {
			f[screensFile] = strings.Replace(f[screensFile], "    layout:\n      - region: pro\n", "    layout:\n      - {region: lone, kind: text}\n      - region: pro\n", 1)
		}, EditOp{Op: "moveRegionTo", Screen: "plans.home", Path: "layout[0]", To: "layout[1]", Index: 0}, ErrBadEdit, ""},
		{"add without id", nil, EditOp{Op: "addWidget", Value: map[string]any{"title": "T"}}, ErrBadEdit, ""},
		{"add not a mapping", nil, EditOp{Op: "addWidget", Value: "w"}, ErrBadEdit, ""},
		{"add bad id", nil, EditOp{Op: "addWidget", Value: map[string]any{"id": "Price Card"}}, ErrBadEdit, ""},
		{"add twice", nil, EditOp{Op: "addWidget", Value: map[string]any{"id": "price-card"}}, ErrBadEdit,
			"op 0 (addWidget): invalid edit: widget price-card already exists"},
		{"add bad value", nil, EditOp{Op: "addWidget", Value: map[string]any{"id": "w", "x": func() {}}}, ErrBadEdit, ""},
		{"add over bad registry", func(f Files) { f[screensFile] = "screens: [1]\n" }, EditOp{Op: "addWidget", Value: map[string]any{"id": "w"}}, ErrNotLoaded, ""},
		{"add over bad widgets", func(f Files) { f[screensFile] = "widgets: [1]\n" }, EditOp{Op: "addWidget", Value: map[string]any{"id": "w"}}, ErrNotLoaded, ""},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			f := widgetProject()
			if tc.f != nil {
				tc.f(f)
			}
			_, err := Edit(f, []EditOp{tc.op})
			require.ErrorIs(t, err, tc.want)
			if tc.msg != "" {
				assert.EqualError(t, err, tc.msg)
			}
		})
	}
}

func TestEditAddWidgetToEmptyRegistry(t *testing.T) {
	got, err := Edit(Files{config.FileName: "version: 1\nareas: [plans]\n"}, []EditOp{{Op: "addWidget", Value: map[string]any{
		"id": "w", "title": "W", "layout": []any{map[string]any{"region": "r", "kind": "text"}},
	}}})
	require.NoError(t, err)
	assert.Equal(t, "screens: {}\nwidgets:\n  w:\n    title: W\n    layout:\n      - {region: r, kind: text}\n", got.Files[screensFile])
}

func TestRenderWidget(t *testing.T) {
	got, err := RenderWidget(widgetProject(), "price-card", nil)
	require.NoError(t, err)
	assert.True(t, strings.HasPrefix(got, "<svg "), got)
	assert.Contains(t, got, "<title>Price card — widget</title>")
	assert.Contains(t, got, "Plan name")
	assert.Contains(t, got, "Choose plan")
	// No device frame, as a screen has.
	assert.NotContains(t, got, `class="frame"`)
	// The same bytes every time.
	again, err := RenderWidget(widgetProject(), "price-card", nil)
	require.NoError(t, err)
	assert.Equal(t, got, again)
}

// An instance inside a widget is drawn expanded, as it is on a screen.
func TestRenderWidgetExpandsInstances(t *testing.T) {
	f := widgetProject()
	f[screensFile] += `  plan-row:
    title: Plan row
    layout:
      - region: plans
        kind: row
        children:
          - {region: basic, widget: price-card, set: {name: {label: Basic tier}}}
`
	got, err := RenderWidget(f, "plan-row", nil)
	require.NoError(t, err)
	assert.Contains(t, got, "Basic tier")
	assert.Contains(t, got, "Choose plan")
}

func TestRenderWidgetThemed(t *testing.T) {
	f := withDesign(t, "")
	f[screensFile] += widgetScreens[strings.Index(widgetScreens, "widgets:"):]
	plain, err := RenderWidget(f, "price-card", nil)
	require.NoError(t, err)
	night, err := RenderWidget(f, "price-card", dark())
	require.NoError(t, err)
	assert.NotEqual(t, plain, night)
	assert.Contains(t, night, `fill="#121212"`)
	assert.Contains(t, plain, `fill="#FFFFFF"`)
}

func TestRenderWidgetErrors(t *testing.T) {
	_, err := RenderWidget(widgetProject(), "nope", nil)
	require.ErrorIs(t, err, ErrUnknownWidget)
	assert.EqualError(t, err, "unknown widget: nope; use one of price-card")

	_, err = RenderWidget(trip(t), "nope", nil)
	require.ErrorIs(t, err, ErrUnknownWidget)
	assert.ErrorContains(t, err, "there are no widgets yet")

	_, err = RenderWidget(Files{}, "price-card", nil)
	require.ErrorIs(t, err, ErrNoProject)

	_, err = RenderWidget(Files{"starboard.yaml": "{"}, "price-card", nil)
	require.ErrorIs(t, err, ErrNotLoaded)
}

func TestPartialWidgetModelKeepsSourceIndices(t *testing.T) {
	files := widgetProject()
	files[screensFile] = `widgets:
  price-card:
    title: Price card
    layout:
      - region: root
        kind: column
        children:
          - invalid
          - {region: first, kind: text, label: First}
          - {region: second, kind: text, label: Second}
`
	model, err := Model(files)
	require.NoError(t, err)
	require.Len(t, model.Widgets, 1)
	var selected Region
	for _, child := range model.Widgets[0].Layout[0].Children {
		if child.Name == "second" {
			selected = child
		}
	}
	require.NotEmpty(t, selected.Name)
	assert.Equal(t, "layout[0].children[2]", selected.Path)
	result, err := Edit(files, []EditOp{{Op: "set", Widget: "price-card", Path: selected.Path, Key: "label", Value: "Changed second"}})
	require.NoError(t, err)
	assert.Contains(t, result.Files[screensFile], "label: First")
	assert.Contains(t, result.Files[screensFile], "label: Changed second")
	assert.NotContains(t, result.Files[screensFile], "label: Second}")
	layout, err := RenderWidgetLayout(files, "price-card", nil)
	require.NoError(t, err)
	paths := make([]string, 0, len(layout.Regions))
	for _, region := range layout.Regions {
		paths = append(paths, region.Path)
	}
	assert.Contains(t, paths, "layout[0].children[2]")
}

func TestPartialWidgetNavigationKeepsSourceIndices(t *testing.T) {
	files := widgetProject()
	files[screensFile] = `widgets:
  price-card:
    title: Price card
    layout:
      - region: navigation
        kind: menu
        items:
          - invalid
          - {label: First}
          - {label: Second}
`
	model, err := Model(files)
	require.NoError(t, err)
	var selected NavItem
	for _, item := range model.Widgets[0].Layout[0].Items {
		if item.Label == "Second" {
			selected = item
		}
	}
	require.NotEmpty(t, selected.Label)
	assert.Equal(t, "layout[0].items[2]", selected.Path)
	result, err := Edit(files, []EditOp{{Op: "set", Widget: "price-card", Path: selected.Path, Key: "label", Value: "Changed second"}})
	require.NoError(t, err)
	assert.Contains(t, result.Files[screensFile], "label: First")
	assert.Contains(t, result.Files[screensFile], "label: Changed second")
	assert.NotContains(t, result.Files[screensFile], "label: Second}")
}

func TestPartialWidgetModelRetainsAllSourceRoots(t *testing.T) {
	files := widgetProject()
	files[screensFile] = `widgets:
  price-card:
    title: Price card
    layout:
      - {region: valid, kind: text, label: Valid}
      - {region: broken, kind: text, label: Broken, status: invalid}
`
	model, err := Model(files)
	require.NoError(t, err)
	require.Len(t, model.Widgets, 1)
	require.Len(t, model.Widgets[0].Layout, 2)
	assert.Equal(t, "broken", model.Widgets[0].Layout[1].Name)
	assert.Equal(t, "layout[1]", model.Widgets[0].Layout[1].Path)
}
