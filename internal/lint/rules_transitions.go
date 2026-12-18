// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package lint

import (
	"fmt"

	"github.com/c65llc/starboard/internal/config"
	"github.com/c65llc/starboard/internal/design"
	"github.com/c65llc/starboard/internal/diag"
	"github.com/c65llc/starboard/internal/project"
	"github.com/c65llc/starboard/internal/registry"
)

// transitionProblem says what is wrong with the transition token name in
// the contract, or "" when it is a transition token.
func transitionProblem(st designState, name string) string {
	tok, ok := st.contract.Tokens[name]
	switch {
	case !ok:
		return fmt.Sprintf("names token %s, which the design system's contract does not have; name one of its transition tokens, or rebuild the contract if the token is new", name)
	case tok.Type != "transition":
		return fmt.Sprintf("names token %s, which is a %s token, not a transition; name a transition token (Airframe v0.27.0 or later writes them)", name, cmpOr(tok.Type, "typeless"))
	}
	if err := design.TransitionInvalid(tok); err != nil {
		return fmt.Sprintf("names token %s, whose value Play cannot read: %s; fix the token in the design system and rebuild the contract", name, err)
	}
	return ""
}

func cmpOr(s, def string) string {
	if s == "" {
		return def
	}
	return s
}

// ruleTransitionTokenMissing reports a transition: on a region, nav item or
// on entry, or a design.transitions default, that names a token the linked
// design system's contract does not have, or one that is not a transition.
// With no usable design system there is nothing to check against.
func ruleTransitionTokenMissing(p *project.Project, c *Context) []diag.Diagnostic {
	st, ok := checkDesign(p, c)
	if !ok || st.contract == nil {
		return nil
	}
	var out []diag.Diagnostic
	check := func(ref, path string, line int) {
		if name := registry.TokenName(ref); name != "" {
			if msg := transitionProblem(st, name); msg != "" {
				out = append(out, finding("transition-token-missing", registryFile(p), line, path, "transition %s", msg))
			}
		}
	}
	for _, id := range p.Registry.WidgetOrder {
		transitionRefs(p, p.Registry.Widgets[id].Layout, "widgets."+id+".layout", check)
	}
	// A base widget's refs are the base's, but the tokens they name must be
	// in this project's contract: reported on the extends line.
	for _, id := range p.Registry.BaseWidgetOrder {
		w := p.Registry.Widgets[id]
		transitionRefs(p, w.Layout, "layout", func(ref, path string, _ int) {
			name := registry.TokenName(ref)
			if name == "" {
				return
			}
			if msg := transitionProblem(st, name); msg != "" {
				out = append(out, onExtends(p, "transition-token-missing",
					"base widget %s (base %q) has a transition at %s that %s; add the token to the design system, or change the base",
					id, w.Base, path, msg))
			}
		})
	}
	screens(p, func(s *registry.Screen) {
		for _, t := range trees(s) {
			transitionRefs(p, t.regions, screenPath(s)+"."+t.path, check)
		}
	})
	for _, pres := range config.Presentations {
		name, set := p.Config.Design.Transitions[pres]
		if !set {
			continue
		}
		if msg := transitionProblem(st, name); msg != "" {
			line := valueLine(p.Sources[config.FileName], 0, "design", "transitions", pres)
			out = append(out, finding("transition-token-missing", config.FileName, line, "design.transitions."+pres,
				"design.transitions.%s %s", pres, msg))
		}
	}
	return out
}

// transitionRefs calls fn with every transition written in regions, at
// base: on regions, nav items and on entries. What a widget expands into is
// left out, as it is checked where the widget is written.
func transitionRefs(p *project.Project, regions []*registry.Region, base string, fn func(ref, path string, line int)) {
	registry.WalkFrom(regions, base, func(r *registry.Region, at string) {
		if r.InWidget != "" {
			return
		}
		ons := func(prefix string, on []registry.Interaction) {
			for i, in := range on {
				fn(in.Transition, fmt.Sprintf("%s.on[%d].transition", prefix, i), in.Line)
			}
		}
		if r.Expanded {
			// An expanded instance's transition and items are its widget
			// root's, and its on starts with the root's: all checked in the
			// widget. Only the on entries the instance adds are its own.
			ons(at, r.On[widgetRootOn(p, r):])
			return
		}
		fn(r.Transition, at+".transition", r.Line)
		ons(at, r.On)
		for i, it := range r.Items {
			itemAt := fmt.Sprintf("%s.items[%d]", at, i)
			fn(it.Transition, itemAt+".transition", it.Line)
			ons(itemAt, it.On)
		}
	})
}

// widgetRootOn is how many of an instance's on entries come from its
// widget's root, which go first; 0 for a region that is no instance, or
// an instance left unexpanded (an unknown or cyclic widget).
func widgetRootOn(p *project.Project, r *registry.Region) int {
	if !r.Expanded {
		return 0
	}
	w := p.Registry.Widgets[r.Widget]
	if w == nil || w.Root() == nil {
		return 0
	}
	return len(w.Root().On)
}
