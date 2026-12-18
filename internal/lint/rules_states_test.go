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

func TestRule_state_unknown_interactions(t *testing.T) {
	runRule(t, "state-unknown", []ruleCase{
		{
			name: "set-state and navigate into a state",
			files: map[string]string{screensYML: screen + `    states: [empty, filled]
    layout:
      - region: add
        kind: action
        on:
          - {trigger: tap, action: set-state, state: filled}
          - {trigger: long-press, action: set-state, state: busy}
          - {trigger: "key:o", action: open, to: a.two, state: open}
          - {trigger: "key:p", action: open, to: a.two, state: shut}
          - {trigger: "key:q", action: open, to: no.where, state: shut}
      - region: tabs
        kind: tabs
        items:
          - {label: X, on: [{trigger: tap, action: set-state, state: gone}]}
  a.two:
    title: Two
    area: trip
    presentation: sheet
    states: [open]
`},
			want: []at{
				{screensYML, 12, "screens.a.one.layout[0].on[1].state"},
				{screensYML, 14, "screens.a.one.layout[0].on[3].state"},
				{screensYML, 19, "screens.a.one.layout[1].items[0].on[0].state"},
			},
		},
	})
}

func TestRule_action_target_unknown(t *testing.T) {
	runRule(t, "action-target-unknown", []ruleCase{
		{
			name: "targets in the same tree only",
			files: map[string]string{screensYML: screen + `    layout:
      - region: item
        kind: card
        on:
          - {trigger: swipe-left, action: reveal, target: remove}
          - {trigger: tap, action: scroll-to, target: side}
        children:
          - {region: remove, kind: action}
    layouts:
      web-wide:
        - region: side
          kind: nav
          items:
            - {label: Top, on: [{trigger: tap, action: scroll-to, target: item}]}
`},
			want: []at{
				{screensYML, 11, "screens.a.one.layout[0].on[1].target"},
				{screensYML, 19, "screens.a.one.layouts.web-wide[0].items[0].on[0].target"},
			},
		},
	})
}

// An on entry's to is a link like a region's: edge-unresolved checks it.
func TestRule_edge_unresolved_on(t *testing.T) {
	runRule(t, "edge-unresolved", []ruleCase{
		{
			name: "on entries of a region and a nav item",
			files: map[string]string{screensYML: screen + `    layout:
      - region: go
        kind: action
        on: [{trigger: long-press, action: open, to: no.menu}]
      - region: tabs
        kind: tabs
        items:
          - {label: X, on: [{trigger: hover, action: open, to: a.one}, {trigger: tap, to: no.where}]}
`},
			want: []at{
				{screensYML, 9, "screens.a.one.layout[0].on[0]"},
				{screensYML, 13, "screens.a.one.layout[1].items[0].on[1]"},
			},
		},
	})
}

func TestRule_state_unknown_flow_refs(t *testing.T) {
	front := "id: add-activity\ntitle: T\nstatus: proposed\nentry: a.one\n"
	runRule(t, "state-unknown", []ruleCase{
		{
			name: "a flow names a state its screen lacks",
			files: map[string]string{
				screensYML: screen + `    states: [empty, filled]
    layout:
      - {region: note, kind: text}
`,
				flowFile: flow(front,
					"1. Open @a.one~filled.\n2. See @a.one#note~busy.\n3. Open @no.where~gone and @a.one.\n"),
			},
			want: []at{{flowFile, 9, ""}},
		},
	})
	p := mkProject(t, with(map[string]string{
		screensYML: screen + "    layout:\n      - {region: note, kind: text}\n",
		flowFile:   flow(front, "Open @a.one~empty.\n"),
	}))
	ds := rule(t, "state-unknown").Run(p, &Context{})
	assert.Equal(t, "@a.one~empty: a.one does not declare state empty; add it to the screen's states", ds[0].Message)
}
