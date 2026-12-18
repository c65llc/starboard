// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package lint

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/c65llc/starboard/internal/project"
)

// motionContract has a transition, a duration and a typeless token.
const motionContract = `{"version":1,"modes":{},"tokens":{
"sheet-enter":{"type":"transition","value":{"duration":{"value":200,"unit":"ms"},"delay":{"value":0,"unit":"ms"},"timingFunction":[0.2,0,0,1]}},
"fast":{"type":"duration","value":{"value":100,"unit":"ms"}},
"odd":{"value":1}}}`

const transitionScreens = `screens:
  a.one:
    title: A
    area: trip
    presentation: root
    layout:
      - {region: ok, kind: action, to: a.one, transition: "@token:sheet-enter"}
      - {region: dur, kind: action, to: a.one, transition: "@token:fast"}
      - region: tabs
        kind: tabs
        items:
          - {label: X, to: a.one, transition: "@token:gone"}
          - {label: Y, on: [{trigger: tap, to: a.one, transition: "@token:odd"}]}
      - region: card
        widget: promo
        on: [{trigger: hover, action: toggle, transition: "@token:also-gone"}]
widgets:
  promo:
    title: Promo
    layout:
      - region: root
        kind: card
        on: [{trigger: tap, action: toggle, transition: "@token:missing"}]
`

func TestRule_transition_token_missing(t *testing.T) {
	cfg := designConfig("  transitions:\n    sheet: sheet-enter\n    push: fast\n")
	files := designFiles(t, cfg, map[string]string{contractPath: motionContract, screensYML: transitionScreens, flowFile: ""})
	cfgLines := strings.Count(cfg, "\n")
	assert.Equal(t, []at{
		{screensYML, 8, "screens.a.one.layout[1].transition"},
		{screensYML, 12, "screens.a.one.layout[2].items[0].transition"},
		{screensYML, 13, "screens.a.one.layout[2].items[1].on[0].transition"},
		{screensYML, 16, "screens.a.one.layout[3].on[0].transition"},
		{screensYML, 23, "widgets.promo.layout[0].on[0].transition"},
		{cfgFile, cfgLines, "design.transitions.push"},
	}, runDesign(t, "transition-token-missing", files))

	p := mkProject(t, with(files))
	ds := rule(t, "transition-token-missing").Run(p, &Context{})
	msgs := map[string]string{}
	for _, d := range ds {
		msgs[d.Path] = d.Message
	}
	assert.Contains(t, msgs["screens.a.one.layout[1].transition"], "fast, which is a duration token, not a transition")
	assert.Contains(t, msgs["screens.a.one.layout[2].items[1].on[0].transition"], "odd, which is a typeless token")
	assert.Contains(t, msgs["screens.a.one.layout[2].items[0].transition"], "gone, which the design system's contract does not have")
	assert.Contains(t, msgs["design.transitions.push"], "design.transitions.push names token fast")
}

func TestRule_transition_token_missing_without_design(t *testing.T) {
	p := mkProject(t, with(map[string]string{screensYML: transitionScreens, flowFile: ""}))
	require.Empty(t, rule(t, "transition-token-missing").Run(p, &Context{}))
}

func TestRule_transition_token_missing_cyclic_widget(t *testing.T) {
	screensWithCycle := `screens:
  a.one:
    title: A
    area: trip
    presentation: root
    layout:
      - {region: loop, widget: ping}
widgets:
  ping:
    title: Ping
    layout:
      - region: root
        kind: card
        on: [{trigger: tap, action: toggle, transition: "@token:sheet-enter"}]
        children:
          - {region: back, widget: pong}
  pong:
    title: Pong
    layout:
      - {region: root, kind: card, children: [{region: again, widget: ping}]}
`
	files := designFiles(t, designConfig(""), map[string]string{contractPath: motionContract, screensYML: screensWithCycle, flowFile: ""})
	fsys := project.MemFS{}
	for name, data := range with(files) {
		fsys[name] = []byte(data)
	}
	p, _, err := project.Load(fsys) // widget-cycle is a load diagnostic
	require.NoError(t, err)
	assert.Empty(t, rule(t, "transition-token-missing").Run(p, &Context{}), "a cyclic instance keeps its own on and does not panic")
}

func TestBaseWidgetTransitions(t *testing.T) {
	files, line := withBase(designFiles(t, designConfig(""), map[string]string{contractPath: motionContract}), "")
	shell := strings.Replace(shellWidgets,
		"        style: {surface: header-bg}\n",
		"        on: [{trigger: tap, action: toggle, transition: \"@token:gone\"}]\n", 1)
	files[".starboard/base/shell/screens.yaml"] = shell
	digest := project.BaseDigest(map[string][]byte{"screens.yaml": []byte(shell)})
	files[project.LockFile] = string(project.LockFor(project.BaseInfo{Name: "shell", Repo: "../shell", Commit: basePin, Digest: digest}))
	files[screensYML] = strings.Replace(transitionScreens, "    layout:\n", "    layout:\n      - {region: shell-top, widget: app-header}\n", 1)
	p := mkProject(t, with(files))
	var got []string
	for _, d := range rule(t, "transition-token-missing").Run(p, &Context{}) {
		if d.Path == "extends" {
			assert.Equal(t, line, d.Line)
			got = append(got, d.Message)
		}
	}
	require.Len(t, got, 1)
	assert.Contains(t, got[0], `base widget app-header (base "shell") has a transition at layout[0].on[0].transition that names token gone`)
}

func TestRule_transition_token_missing_once_per_widget(t *testing.T) {
	screensYAML := `screens:
  a.one:
    title: A
    area: trip
    presentation: root
    layout:
      - {region: first, widget: menu}
      - {region: second, widget: menu, on: [{trigger: focus, action: toggle, transition: "@token:fast"}]}
widgets:
  menu:
    title: Menu
    layout:
      - region: root
        kind: tabs
        to: a.one
        transition: "@token:gone"
        items:
          - {label: X, to: a.one, transition: "@token:odd"}
`
	files := designFiles(t, designConfig(""), map[string]string{contractPath: motionContract, screensYML: screensYAML, flowFile: ""})
	assert.Equal(t, []at{
		{screensYML, 8, "screens.a.one.layout[1].on[0].transition"},
		{screensYML, 13, "widgets.menu.layout[0].transition"},
		{screensYML, 18, "widgets.menu.layout[0].items[0].transition"},
	}, runDesign(t, "transition-token-missing", files))
}

func TestRule_transition_token_missing_unreadable_value(t *testing.T) {
	contract := `{"version":1,"modes":{"motion":{"values":["standard","reduced"],"base":"standard"}},"tokens":{
"broken":{"type":"transition","value":{"duration":{"value":1,"unit":"min"},"timingFunction":[0,0,1,1]}},
"reduced-broken":{"type":"transition","value":{"duration":{"value":1,"unit":"s"},"timingFunction":[0,0,1,1]},
  "modes":{"motion:reduced":{"duration":{"value":1e308,"unit":"s"},"timingFunction":[0,0,1,1]}}}}}`
	cfg := designConfig("  transitions:\n    sheet: broken\n    push: reduced-broken\n")
	files := designFiles(t, cfg, map[string]string{contractPath: contract, screensYML: "screens: {}\n", flowFile: ""})
	p := mkProject(t, with(files))
	msgs := map[string]string{}
	for _, d := range rule(t, "transition-token-missing").Run(p, &Context{}) {
		msgs[d.Path] = d.Message
	}
	assert.Equal(t, map[string]string{
		"design.transitions.sheet": `design.transitions.sheet names token broken, whose value Play cannot read: its duration: the unit "min" is not supported; use ms or s; fix the token in the design system and rebuild the contract`,
		"design.transitions.push":  "design.transitions.push names token reduced-broken, whose value Play cannot read: in mode motion:reduced, its duration: the duration is too long; fix the token in the design system and rebuild the contract",
	}, msgs)
}
