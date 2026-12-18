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
	// Problems say, one per token, why a transition token was left out of
	// Transitions, so that a link naming it, which then cuts, can be traced.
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
	out := Motion{Transitions: map[string]design.Transition{}, Defaults: map[string]string{}, Problems: []string{}}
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
	slices.Sort(out.Problems)
	out.HasReduced = design.HasReducedMotion(o.Contract)
	return out, nil
}
