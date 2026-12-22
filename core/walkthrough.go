// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package core

import (
	"maps"
	"slices"

	"github.com/c65llc/starboard/internal/flows"
	"github.com/c65llc/starboard/internal/registry"
	"github.com/c65llc/starboard/internal/render"
)

// Walk is a flow as a storyboard: one WalkStep per numbered step.
type Walk struct {
	Steps []WalkStep `json:"steps"`
}

// WalkStep is one step of a walkthrough. Screen and State are the step's
// first reference's, or "" when it has none, and Region is the first region
// the step names on that screen; Presentation is the screen's. The wireframe draws the screen in State, or in its first state
// when the reference names none.
// Next is the screen Region links to on the form factor drawn, when it has one
// link or the step's text names which; else the next step's screen, or "" for
// the last step or a next step with no reference. Branches are the step's sub-bullets. SVG is the
// screen's wireframe with Region outlined and badged with Number; it is ""
// when the step has no reference or the screen is not registered.
type WalkStep struct {
	Number       int      `json:"number"`
	Text         string   `json:"text"`
	Screen       string   `json:"screen"`
	Region       string   `json:"region"`
	State        string   `json:"state"`
	Presentation string   `json:"presentation"`
	Next         string   `json:"next"`
	Branches     []string `json:"branches"`
	SVG          string   `json:"svg"`
}

// Walkthrough returns the flow flowID (its file's stem) as a storyboard
// drawn on formFactor, which must be a configured form factor, in theme as
// Render draws: a nil theme is the neutral wireframe. It returns
// ErrUnknownFlow or ErrUnknownFormFactor for a name that is neither, and
// ErrNotLoaded when starboard.yaml does not parse.
func Walkthrough(f Files, flowID, formFactor string, theme *Theme) (Walk, error) {
	p, err := loadAny(f)
	if err != nil {
		return Walk{}, err
	}
	_, ok := p.Flows[flowID]
	if !ok {
		return Walk{}, unknown(ErrUnknownFlow, flowID, slices.Sorted(maps.Keys(p.Flows)))
	}
	size, err := formFactorSize(p, formFactor)
	if err != nil {
		return Walk{}, err
	}
	steps := flowOf(flowID, "", p).Steps
	style := style(p, theme)
	w := Walk{Steps: make([]WalkStep, 0, len(steps))}
	for i, st := range steps {
		ws := WalkStep{Number: st.Number, Text: st.Text, Screen: st.Screen, Region: st.Region, State: st.State, Branches: st.Branches}
		if i+1 < len(steps) {
			ws.Next = steps[i+1].Screen
		}
		if s, ok := p.Registry.Screens[st.Screen]; ok {
			ws.Presentation = s.Presentation
			ws.Next = leadsTo(s, formFactor, st.Region, st.Text, ws.Next)
			ws.SVG = string(render.WireframeIn(s, st.State, formFactor, size, st.Region, st.Number, style))
		}
		w.Steps = append(w.Steps, ws)
	}
	return w, nil
}

// leadsTo is the screen a step on region leads to: of the screens region, or
// anything in it, links to on formFactor, the one the step's text names, else
// next, else the only one there is. With no such link it is next.
func leadsTo(s *registry.Screen, formFactor, region, text, next string) string {
	if region == "" {
		return next
	}
	targets := linksOf(s.LayoutFor(formFactor), region)
	for i, m := range flows.RefPattern.FindAllStringSubmatch(text, -1) {
		// The first reference, and any region of this screen, is where the step
		// happens. It names the destination too when the region links to its own
		// screen, as a tab bar does.
		isSource := i == 0 || (m[2] == s.ID && m[3] != "")
		if targets[m[2]] && !isSource {
			return m[2]
		}
	}
	if len(targets) != 1 {
		return next
	}
	for to := range targets {
		next = to
	}
	return next
}

// linksOf is every screen the region named region in layout, or anything in
// it, links to.
func linksOf(layout []*registry.Region, region string) map[string]bool {
	out := map[string]bool{}
	inside := map[*registry.Region]bool{}
	add := func(to string, on []registry.Interaction) {
		if to != "" && !registry.IsExternal(to) {
			out[to] = true
		}
		for _, in := range on {
			if in.To != "" && !registry.IsExternal(in.To) {
				out[in.To] = true
			}
		}
	}
	// Walk visits a region before what it holds, so inside is known by then.
	registry.Walk(layout, func(r *registry.Region, _ string) {
		if r.Name != region && !inside[r] {
			return
		}
		add(r.To, r.On)
		for _, it := range r.Items {
			add(it.To, it.On)
		}
		for _, child := range r.Children {
			inside[child] = true
		}
		if r.Item != nil {
			inside[r.Item] = true
		}
	})
	return out
}
