// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package registry

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const statesYAML = `screens:
  cart.main:
    title: Cart
    area: shop
    presentation: root
    states: [empty, filled]
    layout:
      - {region: note, kind: text, in: [empty]}
      - region: items
        kind: list
        in: [filled]
        item: {kind: card}
      - {region: promo, widget: promo, in: [filled]}
      - {region: title, kind: header}
widgets:
  promo:
    title: Promo
    layout:
      - {region: card, kind: card}
`

func TestParseStatesAndIn(t *testing.T) {
	reg := parseOK(t, statesYAML)
	s := reg.Screens["cart.main"]
	assert.Equal(t, []string{"empty", "filled"}, s.States)
	assert.Equal(t, "empty", s.InitialState())
	assert.Equal(t, []string{"empty"}, s.Layout[0].In)
	assert.Equal(t, []string{"filled"}, s.Layout[1].In)
	assert.Equal(t, []string{"filled"}, s.Layout[2].In, "an instance keeps its own in")
	assert.Nil(t, s.Layout[3].In)

	assert.True(t, s.Layout[0].ShowsIn("empty"))
	assert.False(t, s.Layout[0].ShowsIn("filled"))
	assert.True(t, s.Layout[0].ShowsIn(""), "no state chosen shows every region")
	assert.True(t, s.Layout[3].ShowsIn("filled"), "a region with no in shows in every state")
}

func TestInitialStateWithoutStates(t *testing.T) {
	assert.Equal(t, "", (&Screen{}).InitialState())
}

func TestParseStatesInvalid(t *testing.T) {
	for name, tc := range map[string]struct{ states, in, want string }{
		"bad name":   {states: "[Empty]", in: "", want: "state Empty must be lowercase letters"},
		"duplicate":  {states: "[empty, empty]", in: "", want: "state empty is listed twice"},
		"empty in":   {states: "[empty]", in: "in: []", want: "must name at least one state"},
		"scalar in":  {states: "[empty]", in: "in: empty", want: "must be a list of strings"},
		"not a list": {states: "empty", in: "", want: "must be a list of strings"},
	} {
		t.Run(name, func(t *testing.T) {
			region := "{region: a, kind: text}"
			if tc.in != "" {
				region = "{region: a, kind: text, " + tc.in + "}"
			}
			src := "screens:\n  a.b:\n    title: A\n    area: x\n    presentation: root\n    states: " + tc.states + "\n    layout:\n      - " + region + "\n"
			_, ds := Parse([]byte(src))
			require.Len(t, ds, 1)
			assert.Equal(t, "schema-invalid", ds[0].Rule)
			assert.Contains(t, ds[0].Message, tc.want)
		})
	}
}

func TestParseInInsideWidgetIsInvalid(t *testing.T) {
	src := "widgets:\n  w:\n    title: W\n    layout:\n      - region: root\n        kind: column\n        children:\n          - {region: a, kind: text, in: [empty]}\n"
	reg, ds := Parse([]byte(src))
	require.Len(t, ds, 1)
	assert.Equal(t, "schema-invalid", ds[0].Rule)
	assert.Equal(t, "widgets.w.layout[0].children[0].in", ds[0].Path)
	assert.Contains(t, ds[0].Message, "put in on the instance instead")
	assert.Nil(t, reg.Widgets["w"].Root().Children[0].In)

	// A screen read after the widget may use in again.
	src += "screens:\n  a.b:\n    title: A\n    area: x\n    presentation: root\n    states: [empty]\n    layout:\n      - {region: a, kind: text, in: [empty]}\n"
	_, ds = Parse([]byte(src))
	require.Len(t, ds, 1)
}

func TestInStatePrunesHiddenRegions(t *testing.T) {
	reg := parseOK(t, `screens:
  cart.main:
    title: Cart
    area: shop
    presentation: root
    states: [empty, filled]
    layout:
      - {region: note, kind: text, in: [empty]}
      - region: body
        kind: column
        children:
          - {region: hint, kind: text, in: [empty]}
          - region: items
            kind: list
            in: [filled]
            item: {kind: card, in: [filled]}
          - {region: total, kind: text}
    layouts:
      tablet:
        - {region: side, kind: text, in: [filled]}
        - {region: main, kind: text}
`)
	s := reg.Screens["cart.main"]

	filled, paths := s.InState("filled")
	require.NotSame(t, s, filled)
	require.Len(t, filled.Layout, 1)
	body := filled.Layout[0]
	assert.Equal(t, "body", body.Name)
	require.Len(t, body.Children, 2)
	assert.Equal(t, "items", body.Children[0].Name)
	assert.Nil(t, body.Children[0].In, "kept regions lose their in")
	require.NotNil(t, body.Children[0].Item)
	assert.Equal(t, map[string]string{
		"layout[1]":                  "layout[0]",
		"layout[1].children[1]":      "layout[0].children[0]",
		"layout[1].children[1].item": "layout[0].children[0].item",
		"layout[1].children[2]":      "layout[0].children[1]",
		"layouts.tablet[0]":          "layouts.tablet[0]",
		"layouts.tablet[1]":          "layouts.tablet[1]",
	}, paths)
	assert.Len(t, s.Layout, 2, "the screen itself is not changed")
	assert.Equal(t, []string{"empty"}, s.Layout[0].In)

	again, none := filled.InState("empty")
	assert.Same(t, filled, again, "a drawn state has no in left to prune")
	assert.Nil(t, none)

	empty, _ := s.InState("empty")
	assert.Len(t, empty.Layouts["tablet"], 1)
	items := empty.Layout[1].Children
	require.Len(t, items, 2)
	assert.Equal(t, "hint", items[0].Name)
	assert.Equal(t, "total", items[1].Name)
}

func TestInStateListItemHidden(t *testing.T) {
	reg := parseOK(t, "screens:\n  a.b:\n    title: A\n    area: x\n    presentation: root\n    states: [one, two]\n    layout:\n      - region: l\n        kind: list\n        item: {kind: card, in: [two]}\n")
	one, paths := reg.Screens["a.b"].InState("one")
	assert.Nil(t, one.Layout[0].Item)
	assert.Equal(t, map[string]string{"layout[0]": "layout[0]"}, paths)
}

func TestInStateWithoutIn(t *testing.T) {
	reg := parseOK(t, "screens:\n  a.b:\n    title: A\n    area: x\n    presentation: root\n    layout:\n      - {region: l, kind: text}\n")
	s := reg.Screens["a.b"]
	got, paths := s.InState("anything")
	assert.Same(t, s, got)
	assert.Nil(t, paths)
}
