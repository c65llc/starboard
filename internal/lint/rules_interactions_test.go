// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package lint

import (
	"testing"

	"github.com/stretchr/testify/assert"

	"github.com/c65llc/starboard/internal/registry"
)

// oneScreen is a quality-fixture registry of one root screen a.one, with
// fields appended at four spaces.
const oneScreen = `screens:
  a.one:
    title: A
    area: trip
    purpose: A screen.
    presentation: root
`

func TestRule_state_unreachable(t *testing.T) {
	runQuality(t, "state-unreachable", []ruleCase{
		{
			name: "states as notes, in a project that sets none",
			files: map[string]string{screensYML: oneScreen + `    states: [empty, ended]
`},
		},
		{
			name: "set on the screen, opened from another, or neither",
			files: map[string]string{screensYML: oneScreen + `    states: [empty, filled, ended, archived]
    layout:
      - region: add
        kind: action
        on: [{trigger: tap, action: set-state, state: filled}]
      - region: go
        kind: action
        on: [{trigger: tap, action: open, to: a.two, state: open}]
  a.two:
    title: Two
    area: trip
    presentation: sheet
    states: [closed, open]
    layout:
      - {region: back, kind: action, on: [{trigger: tap, to: a.one, state: ended}]}
`},
			want: []at{{screensYML, 7, "screens.a.one.states"}},
		},
	})
}

const inputConfig = `version: 1
platforms:
  ios:
    formFactors: [phone]
  mac:
    formFactors: [desktop]
  web:
    formFactors: [web-wide]
areas: [trip]
`

func TestRule_trigger_platform_mismatch(t *testing.T) {
	runQuality(t, "trigger-platform-mismatch", []ruleCase{
		{
			name: "touch-only, desktop-only and web screens",
			files: map[string]string{cfgFile: inputConfig, flowFile: "", screensYML: `screens:
  a.phone:
    title: Phone
    area: trip
    presentation: root
    platforms: [ios]
    platformNote: phone only
    layout:
      - region: card
        kind: card
        on:
          - {trigger: hover, action: toggle}
          - {trigger: "key:escape", action: back}
          - {trigger: swipe-left, action: back}
      - region: noted
        kind: card
        platformNote: an iPad keyboard
        on: [{trigger: "key:k", action: toggle}]
  a.mac:
    title: Mac
    area: trip
    presentation: root
    platforms: [mac]
    platformNote: mac only
    layout:
      - region: card
        kind: card
        on:
          - {trigger: swipe-up, action: toggle}
          - {trigger: hover, action: toggle}
  a.web:
    title: Web
    area: trip
    presentation: root
    platforms: [web]
    platformNote: web only
    layout:
      - {region: card, kind: card, on: [{trigger: hover, action: toggle}, {trigger: swipe-up, action: toggle}]}
`},
			want: []at{
				{screensYML, 12, "screens.a.phone.layout[0].on[0].trigger"},
				{screensYML, 13, "screens.a.phone.layout[0].on[1].trigger"},
				{screensYML, 29, "screens.a.mac.layout[0].on[0].trigger"},
			},
		},
	})
}

func TestTriggerPlatformMismatchMessages(t *testing.T) {
	assert.Equal(t, "hover", triggerWord("hover"))
	assert.Equal(t, "keyboard for key:escape", triggerWord("key:escape"))
}

func TestRule_gesture_without_alternative(t *testing.T) {
	runQuality(t, "gesture-without-alternative", []ruleCase{
		{
			name: "alternatives by entry, by link and per layout",
			files: map[string]string{screensYML: oneScreen + `    layout:
      - region: item
        kind: card
        on:
          - {trigger: swipe-left, action: reveal, target: remove}
          - {trigger: long-press, action: reveal, target: remove}
          - {trigger: swipe-right, action: set-state, state: done}
          - {trigger: drag, action: navigate, to: a.two}
          - {trigger: swipe-down, action: dismiss}
        children:
          - {region: remove, kind: action}
      - region: tabs
        kind: tabs
        items:
          - {label: Two, to: a.two}
    layouts:
      web-wide:
        - region: item
          kind: card
          on: [{trigger: swipe-left, action: reveal, target: remove}]
          children:
            - {region: remove, kind: action}
  a.two:
    title: Two
    area: trip
    purpose: Two.
    presentation: sheet
`},
			want: []at{
				{screensYML, 13, "screens.a.one.layout[0].on[2].trigger"},
				{screensYML, 15, "screens.a.one.layout[0].on[4].trigger"},
				{screensYML, 26, "screens.a.one.layouts.web-wide[0].on[0].trigger"},
			},
		},
		{
			name: "a timed entry is no alternative",
			files: map[string]string{screensYML: oneScreen + `    layout:
      - region: offers
        kind: carousel
        on:
          - {trigger: swipe-left, action: scroll-to, target: b}
          - {trigger: "after:5s", action: scroll-to, target: b}
          - {trigger: tap, action: toggle}
        children:
          - {region: b, kind: card}
`},
			want: []at{{screensYML, 11, "screens.a.one.layout[0].on[0].trigger"}},
		},
		{
			name: "an alternative counts only in the states it shows in",
			files: map[string]string{screensYML: oneScreen + `    states: [ready, done]
    layout:
      - region: task
        kind: card
        in: [ready]
        on: [{trigger: swipe-right, action: set-state, state: done}]
      - region: undo
        kind: action
        in: [done]
        on: [{trigger: tap, action: set-state, state: done}]
      - region: menu
        kind: card
        children:
          - region: inner
            kind: card
            on: [{trigger: swipe-left, action: set-state, state: ready}]
          - region: back
            kind: action
            in: [ready, done]
            on: [{trigger: tap, action: set-state, state: ready}]
`},
			want: []at{{screensYML, 12, "screens.a.one.layout[0].on[0].trigger"}},
		},
		{
			name: "a toggle is an alternative only on the same control",
			files: map[string]string{screensYML: oneScreen + `    layout:
      - region: details
        kind: card
        on:
          - {trigger: swipe-down, action: toggle}
      - region: switch
        kind: action
        on: [{trigger: tap, action: toggle}]
      - region: panel
        kind: card
        on:
          - {trigger: swipe-up, action: toggle}
          - {trigger: tap, action: toggle}
`},
			want: []at{{screensYML, 11, "screens.a.one.layout[0].on[0].trigger"}},
		},
		{
			name: "naming the state a screen opens in changes nothing",
			files: map[string]string{screensYML: oneScreen + `    layout:
      - region: row
        kind: card
        to: a.two
        on:
          - {trigger: swipe-left, action: navigate, to: a.two, state: list}
          - {trigger: swipe-right, action: navigate, to: a.two, state: map}
  a.two:
    title: Two
    area: trip
    purpose: Two.
    presentation: push
    states: [list, map]
`},
			want: []at{{screensYML, 13, "screens.a.one.layout[0].on[1].trigger"}},
		},
	})
}

func TestDescribe(t *testing.T) {
	assert.Equal(t, "navigate to a.b", describe(registry.Interaction{Action: "navigate", To: "a.b"}))
	assert.Equal(t, "set state done", describe(registry.Interaction{Action: "set-state", State: "done"}))
	assert.Equal(t, "reveal x", describe(registry.Interaction{Action: "reveal", Target: "x"}))
	assert.Equal(t, "dismiss", describe(registry.Interaction{Action: "dismiss"}))
}

func TestRule_after_without_pause(t *testing.T) {
	runQuality(t, "after-without-pause", []ruleCase{
		{
			name: "advancing content with and without a pause",
			files: map[string]string{screensYML: oneScreen + `    states: [playing, paused]
    layout:
      - region: offers
        kind: carousel
        on:
          - {trigger: "after:5s", action: scroll-to, target: b}
        children:
          - {region: a, kind: card}
          - {region: b, kind: card}
      - region: held
        kind: carousel
        on:
          - {trigger: "after:5s", action: set-state, state: playing}
          - {trigger: focus, action: set-state, state: paused}
      - region: splash
        kind: card
        on: [{trigger: "after:2s", action: navigate, to: a.one}]
      - region: list
        kind: list
        item: {kind: card, on: [{trigger: "after:1s", action: toggle}]}
`},
			want: []at{
				{screensYML, 12, "screens.a.one.layout[0].on[0].trigger"},
				{screensYML, 26, "screens.a.one.layout[3].item.on[0].trigger"},
			},
		},
		{
			name: "a nav item's own entries, not its region's",
			files: map[string]string{screensYML: oneScreen + `    layout:
      - region: tabs
        kind: tabs
        on: [{trigger: tap, action: toggle}]
        items:
          - label: News
            on:
              - {trigger: "after:5s", action: toggle}
              - {trigger: focus, action: toggle}
          - label: Live
            on: [{trigger: "after:5s", action: toggle}]
`},
			want: []at{{screensYML, 17, "screens.a.one.layout[0].items[1].on[0].trigger"}},
		},
	})
}
