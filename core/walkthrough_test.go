// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package core

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/c65llc/starboard/internal/config"
	"github.com/c65llc/starboard/internal/render"
)

func TestWalkthroughSteps(t *testing.T) {
	f := trip(t)
	w, err := Walkthrough(f, "add-activity", "phone", nil)
	require.NoError(t, err)
	require.Len(t, w.Steps, 3)

	first := w.Steps[0]
	assert.Equal(t, 1, first.Number)
	assert.Equal(t, "Tap @trip.timeline#add-activity.", first.Text)
	assert.Equal(t, "trip.timeline", first.Screen)
	assert.Equal(t, "add-activity", first.Region)
	assert.Equal(t, "root", first.Presentation)
	assert.Equal(t, "activity.editor", first.Next)
	assert.Equal(t, []string{"If the trip is read-only, the button is hidden."}, first.Branches)
	assert.Contains(t, first.SVG, `stroke="#0B6B4E"`)
	assert.Equal(t, string(render.WireframeHighlighted(screen(t, f, "trip.timeline"), "phone",
		config.DefaultFormFactors["phone"], "add-activity", 1, render.NeutralStyle())), first.SVG)

	second := w.Steps[1]
	assert.Equal(t, "activity.editor", second.Screen)
	assert.Equal(t, "title", second.Region)
	assert.Equal(t, "sheet", second.Presentation)
	assert.Equal(t, "activity.editor", second.Next, "the next step is on the same screen")
	assert.Equal(t, []string{}, second.Branches)
	assert.Contains(t, second.SVG, ">2</text>")

	last := w.Steps[2]
	assert.Equal(t, 3, last.Number)
	assert.Equal(t, "save", last.Region)
	assert.Equal(t, "trip.timeline", last.Next, "Save opens the timeline, though the flow ends here")
	assert.Contains(t, last.SVG, `stroke="#0B6B4E"`)
}

func TestWalkthroughUsesFormFactorLayout(t *testing.T) {
	// The web-wide override has its own add-activity region.
	w, err := Walkthrough(trip(t), "add-activity", "web-wide", nil)
	require.NoError(t, err)
	assert.Contains(t, w.Steps[0].SVG, "Timeline — web-wide")
	assert.Contains(t, w.Steps[0].SVG, `stroke="#0B6B4E"`)
}

func TestWalkthroughStepWithoutRef(t *testing.T) {
	w, err := Walkthrough(trip(t), "browse", "phone", nil)
	require.NoError(t, err)
	require.Len(t, w.Steps, 2)
	assert.Equal(t, "trip.timeline", w.Steps[0].Screen)
	assert.Empty(t, w.Steps[0].Region)
	assert.Empty(t, w.Steps[0].Next, "the next step has no screen")
	assert.NotContains(t, w.Steps[0].SVG, `stroke="#0B6B4E"`, "a reference with no region highlights nothing")
	assert.Contains(t, w.Steps[0].SVG, "<svg")

	bare := w.Steps[1]
	assert.Equal(t, WalkStep{Number: 2, Text: "Scroll through the days.", Branches: []string{}}, bare)
}

func TestWalkthroughUnknownScreen(t *testing.T) {
	f := trip(t)
	f["docs/flows/flows/browse.md"] += "3. Open @trip.nowhere#x.\n"
	w, err := Walkthrough(f, "browse", "phone", nil)
	require.NoError(t, err)
	require.Len(t, w.Steps, 3)
	assert.Equal(t, "trip.nowhere", w.Steps[2].Screen)
	assert.Equal(t, "x", w.Steps[2].Region)
	assert.Empty(t, w.Steps[2].Presentation)
	assert.Empty(t, w.Steps[2].SVG, "an unregistered screen has no wireframe")
}

func TestWalkthroughJSON(t *testing.T) {
	w, err := Walkthrough(trip(t), "browse", "phone", nil)
	require.NoError(t, err)
	w.Steps[0].SVG = "<svg/>"
	assert.JSONEq(t, `{"steps":[
		{"number":1,"text":"Open @trip.timeline.","screen":"trip.timeline","region":"","state":"","presentation":"root","next":"","branches":[],"svg":"<svg/>"},
		{"number":2,"text":"Scroll through the days.","screen":"","region":"","state":"","presentation":"","next":"","branches":[],"svg":""}
	]}`, marshal(t, w))

	empty, err := Walkthrough(Files{
		config.FileName:               "version: 1\n",
		"docs/flows/flows/nothing.md": "---\nid: nothing\ntitle: Nothing\nstatus: shipped\nentry: a.b\n---\n",
	}, "nothing", "phone", nil)
	require.NoError(t, err)
	assert.JSONEq(t, `{"steps":[]}`, marshal(t, empty))
}

func TestWalkthroughErrors(t *testing.T) {
	f := trip(t)
	_, err := Walkthrough(f, "nope", "phone", nil)
	require.ErrorIs(t, err, ErrUnknownFlow)
	assert.EqualError(t, err, "unknown flow: nope; use one of add-activity, browse")

	for _, ff := range []string{"watch", ""} {
		_, err = Walkthrough(f, "add-activity", ff, nil)
		require.ErrorIs(t, err, ErrUnknownFormFactor, "%q", ff)
	}
}

// A walkthrough is drawn in the theme asked for, as Render is (#43): each
// step is the themed highlighted wireframe with its numbered badge, and no
// theme is the neutral one.
func TestWalkthroughThemed(t *testing.T) {
	f := withDesign(t, "")
	neutral, err := Walkthrough(f, "add-activity", "phone", nil)
	require.NoError(t, err)
	plain, err := Walkthrough(trip(t), "add-activity", "phone", nil)
	require.NoError(t, err)
	assert.Equal(t, plain, neutral, "a linked design changes nothing until a theme is asked for")

	w, err := Walkthrough(f, "add-activity", "phone", dark())
	require.NoError(t, err)
	require.Len(t, w.Steps, len(neutral.Steps))
	first := w.Steps[0]
	assert.Contains(t, first.SVG, `fill="#121212"`)
	assert.Contains(t, first.SVG, `stroke="#d48e00" stroke-width="2"`)
	assert.NotContains(t, first.SVG, `#0B6B4E`)
	assert.Contains(t, first.SVG, `class="badge"`)
	for i := range w.Steps {
		assert.Equal(t, neutral.Steps[i].Number, w.Steps[i].Number)
		assert.Equal(t, neutral.Steps[i].Screen, w.Steps[i].Screen)
	}

	// A stale mode falls back to its base, as Render's does.
	base, err := Walkthrough(f, "add-activity", "phone", &Theme{})
	require.NoError(t, err)
	stale, err := Walkthrough(f, "add-activity", "phone", &Theme{Modes: map[string]string{"appearance": "sepia"}})
	require.NoError(t, err)
	assert.Equal(t, base, stale)
}

func TestWalkthroughDrawsTheNamedState(t *testing.T) {
	f := cart()
	f["docs/flows/flows/buy.md"] = "---\nid: buy\ntitle: Buy\nstatus: proposed\nentry: shop.cart\n---\n\n## Steps\n\n" +
		"1. Open @shop.cart.\n2. Tap @shop.cart#checkout~filled.\n3. See @shop.cart~gone.\n"
	w, err := Walkthrough(f, "buy", "phone", nil)
	require.NoError(t, err)
	require.Len(t, w.Steps, 3)
	assert.Empty(t, w.Steps[0].State)
	assert.Contains(t, w.Steps[0].SVG, "hint", "no state draws the first one")
	assert.NotContains(t, w.Steps[0].SVG, "checkout")

	assert.Equal(t, "filled", w.Steps[1].State)
	assert.Contains(t, w.Steps[1].SVG, "checkout")
	assert.NotContains(t, w.Steps[1].SVG, "hint")
	assert.Contains(t, w.Steps[1].SVG, `stroke="#0B6B4E"`, "the region shown in that state is highlighted")

	assert.Equal(t, "gone", w.Steps[2].State)
	assert.Contains(t, w.Steps[2].SVG, "hint", "an undeclared state falls back to the first; state-unknown reports it")

	m, err := Model(f)
	require.NoError(t, err)
	assert.Equal(t, "filled", m.Flows[0].Steps[1].State)
}

// cart is a project whose one screen looks different in each state.
func cart() Files {
	return Files{
		config.FileName: "version: 1\nplatforms:\n  ios:\n    formFactors: [phone]\nareas: [shop]\n",
		"docs/flows/screens.yaml": "screens:\n  shop.cart:\n    title: Cart\n    area: shop\n    presentation: root\n    states: [empty, filled]\n    layout:\n" +
			"      - {region: hint, kind: text, in: [empty]}\n" +
			"      - {region: checkout, kind: action, in: [filled]}\n" +
			"  shop.home:\n    title: Home\n    area: shop\n    presentation: root\n    layout:\n      - {region: hi, kind: text}\n",
	}
}

func TestRenderInState(t *testing.T) {
	f := cart()
	first, err := Render(f, "shop.cart", "", nil)
	require.NoError(t, err)
	assert.Contains(t, first, "<title>Cart (empty) — phone</title>")

	filled, err := RenderInState(f, "shop.cart", "", "checkout", "filled", nil)
	require.NoError(t, err)
	assert.Contains(t, filled, "<title>Cart (filled) — phone</title>")
	assert.Contains(t, filled, `stroke="#0B6B4E"`)

	_, err = RenderInState(f, "shop.cart", "", "", "gone", nil)
	require.ErrorIs(t, err, ErrUnknownState)
	assert.EqualError(t, err, "unknown state: gone; use one of empty, filled")
	_, err = RenderInState(f, "shop.home", "", "", "gone", nil)
	assert.EqualError(t, err, "unknown state: gone; shop.home declares no states, so leave the state out")

	l, err := RenderLayoutInState(f, "shop.cart", "phone", "filled", nil)
	require.NoError(t, err)
	require.Len(t, l.Regions, 2)
	assert.False(t, l.Regions[0].Shown)
	assert.True(t, l.Regions[1].Shown)
	_, err = RenderLayoutInState(f, "shop.cart", "phone", "gone", nil)
	require.ErrorIs(t, err, ErrUnknownState)

	got, err := RenderMany(f, []RenderReq{{Screen: "shop.cart", State: "filled"}, {Screen: "shop.cart", State: "gone"}}, nil)
	require.NoError(t, err)
	assert.Equal(t, "filled", got[0].State)
	assert.Contains(t, got[0].SVG, "(filled)")
	assert.Contains(t, got[1].Error, "unknown state")
}

func TestWalkthroughPointsAtTheRegionToActOn(t *testing.T) {
	const registry = `screens:
  shop.cart:
    title: Cart
    area: trip
    presentation: root
    layout:
      - region: continue
        kind: button
        to: shop.review
      - region: tabs
        kind: tabs
        items:
          - label: Home
            to: shop.home
          - label: Review
            to: shop.review
          - label: Cart
            to: shop.cart
      - region: list
        kind: list
        item:
          kind: row
          children:
            - region: open
              kind: button
              on:
                - trigger: tap
                  action: navigate
                  to: shop.home
  shop.review: {title: Review, area: trip, presentation: root}
  shop.home: {title: Home, area: trip, presentation: root}
`
	for name, tc := range map[string]struct{ steps, region, state, next string }{
		"first region on the step's screen": {"1. On @shop.cart, choose @shop.cart#continue to open @shop.review.\n", "continue", "", "shop.review"},
		"region on the next line":           {"1. On @shop.cart,\n   choose @shop.cart#continue~full.\n", "continue", "full", "shop.review"},
		"region of another screen":          {"1. Leave @shop.cart for @shop.review#title.\n", "", "", ""},
		"the link the text names":           {"1. In @shop.cart#tabs choose Home to open @shop.home.\n2. On @shop.review, read.\n", "tabs", "", "shop.home"},
		"several links, none named":         {"1. Use @shop.cart#tabs.\n2. On @shop.review, read.\n", "tabs", "", "shop.review"},
		"a region linking to its screen":    {"1. Choose @shop.cart#tabs to open @shop.home.\n2. On @shop.review, read.\n", "tabs", "", "shop.home"},
		"the region after its screen":       {"1. On @shop.cart, use @shop.cart#tabs to open @shop.home.\n", "tabs", "", "shop.home"},
		"back to the same screen":           {"1. Choose @shop.cart#tabs to reload @shop.cart.\n2. On @shop.review, read.\n", "tabs", "", "shop.cart"},
		"a link inside the region":          {"1. Pick a row in @shop.cart#list.\n2. On @shop.review, read.\n", "list", "", "shop.home"},
	} {
		t.Run(name, func(t *testing.T) {
			f := trip(t)
			f["docs/flows/screens.yaml"] = registry
			f["docs/flows/flows/buy.md"] = "---\nid: buy\ntitle: Buy\nstatus: shipped\nentry: shop.cart\n---\n\n## Steps\n\n" + tc.steps
			w, err := Walkthrough(f, "buy", "phone", nil)
			require.NoError(t, err)
			first := w.Steps[0]
			assert.Equal(t, "shop.cart", first.Screen)
			assert.Equal(t, tc.region, first.Region)
			assert.Equal(t, tc.state, first.State)
			assert.Equal(t, tc.next, first.Next)
		})
	}
}
