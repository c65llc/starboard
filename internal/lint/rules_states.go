// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package lint

import (
	"fmt"
	"slices"
	"strings"

	"github.com/c65llc/starboard/internal/diag"
	"github.com/c65llc/starboard/internal/flows"
	"github.com/c65llc/starboard/internal/project"
	"github.com/c65llc/starboard/internal/registry"
)

// regions calls fn for every region in every tree of s, with its full
// registry path, such as "screens.a.b.layout[0].children[1]".
func regions(s *registry.Screen, fn func(r *registry.Region, path string)) {
	for _, t := range trees(s) {
		registry.WalkFrom(t.regions, screenPath(s)+"."+t.path, fn)
	}
}

// interaction is one on entry met while walking a screen's trees: Path is
// its full registry path, such as "screens.a.b.layout[0].on[1]", Tree the
// tree it is in, Siblings the on list it is in, the region's or a nav
// item's (Owner is the region either way), and At the owner's path within
// the tree, as WalkFrom from the tree's path gives it.
type interaction struct {
	registry.Interaction
	Owner    *registry.Region
	Path     string
	Tree     tree
	Siblings []registry.Interaction
	At       string
}

// interactions calls fn for every on entry of every region and nav item in
// every tree of s.
func interactions(s *registry.Screen, fn func(in interaction)) {
	for _, t := range trees(s) {
		registry.WalkFrom(t.regions, t.path, func(r *registry.Region, rp string) {
			p := screenPath(s) + "." + rp
			each := func(at string, on []registry.Interaction) {
				for i, in := range on {
					fn(interaction{in, r, fmt.Sprintf("%s.on[%d]", at, i), t, on, rp})
				}
			}
			each(p, r.On)
			for i, it := range r.Items {
				each(fmt.Sprintf("%s.items[%d]", p, i), it.On)
			}
		})
	}
}

// ruleStateUnknown reports a state that is not declared where it is used:
// a region's in, or a set-state, naming one its screen lacks, a navigate or
// open naming one the screen it leads to lacks, and a flow reference's
// ~state naming one its screen lacks.
func ruleStateUnknown(p *project.Project, _ *Context) []diag.Diagnostic {
	var out []diag.Diagnostic
	screens(p, func(s *registry.Screen) {
		regions(s, func(r *registry.Region, path string) {
			for _, st := range r.In {
				if !slices.Contains(s.States, st) {
					out = append(out, finding("state-unknown", registryFile(p), r.Line, path+".in",
						"in names state %s, which %s does not declare; %s", st, s.ID, declaredStates(s)))
				}
			}
		})
		interactions(s, func(in interaction) {
			if in.State == "" {
				return
			}
			target := s
			if in.Action != registry.ActionSetState {
				if target = p.Registry.Screens[in.To]; target == nil {
					return // edge-unresolved reports it
				}
			}
			if !slices.Contains(target.States, in.State) {
				out = append(out, finding("state-unknown", registryFile(p), in.Line, in.Path+".state",
					"%s names state %s, which %s does not declare; %s", in.Action, in.State, target.ID, declaredStates(target)))
			}
		})
	})
	flowEach(p, func(file, _ string, f *flows.Flow) {
		for _, ref := range f.Refs {
			s := p.Registry.Screens[ref.Screen]
			if ref.State == "" || s == nil || slices.Contains(s.States, ref.State) {
				continue // ref-unresolved reports an unknown screen
			}
			out = append(out, finding("state-unknown", file, ref.Line, "",
				"@%s~%s: %s does not declare state %s; %s", ref.Screen, ref.State, s.ID, ref.State, declaredStates(s)))
		}
	})
	return out
}

// declaredStates says how to fix a reference to an undeclared state of s.
func declaredStates(s *registry.Screen) string {
	if len(s.States) == 0 {
		return "add it to the screen's states"
	}
	return "add it to the screen's states, or name one of " + strings.Join(s.States, ", ")
}

// ruleActionTargetUnknown reports a reveal or scroll-to whose target is not
// a region of the layout tree the entry is in.
func ruleActionTargetUnknown(p *project.Project, _ *Context) []diag.Diagnostic {
	var out []diag.Diagnostic
	screens(p, func(s *registry.Screen) {
		names := map[string]map[string]bool{} // by tree path
		for _, t := range trees(s) {
			names[t.path] = map[string]bool{}
			registry.Walk(t.regions, func(r *registry.Region, _ string) { names[t.path][r.Name] = r.Name != "" })
		}
		interactions(s, func(in interaction) {
			if in.Target != "" && !names[in.Tree.path][in.Target] {
				out = append(out, finding("action-target-unknown", registryFile(p), in.Line, in.Path+".target",
					"%s names region %s, which is not in this layout of %s; name a region of the same layout", in.Action, in.Target, s.ID))
			}
		})
	})
	return out
}
