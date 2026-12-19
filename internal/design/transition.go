// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package design

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"slices"
)

// Transition is a transition token's value as Play animates it: how long it
// runs and waits first, in milliseconds, and its cubic Bézier timing
// function's control points x1, y1, x2, y2.
type Transition struct {
	Duration float64    `json:"duration"`
	Delay    float64    `json:"delay"`
	Easing   [4]float64 `json:"easing"`
}

// MotionAxis is the mode axis a design system says how much things move on,
// and Reduced its value for people who ask for less motion.
const (
	MotionAxis = "motion"
	Reduced    = "reduced"
)

// HasReducedMotion reports whether c has a motion axis with a reduced value.
func HasReducedMotion(c *Contract) bool {
	if c == nil {
		return false
	}
	for _, a := range c.Axes {
		if a.Name == MotionAxis {
			for _, v := range a.Values {
				if v == Reduced {
					return true
				}
			}
		}
	}
	return false
}

// Transitions resolves every transition token of c for modes, as Resolve
// resolves a role: the axes modes names take its value, the rest their base.
// A token whose value does not parse is left out, with a Problem saying
// why; Role is "transition".
func Transitions(c *Contract, modes map[string]string) (map[string]Transition, []Problem) {
	out := map[string]Transition{}
	if c == nil {
		return out, nil
	}
	active := ResolveModes(c, modes)
	var problems []Problem
	for name, t := range c.Tokens {
		if t.Type != "transition" {
			continue
		}
		v, err := transitionValue(pick(t, active))
		if err != nil {
			problems = append(problems, Problem{Role: "transition", Token: name, Kind: "invalid", Message: err.Error()})
			continue
		}
		out[name] = v
	}
	return out, problems
}

// Durations resolves every duration token of c for modes, in milliseconds,
// as Transitions resolves transition tokens. A token whose value does not
// parse is left out, with a Problem saying why; Role is "duration".
func Durations(c *Contract, modes map[string]string) (map[string]float64, []Problem) {
	out := map[string]float64{}
	if c == nil {
		return out, nil
	}
	active := ResolveModes(c, modes)
	var problems []Problem
	for name, t := range c.Tokens {
		if t.Type != "duration" {
			continue
		}
		v, err := durationValue(pick(t, active))
		if err != nil {
			problems = append(problems, Problem{Role: "duration", Token: name, Kind: "invalid", Message: err.Error()})
			continue
		}
		out[name] = v
	}
	return out, problems
}

// TransitionInvalid says why Play cannot read transition token t, in its
// base value or in any mode's (the mode named first), or returns nil when
// every value parses.
func TransitionInvalid(t Token) error {
	if _, err := transitionValue(t.Value); err != nil {
		return err
	}
	keys := make([]string, 0, len(t.Modes))
	for k := range t.Modes {
		keys = append(keys, k)
	}
	slices.Sort(keys)
	for _, k := range keys {
		if _, err := transitionValue(t.Modes[k]); err != nil {
			return fmt.Errorf("in mode %s, %w", k, err)
		}
	}
	return nil
}

func transitionValue(raw json.RawMessage) (Transition, error) {
	var v struct {
		Duration       json.RawMessage `json:"duration"`
		Delay          json.RawMessage `json:"delay"`
		TimingFunction []*float64      `json:"timingFunction"`
	}
	if err := json.Unmarshal(raw, &v); err != nil {
		return Transition{}, errors.New("the value is not a transition")
	}
	duration, err := durationValue(v.Duration)
	if err != nil {
		return Transition{}, fmt.Errorf("its duration: %w", err)
	}
	var delay float64
	if len(v.Delay) > 0 {
		if delay, err = durationValue(v.Delay); err != nil {
			return Transition{}, fmt.Errorf("its delay: %w", err)
		}
	}
	// Pointers tell a null, which JSON would otherwise read as 0, from a number.
	if len(v.TimingFunction) != 4 || slices.Contains(v.TimingFunction, nil) {
		return Transition{}, errors.New("its timing function is not four numbers")
	}
	var easing [4]float64
	for i, n := range v.TimingFunction {
		easing[i] = *n
	}
	if easing[0] < 0 || easing[0] > 1 || easing[2] < 0 || easing[2] > 1 {
		return Transition{}, errors.New("its timing function's x values are outside 0 to 1")
	}
	return Transition{Duration: duration, Delay: delay, Easing: easing}, nil
}

// durationValue is a DTCG duration in milliseconds.
func durationValue(raw json.RawMessage) (float64, error) {
	var v struct {
		Value *float64
		Unit  string
	}
	if err := json.Unmarshal(raw, &v); err != nil || v.Value == nil {
		return 0, errors.New("the value is not a duration")
	}
	if *v.Value < 0 {
		return 0, errors.New("the duration is negative")
	}
	var ms float64
	switch v.Unit {
	case "ms":
		ms = *v.Value
	case "s":
		ms = *v.Value * 1000
	default:
		return 0, fmt.Errorf("the unit %q is not supported; use ms or s", v.Unit)
	}
	// A value in seconds can be finite and still overflow in milliseconds.
	if math.IsInf(ms, 0) || math.IsNaN(ms) {
		return 0, errors.New("the duration is too long")
	}
	return ms, nil
}
