// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package core

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/c65llc/starboard/internal/design"
)

const motionContract = `{"version": 1,
  "modes": {"motion": {"values": ["standard", "reduced"], "base": "standard"}},
  "tokens": {
    "transition-sheet": {"type": "transition", "value": {"duration": {"value": 0.25, "unit": "s"}, "timingFunction": [0.2, 0, 0, 1]},
      "modes": {"motion:reduced": {"duration": {"value": 0, "unit": "ms"}, "timingFunction": [0, 0, 1, 1]}}},
    "transition-broken": {"type": "transition", "value": {"duration": {"value": 1, "unit": "min"}, "timingFunction": [0, 0, 1, 1]}},
    "breath": {"type": "duration", "value": {"value": 4, "unit": "s"}, "modes": {"motion:reduced": {"value": 6, "unit": "s"}}},
    "breath-broken": {"type": "duration", "value": {"value": 1, "unit": "h"}}
  }}`

func TestPlayMotion(t *testing.T) {
	f := trip(t)
	got, err := PlayMotion(f, nil)
	require.NoError(t, err)
	assert.Equal(t, Motion{Transitions: map[string]design.Transition{}, Durations: map[string]float64{}, Defaults: map[string]string{}, Problems: []string{}}, got, "no design system: nothing to animate")

	f["starboard.yaml"] += "design:\n  path: brand\n  contract: build/tokens.json\n  transitions: {sheet: transition-sheet}\n"
	got, err = PlayMotion(f, nil)
	require.NoError(t, err)
	assert.Equal(t, map[string]string{"sheet": "transition-sheet"}, got.Defaults)
	assert.Empty(t, got.Transitions, "a contract that is not there")
	assert.False(t, got.HasReduced)

	f["brand/build/tokens.json"] = motionContract
	got, err = PlayMotion(f, nil)
	require.NoError(t, err)
	assert.Equal(t, map[string]design.Transition{"transition-sheet": {Duration: 250, Easing: [4]float64{0.2, 0, 0, 1}}}, got.Transitions)
	assert.True(t, got.HasReduced)
	assert.Equal(t, map[string]float64{"breath": 4000}, got.Durations, "duration tokens time after: triggers")
	assert.Equal(t, []string{
		`duration token breath-broken: the unit "h" is not supported; use ms or s`,
		`transition token transition-broken: its duration: the unit "min" is not supported; use ms or s`,
	}, got.Problems)

	got, err = PlayMotion(f, &Theme{Modes: map[string]string{"motion": "reduced"}})
	require.NoError(t, err)
	assert.Equal(t, design.Transition{Easing: [4]float64{0, 0, 1, 1}}, got.Transitions["transition-sheet"])
	assert.Equal(t, 6000.0, got.Durations["breath"], "reduced motion's duration")

	_, err = PlayMotion(Files{"../x": ""}, nil)
	require.ErrorIs(t, err, ErrInvalidPath)
}
