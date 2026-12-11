// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package registry

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// baseLayer parses src as a base's screens.yaml into the layer ParseWith takes.
func baseLayer(t *testing.T, src string, overridden ...string) *Base {
	t.Helper()
	reg, ds := Parse([]byte(src))
	require.Empty(t, ds)
	return &Base{Name: "shell", Widgets: reg.Widgets, Order: reg.WidgetOrder, Overridden: func(id string) bool {
		for _, o := range overridden {
			if o == id {
				return true
			}
		}
		return false
	}}
}

const shellSrc = `widgets:
  app-header:
    title: App header
    layout:
      - region: header
        kind: bar
        children:
          - {region: title, kind: header, label: Title}
          - {region: crumb, widget: crumb}
  crumb:
    title: Crumb
    layout:
      - {region: back, kind: action, label: Back}
`

func TestParseWithBaseWidgets(t *testing.T) {
	src := `screens:
  trip.home:
    title: Home
    area: trip
    presentation: root
    layout:
      - {region: top, widget: app-header, set: {title: {label: Trips}}}
      - {region: card, widget: own}
widgets:
  own:
    title: Own
    layout:
      - {region: body, widget: crumb}
`
	reg, ds := ParseWith([]byte(src), baseLayer(t, shellSrc))
	require.Empty(t, ds)
	assert.Equal(t, []string{"own"}, reg.WidgetOrder)
	assert.Equal(t, []string{"app-header", "crumb"}, reg.BaseWidgetOrder)
	assert.Equal(t, []string{"own", "app-header", "crumb"}, reg.AllWidgetIDs())
	assert.Equal(t, "shell", reg.Widgets["app-header"].Base)
	assert.Empty(t, reg.Widgets["own"].Base)

	top := reg.Screens["trip.home"].Layout[0]
	assert.Equal(t, "bar", top.Kind)
	assert.Equal(t, "app-header", top.Widget)
	require.Len(t, top.Children, 2)
	assert.Equal(t, "top/title", top.Children[0].Name)
	assert.Equal(t, "Trips", top.Children[0].Label)
	assert.Equal(t, "app-header", top.Children[0].InWidget)
	assert.Equal(t, "top/crumb", top.Children[1].Name, "the base's own instance, expanded by the base's parse")
	assert.Equal(t, "action", top.Children[1].Kind)

	own := reg.Widgets["own"].Root()
	assert.Equal(t, "crumb", own.Widget, "a project widget holds a base widget's instance")
	assert.Equal(t, "action", own.Kind)
}

func TestParseWithCollision(t *testing.T) {
	src := "widgets:\n  crumb:\n    title: My crumb\n    layout:\n      - {region: x, kind: text}\n"
	reg, ds := ParseWith([]byte(src), baseLayer(t, shellSrc))
	require.Len(t, ds, 1)
	assert.Equal(t, "widget-base-collision", ds[0].Rule)
	assert.Equal(t, "widgets.crumb", ds[0].Path)
	assert.Equal(t, 2, ds[0].Line)
	assert.Contains(t, ds[0].Message, `base "shell"`)
	assert.Equal(t, "My crumb", reg.Widgets["crumb"].Title, "the project's own stands")
	assert.Equal(t, []string{"app-header"}, reg.BaseWidgetOrder)

	reg, ds = ParseWith([]byte(src), baseLayer(t, shellSrc, "crumb"))
	assert.Empty(t, ds, "overridden on purpose")
	assert.Empty(t, reg.Widgets["crumb"].Base)

	// A nil Overridden overrides nothing.
	b := baseLayer(t, shellSrc)
	b.Overridden = nil
	_, ds = ParseWith([]byte(src), b)
	require.Len(t, ds, 1)
}

func TestParseWithUnavailableBase(t *testing.T) {
	src := "screens:\n  trip.home:\n    title: Home\n    area: trip\n    presentation: root\n    layout:\n      - {region: top, widget: app-header}\n"
	reg, ds := ParseWith([]byte(src), &Base{Name: "shell", Unavailable: true})
	assert.Empty(t, ds, "the extends finding says why the widget is missing")
	assert.Empty(t, reg.BaseWidgetOrder)
	assert.Equal(t, "app-header", reg.Screens["trip.home"].Layout[0].Widget)

	_, ds = ParseWith([]byte(src), nil)
	require.Len(t, ds, 1)
	assert.Equal(t, "widget-unknown", ds[0].Rule)

	// A base with widgets, when the registry has none of its own.
	reg, ds = ParseWith([]byte(src), baseLayer(t, shellSrc))
	assert.Empty(t, ds)
	assert.Equal(t, "bar", reg.Screens["trip.home"].Layout[0].Kind)
}
