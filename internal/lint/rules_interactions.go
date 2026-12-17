// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package lint

import (
	"slices"
	"strings"

	"github.com/c65llc/starboard/internal/diag"
	"github.com/c65llc/starboard/internal/generate"
	"github.com/c65llc/starboard/internal/project"
	"github.com/c65llc/starboard/internal/registry"
)

// ruleStateUnreachable reports a declared state, other than the first,
// that nothing sets: no set-state on its screen, and no navigate or open
// from any screen that opens it in that state. A project that moves no
// screen between states anywhere uses states only as notes for readers,
// as before states were checked, so it is not asked to.
func ruleStateUnreachable(p *project.Project, _ *Context) []diag.Diagnostic {
	set := map[[2]string]bool{} // screen ID, state
	screens(p, func(s *registry.Screen) {
		interactions(s, func(in interaction) {
			switch {
			case in.State == "":
			case in.Action == registry.ActionSetState:
				set[[2]string{s.ID, in.State}] = true
			default:
				set[[2]string{in.To, in.State}] = true
			}
		})
	})
	if len(set) == 0 {
		return nil
	}
	var out []diag.Diagnostic
	screens(p, func(s *registry.Screen) {
		for _, st := range s.States[min(1, len(s.States)):] {
			if !set[[2]string{s.ID, st}] {
				out = append(out, finding("state-unreachable", registryFile(p), s.FieldLine("states"), screenPath(s)+".states",
					"nothing moves %s to state %s; add an on entry with set-state: %s, or a link that opens it with state: %s",
					s.ID, st, st, st))
			}
		}
	})
	return out
}

// The input a form factor has, by its built-in name: phones, tablets and
// watches are touched, desktops pointed at. Web form factors and any other
// name may be either, so no trigger is out of place on them.
var (
	touchFormFactors   = map[string]bool{"phone": true, "tablet": true, "watch": true}
	pointerFormFactors = map[string]bool{"desktop": true}
)

// ruleTriggerPlatformMismatch reports a hover or key: trigger on a screen
// drawn only on touch form factors, and a swipe on one drawn only on
// desktops, unless the region holding it has a platformNote.
func ruleTriggerPlatformMismatch(p *project.Project, _ *Context) []diag.Diagnostic {
	var out []diag.Diagnostic
	screens(p, func(s *registry.Screen) {
		ffs := generate.FormFactors(p, s)
		touch := len(ffs) > 0 && allIn(ffs, touchFormFactors)
		pointer := len(ffs) > 0 && allIn(ffs, pointerFormFactors)
		interactions(s, func(in interaction) {
			if in.Owner.PlatformNote != "" {
				return
			}
			hover := in.Trigger == "hover" || strings.HasPrefix(in.Trigger, "key:")
			swipe := strings.HasPrefix(in.Trigger, "swipe-")
			switch {
			case touch && hover:
				out = append(out, finding("trigger-platform-mismatch", registryFile(p), in.Line, in.Path+".trigger",
					"%s is drawn only on touch form factors (%s), which have no %s; use tap or long-press, or add a platformNote to the region",
					s.ID, strings.Join(ffs, ", "), triggerWord(in.Trigger)))
			case pointer && swipe:
				out = append(out, finding("trigger-platform-mismatch", registryFile(p), in.Line, in.Path+".trigger",
					"%s is drawn only on desktop form factors (%s), where a %s is rare; use tap, a key or a menu, or add a platformNote to the region",
					s.ID, strings.Join(ffs, ", "), in.Trigger))
			}
		})
	})
	return out
}

func allIn(names []string, set map[string]bool) bool {
	return !slices.ContainsFunc(names, func(n string) bool { return !set[n] })
}

// triggerWord names a hover or key trigger for a message.
func triggerWord(trigger string) string {
	if trigger == "hover" {
		return "hover"
	}
	return "keyboard for " + trigger
}

// effect is what an on entry, or a link, does: two with the same effect
// are alternatives to each other.
type effect struct{ action, to, state, target string }

// ruleGestureWithoutAlternative reports an entry whose trigger is a path
// gesture (a swipe or drag) when nothing else in the same layout does the
// same: no other entry with another trigger, and, for a navigate, no to.
func ruleGestureWithoutAlternative(p *project.Project, _ *Context) []diag.Diagnostic {
	var out []diag.Diagnostic
	screens(p, func(s *registry.Screen) {
		byTree := map[string]map[effect]bool{} // effects a non-path trigger reaches, by tree
		for _, t := range trees(s) {
			byTree[t.path] = map[effect]bool{}
			registry.Walk(t.regions, func(r *registry.Region, _ string) {
				link := func(to string) {
					if to != "" {
						byTree[t.path][effect{action: registry.ActionNavigate, to: to}] = true
					}
				}
				link(r.To)
				for _, it := range r.Items {
					link(it.To)
				}
			})
		}
		var gestures []interaction
		interactions(s, func(in interaction) {
			if registry.PathGestures[in.Trigger] {
				gestures = append(gestures, in)
				return
			}
			if _, timed := registry.After(in.Trigger); timed {
				return // a timer is no one's way to do it
			}
			byTree[in.Tree.path][effectOf(in.Interaction)] = true
		})
		for _, g := range gestures {
			if !byTree[g.Tree.path][effectOf(g.Interaction)] {
				out = append(out, finding("gesture-without-alternative", registryFile(p), g.Line, g.Path+".trigger",
					"%s is the only way to %s; add an entry with tap, long-press or a key that does the same, or a menu item",
					g.Trigger, describe(g.Interaction)))
			}
		}
	})
	return out
}

func effectOf(in registry.Interaction) effect {
	return effect{in.Action, in.To, in.State, in.Target}
}

// describe says what an entry does, for a message.
func describe(in registry.Interaction) string {
	switch {
	case in.To != "":
		return in.Action + " to " + in.To
	case in.State != "":
		return "set state " + in.State
	case in.Target != "":
		return in.Action + " " + in.Target
	}
	return in.Action
}

// advancing are the actions that change what a screen shows without
// leaving it: on an after: trigger, content that moves on by itself.
var advancing = map[string]bool{
	registry.ActionSetState: true, registry.ActionScrollTo: true,
	registry.ActionReveal: true, registry.ActionToggle: true,
}

// ruleAfterWithoutPause reports content that moves on by itself (an after:
// trigger whose action stays on the screen) on a region or nav item with
// no tap or focus entry of its own, by which a person could stop it
// (WCAG 2.2.2).
func ruleAfterWithoutPause(p *project.Project, _ *Context) []diag.Diagnostic {
	var out []diag.Diagnostic
	screens(p, func(s *registry.Screen) {
		interactions(s, func(in interaction) {
			if _, timed := registry.After(in.Trigger); !timed || !advancing[in.Action] {
				return
			}
			pausable := slices.ContainsFunc(in.Siblings, func(o registry.Interaction) bool {
				return o.Trigger == "tap" || o.Trigger == "focus"
			})
			if !pausable {
				out = append(out, finding("after-without-pause", registryFile(p), in.Line, in.Path+".trigger",
					"%s moves on by itself (%s), and nothing stops it; add a tap or focus entry to the region that pauses it",
					regionName(in.Owner), in.Trigger))
			}
		})
	})
	return out
}

// regionName names a region for a message.
func regionName(r *registry.Region) string {
	if r.Name == "" {
		return "the list item"
	}
	return "region " + r.Name
}
