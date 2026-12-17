// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package lint

import (
	"slices"
	"strings"

	"github.com/c65llc/starboard/internal/diag"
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

// ruleStateUnknown reports a region's in naming a state its screen does not
// declare in states.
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
