// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package registry

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/c65llc/starboard/internal/diag"
)

const priceCard = `widgets:
  price-card:
    title: Price card
    purpose: A plan's name, price and the button to choose it.
    tokens: price-card
    layout:
      - region: card
        kind: section
        style: {surface: surface-raised, border: accent}
        children:
          - {region: name, kind: header, label: Plan name}
          - {region: price, kind: text, label: Price, style: {text: accent}}
          - {region: choose, kind: primary-action, label: Choose plan, to: plans.home}
`

func rules(ds []diag.Diagnostic) []string {
	var out []string
	for _, d := range ds {
		out = append(out, d.Rule)
	}
	return out
}

func TestWidgetParsesAndExpands(t *testing.T) {
	reg := parseOK(t, priceCard+`screens:
  plans.home:
    title: Plans
    area: plans
    presentation: root
    layout:
      - {region: title, kind: header, label: Plans}
      - region: pro
        widget: price-card
        width: 1/2
        status: proposed
        requires: buyPlans
        platformNote: Web only for now.
        set:
          name: {label: Pro}
          choose: {to: plans.pro}
      - {region: basic, widget: price-card}
`)
	w := reg.Widgets["price-card"]
	require.NotNil(t, w)
	assert.Equal(t, []string{"price-card"}, reg.WidgetOrder)
	assert.Equal(t, "Price card", w.Title)
	assert.Equal(t, "price-card", w.Tokens)
	assert.Equal(t, map[string]string{"surface": "surface-raised", "border": "accent"}, w.Root().Style)

	layout := reg.Screens["plans.home"].Layout
	require.Len(t, layout, 3)
	pro := layout[1]
	assert.Equal(t, "pro", pro.Name)
	assert.Equal(t, "section", pro.Kind)
	assert.Equal(t, "price-card", pro.Widget)
	assert.Empty(t, pro.InWidget)
	assert.Equal(t, Width{Num: 1, Den: 2}, pro.Width)
	assert.Equal(t, Proposed, pro.Status)
	assert.Equal(t, "buyPlans", pro.Requires)
	assert.Equal(t, "Web only for now.", pro.PlatformNote)
	assert.Equal(t, map[string]string{"surface": "surface-raised", "border": "accent"}, pro.Style)
	require.Len(t, pro.Children, 3)
	assert.Equal(t, "pro/name", pro.Children[0].Name)
	assert.Equal(t, "Pro", pro.Children[0].Label)
	assert.Equal(t, "price-card", pro.Children[0].InWidget)
	assert.Equal(t, pro.Line, pro.Children[0].Line)
	assert.Equal(t, "plans.pro", pro.Children[2].To)
	assert.Equal(t, map[string]string{"text": "accent"}, pro.Children[1].Style)

	basic := layout[2]
	assert.Equal(t, "basic/name", basic.Children[0].Name)
	assert.Equal(t, "Plan name", basic.Children[0].Label, "one instance's set does not reach another")
	assert.Equal(t, "plans.home", basic.Children[2].To)
	assert.Empty(t, basic.Status)

	// The widget's own tree is not changed by expanding it.
	assert.Equal(t, "name", w.Root().Children[0].Name)
	assert.Equal(t, "Plan name", w.Root().Children[0].Label)

	edges := Edges(reg.Screens["plans.home"], "")
	assert.ElementsMatch(t, []string{"plans.pro", "plans.home"}, targets(edges))
}

func TestWidgetSetParams(t *testing.T) {
	reg := parseOK(t, priceCard+`screens:
  plans.home:
    title: Plans
    area: plans
    presentation: root
    layout:
      - {region: pro, widget: price-card, set: {choose: {params: {plan: pro}}}}
      - {region: team, widget: price-card, set: {choose: {params: {plan: team}}, name: {to: plans.home, params: {tab: about}}}}
`)
	layout := reg.Screens["plans.home"].Layout
	assert.Equal(t, map[string]string{"plan": "pro"}, layout[0].Children[2].Params)
	assert.Equal(t, "plans.home", layout[0].Children[2].To, "set params keep the widget's to")
	assert.Equal(t, map[string]string{"plan": "team"}, layout[1].Children[2].Params)
	assert.Equal(t, map[string]string{"tab": "about"}, layout[1].Children[0].Params)
	assert.Nil(t, reg.Widgets["price-card"].Root().Children[2].Params, "the widget itself is unchanged")
}

func TestWidgetNestsAndExpandsInListItemsAndOverrides(t *testing.T) {
	reg := parseOK(t, priceCard+`  plan-row:
    title: Plan row
    layout:
      - region: row
        kind: row
        children:
          - {region: left, widget: price-card}
screens:
  plans.home:
    title: Plans
    area: plans
    presentation: root
    layout:
      - region: list
        kind: list
        item: {widget: plan-row}
    layouts:
      desktop:
        - {region: wide, widget: plan-row}
`)
	item := reg.Screens["plans.home"].Layout[0].Item
	assert.Equal(t, "row", item.Kind)
	assert.Equal(t, "plan-row", item.Widget)
	require.Len(t, item.Children, 1)
	assert.Equal(t, "list/left", item.Children[0].Name, "a list item instance's regions take the list's name")
	assert.Equal(t, "list/left/name", item.Children[0].Children[0].Name)
	wide := reg.Screens["plans.home"].Layouts["desktop"][0]
	left := wide.Children[0]
	assert.Equal(t, "wide/left", left.Name)
	assert.Equal(t, "price-card", left.Widget)
	assert.Equal(t, "plan-row", left.InWidget)
	assert.Equal(t, "wide/left/name", left.Children[0].Name)
}

func TestWidgetInNamelessList(t *testing.T) {
	reg := parseOK(t, priceCard+`screens:
  plans.home:
    title: Plans
    area: plans
    presentation: root
    layout:
      - region: groups
        kind: list
        item:
          kind: list
          item: {widget: price-card}
`)
	item := reg.Screens["plans.home"].Layout[0].Item.Item
	assert.Empty(t, item.Name)
	assert.Equal(t, "item/name", item.Children[0].Name, "a list that is itself an item has no name, so the prefix is item")
}

func TestWidgetProblems(t *testing.T) {
	cases := []struct {
		name, src string
		want      []string
		message   string
	}{
		{"unknown widget", `screens:
  a.b:
    title: A
    area: a
    presentation: root
    layout:
      - {region: x, widget: nope}
`, []string{"widget-unknown"}, "add it under widgets"},
		{"unknown widget with widgets defined", priceCard + `screens:
  a.b:
    title: A
    area: a
    presentation: root
    layout:
      - {region: x, widget: nope}
`, []string{"widget-unknown"}, "defined widgets: price-card"},
		{"unknown widget in an item", `screens:
  a.b:
    title: A
    area: a
    presentation: root
    layout:
      - {region: l, kind: list, item: {widget: nope}}
`, []string{"widget-unknown"}, "the list item is an instance"},
		{"set names no region", priceCard + `screens:
  a.b:
    title: A
    area: a
    presentation: root
    layout:
      - {region: x, widget: price-card, set: {nope: {label: N}}}
`, []string{"widget-set-unknown"}, "set names a region of the widget: card, choose, name, price"},
		{"set params on a region that links nowhere", priceCard + `screens:
  a.b:
    title: A
    area: a
    presentation: root
    layout:
      - {region: x, widget: price-card, set: {name: {params: {plan: pro}}}}
`, []string{"schema-invalid"}, "set a to beside them"},
		{"cycle", `widgets:
  b-one:
    title: One
    layout:
      - {region: r, kind: column, children: [{region: x, widget: b-two}]}
  b-two:
    title: Two
    layout:
      - {region: r, kind: column, children: [{region: y, widget: b-one}]}
screens:
  a.b:
    title: A
    area: a
    presentation: root
    layout:
      - {region: z, widget: b-one}
`, []string{"widget-cycle"}, "b-one → b-two → b-one"},
		{"self", `widgets:
  b-one:
    title: One
    layout:
      - {region: r, kind: column, children: [{region: x, widget: b-one}]}
`, []string{"widget-cycle"}, "b-one → b-one"},
		{"two roots", `widgets:
  w:
    title: W
    layout:
      - {region: a, kind: text}
      - {region: b, kind: text}
`, []string{"schema-invalid"}, "exactly one region"},
		{"no layout or title", `widgets:
  w: {purpose: P}
`, []string{"schema-invalid", "schema-invalid"}, "is required"},
		{"bad id and duplicate", `widgets:
  W: {title: W, layout: [{region: a, kind: text}]}
  W: {title: W, layout: [{region: a, kind: text}]}
`, []string{"id-invalid", "schema-invalid"}, ""},
		{"widgets not a mapping", "widgets: [1]\n", []string{"schema-invalid"}, "must be a mapping"},
		{"instance keys", priceCard + `screens:
  a.b:
    title: A
    area: a
    presentation: root
    layout:
      - {region: x, widget: price-card, kind: card, label: L, style: {text: ink}}
`, []string{"schema-invalid", "schema-invalid", "schema-invalid"}, "not allowed on an instance"},
		{"set without widget", `screens:
  a.b:
    title: A
    area: a
    presentation: root
    layout:
      - {region: x, kind: card, set: {a: {label: L}}}
`, []string{"schema-invalid"}, "set is allowed only on an instance"},
		{"bad set entries", priceCard + `screens:
  a.b:
    title: A
    area: a
    presentation: root
    layout:
      - {region: x, widget: price-card, set: {name: 3, price: {text: T}}}
`, []string{"schema-invalid", "schema-invalid"}, ""},
		{"style role", `screens:
  a.b:
    title: A
    area: a
    presentation: root
    layout:
      - {region: x, kind: card, style: {spacing: gap-lg, text: 3}}
`, []string{"schema-invalid", "schema-invalid"}, "is not a style role"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			reg, ds := Parse([]byte(tc.src))
			require.NotNil(t, reg)
			assert.ElementsMatch(t, tc.want, rules(ds), "%v", ds)
			if tc.message != "" {
				found := false
				for _, d := range ds {
					found = found || strings.Contains(d.Message, tc.message)
				}
				assert.True(t, found, "no message has %q: %v", tc.message, ds)
			}
		})
	}
}

func TestWidgetCycleLeavesInstancesUnexpanded(t *testing.T) {
	reg, _ := Parse([]byte(`widgets:
  b-one:
    title: One
    layout:
      - {region: r, kind: column, children: [{region: x, widget: b-one}]}
screens:
  a.b:
    title: A
    area: a
    presentation: root
    layout:
      - {region: z, widget: b-one}
`))
	z := reg.Screens["a.b"].Layout[0]
	assert.Equal(t, "b-one", z.Widget)
	assert.Empty(t, z.Kind)
}

func TestEmptyStyleIsNil(t *testing.T) {
	reg := parseOK(t, `screens:
  a.b:
    title: A
    area: a
    presentation: root
    layout:
      - {region: x, kind: card, style: {}}
`)
	assert.Nil(t, reg.Screens["a.b"].Layout[0].Style)
}

func TestWidgetCopiesEmptyAndItems(t *testing.T) {
	reg := parseOK(t, `widgets:
  w:
    title: W
    layout:
      - region: r
        kind: column
        children:
          - {region: l, kind: list, item: {kind: card, label: Row}, empty: {label: None}}
          - {region: t, kind: tabs, items: [{label: One, to: a.b}]}
screens:
  a.b:
    title: A
    area: a
    presentation: root
    layout:
      - {region: i, widget: w}
`)
	i := reg.Screens["a.b"].Layout[0]
	assert.Equal(t, "None", i.Children[0].Empty.Label)
	assert.Equal(t, "Row", i.Children[0].Item.Label)
	assert.Empty(t, i.Children[0].Item.Name)
	assert.Equal(t, i.Line, i.Children[1].Items[0].Line)
	assert.NotSame(t, reg.Widgets["w"].Root().Children[0].Empty, i.Children[0].Empty)
}

func TestWidgetEdgeShapes(t *testing.T) {
	reg := parseOK(t, "widgets:\n")
	assert.Empty(t, reg.Widgets)
	reg, ds := Parse([]byte(`widgets:
  w: 3
  v: {title: V, layout: []}
screens:
  a.b:
    title: A
    area: a
    presentation: root
    layout:
      - {region: x, widget: w}
      - {region: y, widget: v}
`))
	assert.Equal(t, []string{"schema-invalid", "schema-invalid"}, rules(ds))
	assert.Nil(t, reg.Widgets["w"].Root())
	assert.Empty(t, reg.Screens["a.b"].Layout[0].Kind, "a widget with no root leaves its instance as written")
}
