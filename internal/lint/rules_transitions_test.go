// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package lint

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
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
