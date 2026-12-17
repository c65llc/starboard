// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package lint

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestRule_state_unknown(t *testing.T) {
	runRule(t, "state-unknown", []ruleCase{
		{
			name: "declared states are fine",
			files: map[string]string{screensYML: screen + `    states: [empty, filled]
    layout:
      - {region: note, kind: text, in: [empty]}
      - {region: list, kind: list, in: [empty, filled]}
`},
		},
		{
			name: "default layout, override and list item",
			files: map[string]string{screensYML: screen + `    states: [empty]
    layout:
      - {region: note, kind: text, in: [empty, filled]}
      - region: list
        kind: list
        item: {kind: card, in: [loading]}
    layouts:
      web-wide:
        - {region: side, kind: text, in: [gone]}
`},
			want: []at{
				{screensYML, 8, "screens.a.one.layout[0].in"},
				{screensYML, 11, "screens.a.one.layout[1].item.in"},
				{screensYML, 14, "screens.a.one.layouts.web-wide[0].in"},
			},
		},
		{
			name: "a screen with no states",
			files: map[string]string{screensYML: screen + `    layout:
      - {region: note, kind: text, in: [empty]}
`},
			want: []at{{screensYML, 7, "screens.a.one.layout[0].in"}},
		},
	})
}

func TestStateUnknownMessages(t *testing.T) {
	p := mkProject(t, with(map[string]string{screensYML: screen + `    layout:
      - {region: note, kind: text, in: [empty]}
`}))
	ds := rule(t, "state-unknown").Run(p, &Context{})
	assert.Equal(t, "in names state empty, which a.one does not declare; add it to the screen's states", ds[0].Message)

	p = mkProject(t, with(map[string]string{screensYML: screen + `    states: [filled, done]
    layout:
      - {region: note, kind: text, in: [empty]}
`}))
	ds = rule(t, "state-unknown").Run(p, &Context{})
	assert.Equal(t, "in names state empty, which a.one does not declare; add it to the screen's states, or name one of filled, done", ds[0].Message)
}
