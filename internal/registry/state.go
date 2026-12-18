// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package registry

import (
	"fmt"
	"maps"
)

// InState returns s as it looks in state: a copy whose layout trees hold
// only the regions that show in it (Region.ShowsIn), none of them with an
// in, so drawing the copy draws the state and asking it for another state
// changes nothing. paths maps the path of every region kept, as WalkFrom
// gives it from the tree's LayoutPath, to its path in the copy; a hidden
// region, and everything inside it, is absent. When no region has an in,
// InState returns s itself and a nil map: every path is its own.
func (s *Screen) InState(state string) (shown *Screen, paths map[string]string) {
	if !s.hasIn() {
		return s, nil
	}
	out := *s
	paths = map[string]string{}
	out.Layout = pruneTree(s.Layout, "layout", "layout", state, paths)
	if s.Layouts != nil {
		out.Layouts = make(map[string][]*Region, len(s.Layouts))
		for ff, tree := range s.Layouts {
			root := s.LayoutPath(ff)
			out.Layouts[ff] = pruneTree(tree, root, root, state, paths)
		}
	}
	return &out, paths
}

// StateDependent reports whether s looks different from one state to
// another: it declares states and a region of one of its trees has an in.
func (s *Screen) StateDependent() bool { return len(s.States) > 0 && s.hasIn() }

// hasIn reports whether any region of any of s's trees has an in.
func (s *Screen) hasIn() bool {
	found := false
	check := func(r *Region, _ string) { found = found || len(r.In) > 0 }
	Walk(s.Layout, check)
	for _, tree := range s.Layouts {
		Walk(tree, check)
	}
	return found
}

func pruneTree(regions []*Region, from, to, state string, paths map[string]string) []*Region {
	var out []*Region
	for i, r := range regions {
		if !r.ShowsIn(state) {
			continue
		}
		src, dst := fmt.Sprintf("%s[%d]", from, i), fmt.Sprintf("%s[%d]", to, len(out))
		out = append(out, prune(r, src, dst, state, paths))
	}
	return out
}

// prune copies r, shown, at src in s and dst in the copy, dropping what
// inside it is hidden in state.
func prune(r *Region, src, dst, state string, paths map[string]string) *Region {
	paths[src] = dst
	c := *r
	c.In = nil
	c.Style = maps.Clone(r.Style)
	c.Children = pruneTree(r.Children, src+".children", dst+".children", state, paths)
	c.Item = nil
	if r.Item != nil && r.Item.ShowsIn(state) {
		c.Item = prune(r.Item, src+".item", dst+".item", state, paths)
	}
	return &c
}
