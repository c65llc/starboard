// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package design

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const motionContract = `{"version": 1,
  "modes": {"motion": {"values": ["standard", "reduced"], "base": "standard"}, "density": {"values": ["comfortable", "compact"], "base": "comfortable"}},
  "tokens": {
    "transition-sheet": {"type": "transition", "value": {"duration": {"value": 0.25, "unit": "s"}, "delay": {"value": 20, "unit": "ms"}, "timingFunction": [0.2, 0, 0, 1]},
      "modes": {"motion:reduced": {"duration": {"value": 0, "unit": "ms"}, "timingFunction": [0, 0, 1, 1]}}},
    "transition-pop": {"type": "transition", "value": {"duration": {"value": 150, "unit": "ms"}, "timingFunction": [0.3, 1.3, 0.6, 1]}},
    "motion-duration": {"type": "duration", "value": {"value": 1, "unit": "s"}, "modes": {"motion:reduced": {"value": 4, "unit": "s"}}},
    "breath-fast": {"type": "duration", "value": {"value": 400, "unit": "ms"}},
    "bad-breath": {"type": "duration", "value": {"value": -1, "unit": "s"}},
    "bad-type": {"type": "transition", "value": "fast"},
    "bad-duration": {"type": "transition", "value": {"duration": {"value": 1, "unit": "min"}, "timingFunction": [0, 0, 1, 1]}},
    "bad-delay": {"type": "transition", "value": {"duration": {"value": 1, "unit": "s"}, "delay": {"value": -1, "unit": "ms"}, "timingFunction": [0, 0, 1, 1]}},
    "no-duration": {"type": "transition", "value": {"timingFunction": [0, 0, 1, 1]}},
    "bad-curve": {"type": "transition", "value": {"duration": {"value": 1, "unit": "s"}, "timingFunction": [0, 0, 1]}},
    "bad-x": {"type": "transition", "value": {"duration": {"value": 1, "unit": "s"}, "timingFunction": [1.2, 0, 1, 1]}},
    "null-curve": {"type": "transition", "value": {"duration": {"value": 1, "unit": "s"}, "timingFunction": [null, null, null, null]}},
    "overflow": {"type": "transition", "value": {"duration": {"value": 1e308, "unit": "s"}, "timingFunction": [0, 0, 1, 1]}},
    "bad-mode": {"type": "transition", "value": {"duration": {"value": 1, "unit": "s"}, "timingFunction": [0, 0, 1, 1]},
      "modes": {"motion:reduced": {"duration": {"value": 1, "unit": "min"}, "timingFunction": [0, 0, 1, 1]}}}
  }}`

func TestDurations(t *testing.T) {
	c, err := Parse([]byte(motionContract))
	require.NoError(t, err)
	got, problems := Durations(c, nil)
	assert.Equal(t, map[string]float64{"motion-duration": 1000, "breath-fast": 400}, got)
	assert.Equal(t, []Problem{{Role: "duration", Token: "bad-breath", Kind: "invalid", Message: "the duration is negative"}}, problems)

	reduced, _ := Durations(c, map[string]string{"motion": "reduced"})
	assert.Equal(t, 4000.0, reduced["motion-duration"], "a mode's value")
	assert.Equal(t, 400.0, reduced["breath-fast"], "a token with no reduced value keeps its own")

	none, problems := Durations(nil, nil)
	assert.Empty(t, none)
	assert.Empty(t, problems)
}

func TestTransitions(t *testing.T) {
	c, err := Parse([]byte(motionContract))
	require.NoError(t, err)
	got, problems := Transitions(c, nil)
	assert.Equal(t, map[string]Transition{
		"transition-sheet": {Duration: 250, Delay: 20, Easing: [4]float64{0.2, 0, 0, 1}},
		"transition-pop":   {Duration: 150, Easing: [4]float64{0.3, 1.3, 0.6, 1}},
		"bad-mode":         {Duration: 1000, Easing: [4]float64{0, 0, 1, 1}},
	}, got)
	messages := map[string]string{}
	for _, p := range problems {
		assert.Equal(t, "transition", p.Role)
		assert.Equal(t, "invalid", p.Kind)
		messages[p.Token] = p.Message
	}
	assert.Equal(t, map[string]string{
		"bad-type":     "the value is not a transition",
		"bad-duration": `its duration: the unit "min" is not supported; use ms or s`,
		"bad-delay":    "its delay: the duration is negative",
		"no-duration":  "its duration: the value is not a duration",
		"bad-curve":    "its timing function is not four numbers",
		"bad-x":        "its timing function's x values are outside 0 to 1",
		"overflow":     "its duration: the duration is too long",
		"null-curve":   "its timing function is not four numbers",
	}, messages, "bad-mode's base value reads")

	reduced, _ := Transitions(c, map[string]string{"motion": "reduced"})
	assert.Equal(t, Transition{Easing: [4]float64{0, 0, 1, 1}}, reduced["transition-sheet"])
	assert.Equal(t, got["transition-pop"], reduced["transition-pop"], "a token with no reduced value keeps its own")
	assert.NotContains(t, reduced, "bad-mode")

	none, problems := Transitions(nil, nil)
	assert.Empty(t, none)
	assert.Empty(t, problems)
}

func TestTransitionInvalid(t *testing.T) {
	c, err := Parse([]byte(motionContract))
	require.NoError(t, err)
	assert.NoError(t, TransitionInvalid(c.Tokens["transition-sheet"]))
	assert.EqualError(t, TransitionInvalid(c.Tokens["overflow"]), "its duration: the duration is too long")
	assert.EqualError(t, TransitionInvalid(c.Tokens["bad-mode"]), `in mode motion:reduced, its duration: the unit "min" is not supported; use ms or s`)
}

func TestHasReducedMotion(t *testing.T) {
	c, err := Parse([]byte(motionContract))
	require.NoError(t, err)
	assert.True(t, HasReducedMotion(c))
	assert.False(t, HasReducedMotion(nil))
	c, err = Parse([]byte(`{"version": 1, "modes": {"motion": {"values": ["standard"], "base": "standard"}, "appearance": {"values": ["light"], "base": "light"}}, "tokens": {}}`))
	require.NoError(t, err)
	assert.False(t, HasReducedMotion(c))
}
