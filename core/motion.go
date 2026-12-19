// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package core

import (
	"maps"
	"slices"

	"github.com/c65llc/starboard/internal/design"
)

// Motion is what Play animates with: the linked design system's transition
// tokens, resolved for a theme's modes, by token name; the transition each
// presentation uses when a link names none (design.transitions, token names
// without @token:); and whether the design system has a reduced value on
// its motion axis, so that asking for theme mode motion: reduced resolves
// the tokens for less motion. A project with no design system, or none
// whose contract reads, has no transitions; Play then cuts without
// animating.
type Motion struct {
	Transitions map[string]design.Transition `json:"transitions"`
	Defaults    map[string]string            `json:"defaults"`
	HasReduced  bool                         `json:"hasReduced"`
	// Durations are the design system's duration tokens, resolved for the
	// same modes, in milliseconds by token name: the delays of after:
	// triggers that name a token.
	Durations map[string]float64 `json:"durations"`
	// Problems say, one per token, why a transition or duration token was
	// left out of Transitions or Durations, so that a link naming it, which
	// then cuts, or an after: trigger naming it, which then never fires, can
	// be traced.
	Problems []string `json:"problems"`
}

// PlayMotion returns f's Motion for theme, nil being the design system's
// base modes. A token whose value does not parse is left out, with a
// Problem saying why (lint's transition-token-missing reports it too); Play
// treats a link naming it as naming none.
func PlayMotion(f Files, theme *Theme) (Motion, error) {
	p, err := loadAny(f)
	if err != nil {
		return Motion{}, err
	}
	out := Motion{Transitions: map[string]design.Transition{}, Durations: map[string]float64{}, Defaults: map[string]string{}, Problems: []string{}}
	d := p.Config.Design
	if d == nil {
		return out, nil
	}
	maps.Copy(out.Defaults, d.Transitions)
	o, _ := openDesign(p.FS, *d)
	if o.Contract == nil {
		return out, nil
	}
	var modes map[string]string
	if theme != nil {
		modes = theme.Modes
	}
	var problems []design.Problem
	out.Transitions, problems = design.Transitions(o.Contract, modes)
	for _, pr := range problems {
		out.Problems = append(out.Problems, "transition token "+pr.Token+": "+pr.Message)
	}
	out.Durations, problems = design.Durations(o.Contract, modes)
	for _, pr := range problems {
		out.Problems = append(out.Problems, "duration token "+pr.Token+": "+pr.Message)
	}
	slices.Sort(out.Problems)
	out.HasReduced = design.HasReducedMotion(o.Contract)
	return out, nil
}
