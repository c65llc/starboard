// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package registry

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const onYAML = `screens:
  cart.main:
    title: Cart
    area: shop
    presentation: root
    states: [empty, filled]
    layout:
      - region: items
        kind: list
        item:
          kind: card
          to: product.detail
          on:
            - {trigger: swipe-left, action: reveal, target: remove}
            - {trigger: long-press, action: open, to: item.menu}
            - {trigger: tap, to: product.detail, state: zoomed}
            - {trigger: "after:5s", action: set-state, state: filled}
            - {trigger: "key:cmd+k", action: back}
      - region: tabs
        kind: tabs
        items:
          - label: Help
            on: [{trigger: hover, action: open, to: "https://example.com"}]
      - {region: promo, widget: promo, on: [{trigger: focus, action: toggle}]}
widgets:
  promo:
    title: Promo
    layout:
      - region: card
        kind: card
        on: [{trigger: "after:motion.duration-long", action: scroll-to, target: more}, {trigger: tap, action: reveal, target: card}]
        children:
          - {region: more, kind: text}
`

func TestParseInteractions(t *testing.T) {
	reg := parseOK(t, onYAML)
	s := reg.Screens["cart.main"]
	item := s.Layout[0].Item
	assert.Equal(t, []Interaction{
		{Trigger: "swipe-left", Action: ActionReveal, Target: "remove", Line: 14},
		{Trigger: "long-press", Action: ActionOpen, To: "item.menu", Line: 15},
		{Trigger: "tap", Action: ActionNavigate, To: "product.detail", State: "zoomed", Line: 16},
		{Trigger: "after:5s", Action: ActionSetState, State: "filled", Line: 17},
		{Trigger: "key:cmd+k", Action: ActionBack, Line: 18},
	}, item.On)
	assert.Equal(t, ActionOpen, s.Layout[1].Items[0].On[0].Action)

	promo := s.Layout[2]
	require.Len(t, promo.On, 3, "the widget root's on, then the instance's")
	assert.Equal(t, "promo/more", promo.On[0].Target, "a widget's target is renamed with its region")
	assert.Equal(t, "promo", promo.On[1].Target, "a target naming the widget's root names the instance")
	assert.Equal(t, ActionToggle, promo.On[2].Action)
	assert.Equal(t, "more", reg.Widgets["promo"].Root().On[0].Target, "the widget itself keeps its names")

	edges := Edges(s, "phone")
	var paths []string
	for _, e := range edges {
		paths = append(paths, e.To+" "+e.Path)
	}
	assert.Equal(t, []string{
		"item.menu layout[0].item.on[1]",
		"product.detail layout[0].item",
		"product.detail layout[0].item.on[2]",
	}, paths, "on links are edges; external ones are not")
}

func TestAfter(t *testing.T) {
	d, ok := After("after:500ms")
	assert.True(t, ok)
	assert.Equal(t, "500ms", d)
	_, ok = After("tap")
	assert.False(t, ok)
}

func TestParseInteractionsInvalid(t *testing.T) {
	for name, tc := range map[string]struct{ on, want, path string }{
		"not a list":      {"on: {trigger: tap}", "must be a list of interactions", "screens.a.b.layout[0].on"},
		"not a mapping":   {"on: [tap]", "must be a mapping", "screens.a.b.layout[0].on[0]"},
		"no trigger":      {"on: [{action: back}]", "trigger is required", "screens.a.b.layout[0].on[0]"},
		"unknown trigger": {"on: [{trigger: pinch, action: back}]", "unknown trigger pinch", "screens.a.b.layout[0].on[0].trigger"},
		"bad key":         {"on: [{trigger: 'key:', action: back}]", "unknown trigger key:", "screens.a.b.layout[0].on[0].trigger"},
		"no action":       {"on: [{trigger: tap}]", "action is required unless", "screens.a.b.layout[0].on[0]"},
		"unknown action":  {"on: [{trigger: tap, action: fly}]", "unknown action fly", "screens.a.b.layout[0].on[0].action"},
		"missing to":      {"on: [{trigger: tap, action: open}]", "to is required: open needs the screen", "screens.a.b.layout[0].on[0]"},
		"missing state":   {"on: [{trigger: tap, action: set-state}]", "state is required", "screens.a.b.layout[0].on[0]"},
		"missing target":  {"on: [{trigger: tap, action: reveal}]", "target is required", "screens.a.b.layout[0].on[0]"},
		"extra field":     {"on: [{trigger: tap, action: back, to: a.b}]", "back takes no to", "screens.a.b.layout[0].on[0].to"},
		"state on reveal": {"on: [{trigger: tap, action: reveal, target: a, state: x}]", "reveal takes no state", "screens.a.b.layout[0].on[0].state"},
		"unknown key":     {"on: [{trigger: tap, action: back, why: x}]", "why", "screens.a.b.layout[0].on[0].why"},
	} {
		t.Run(name, func(t *testing.T) {
			src := "screens:\n  a.b:\n    title: A\n    area: x\n    presentation: root\n    layout:\n      - region: a\n        kind: text\n        " + tc.on + "\n"
			_, ds := Parse([]byte(src))
			require.Len(t, ds, 1, "%v", ds)
			assert.Equal(t, "schema-invalid", ds[0].Rule)
			assert.Contains(t, ds[0].Message, tc.want)
			assert.Equal(t, tc.path, ds[0].Path)
		})
	}
}

func TestParseInteractionStateInWidgetIsInvalid(t *testing.T) {
	src := "widgets:\n  w:\n    title: W\n    layout:\n      - {region: a, kind: text, on: [{trigger: tap, action: set-state, state: x}]}\n"
	_, ds := Parse([]byte(src))
	require.Len(t, ds, 1)
	assert.Equal(t, "widgets.w.layout[0].on[0].state", ds[0].Path)
}

func TestParseInteractionsNull(t *testing.T) {
	reg := parseOK(t, "screens:\n  a.b:\n    title: A\n    area: x\n    presentation: root\n    layout:\n      - region: a\n        kind: text\n        on:\n")
	assert.Nil(t, reg.Screens["a.b"].Layout[0].On)
}

func TestParseTransitions(t *testing.T) {
	reg := parseOK(t, `screens:
  a.b:
    title: A
    area: x
    presentation: root
    layout:
      - {region: go, kind: action, to: a.b, transition: "@token:push-in"}
      - region: tabs
        kind: tabs
        items:
          - {label: X, to: a.b, transition: "@token:tab.fade"}
          - {label: Y, on: [{trigger: tap, action: set-state, state: s, transition: "@token:Pop_2"}]}
`)
	l := reg.Screens["a.b"].Layout
	assert.Equal(t, "@token:push-in", l[0].Transition)
	assert.Equal(t, "@token:tab.fade", l[1].Items[0].Transition)
	assert.Equal(t, "@token:Pop_2", l[1].Items[1].On[0].Transition)
	assert.Equal(t, "push-in", TokenName(l[0].Transition))
	assert.Equal(t, "", TokenName("push-in"))
	assert.Equal(t, "", TokenName("@token:"))

	for _, bad := range []string{"push-in", "@token:", "@token:-x", "{motion.push}"} {
		src := "screens:\n  a.b:\n    title: A\n    area: x\n    presentation: root\n    layout:\n      - {region: go, kind: action, transition: \"" + bad + "\"}\n"
		reg, ds := Parse([]byte(src))
		require.Len(t, ds, 1, bad)
		assert.Equal(t, "screens.a.b.layout[0].transition", ds[0].Path)
		assert.Contains(t, ds[0].Message, "@token:<name>")
		assert.Empty(t, reg.Screens["a.b"].Layout[0].Transition)
	}
}
