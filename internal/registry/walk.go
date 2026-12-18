// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package registry

import (
	"cmp"
	"fmt"
	"maps"
	"net/url"
	"slices"
	"strings"
)

// Walk calls fn for every region of the default layout tree, depth first: a
// region, then its Children, then its Item. path locates the region, such as
// "layout[2].children[0]" or "layout[1].item".
func Walk(regions []*Region, fn func(r *Region, path string)) {
	WalkFrom(regions, "layout", fn)
}

// WalkFrom is Walk for a tree whose path is root, such as
// "layouts.web-wide" for an override (see Screen.LayoutPath).
func WalkFrom(regions []*Region, root string, fn func(r *Region, path string)) {
	walk(regions, root, fn)
}

func walk(regions []*Region, prefix string, fn func(*Region, string)) {
	for i, r := range regions {
		visit(r, fmt.Sprintf("%s[%d]", prefix, i), fn)
	}
}

func visit(r *Region, path string, fn func(*Region, string)) {
	fn(r, path)
	walk(r.Children, path+".children", fn)
	if r.Item != nil {
		visit(r.Item, path+".item", fn)
	}
}

// Edge is one navigation from a screen: a to on a region or nav item. Region
// is the name of the region holding it; a nameless list item takes its
// nearest named ancestor's. Path is as WalkFrom gives it from the tree's
// LayoutPath, with ".items[i]" for a nav item.
type Edge struct {
	From, To, Region, Path string
	Line                   int
}

// IsExternal reports whether to names a page outside the app rather than a
// screen: a well-formed http:// or https:// URL with a host, or a mailto:
// address. An external target is a link, not an edge: it is in no flow or
// app map, and lint does not look it up among the screens. A malformed one
// (no host, spaces, no @) is not external, so edge-unresolved reports it.
func IsExternal(to string) bool {
	if strings.ContainsAny(to, " \t\r\n") {
		return false
	}
	if rest, ok := strings.CutPrefix(to, "mailto:"); ok {
		local, domain, found := strings.Cut(rest, "@")
		return found && local != "" && domain != ""
	}
	if !strings.HasPrefix(to, "https://") && !strings.HasPrefix(to, "http://") {
		return false
	}
	u, err := url.Parse(to)
	return err == nil && u.Hostname() != ""
}

// AllEdges returns the edges of s's default layout and of every layout
// override, sorted by To, then Path. An override may link somewhere the
// default layout does not (a platform's own control), and that link is as
// much the screen's as any other; each layout's edges keep their own Path.
func AllEdges(s *Screen) []Edge {
	out := Edges(s, "")
	for _, ff := range slices.Sorted(maps.Keys(s.Layouts)) {
		out = append(out, Edges(s, ff)...)
	}
	slices.SortFunc(out, func(a, b Edge) int {
		return cmp.Or(strings.Compare(a.To, b.To), strings.Compare(a.Path, b.Path))
	})
	return out
}

// Edges returns every to in s's layout for formFactor that names a screen
// (IsExternal ones left out), including those in list items, nav items and
// on entries ("….on[i]"), sorted by To, then Path.
func Edges(s *Screen, formFactor string) []Edge {
	var out []Edge
	owner := map[*Region]string{} // a nameless item's nearest named ancestor
	WalkFrom(s.LayoutFor(formFactor), s.LayoutPath(formFactor), func(r *Region, path string) {
		name := r.Name
		if name == "" {
			name = owner[r]
		}
		if r.Item != nil {
			owner[r.Item] = name
		}
		if r.To != "" && !IsExternal(r.To) {
			out = append(out, Edge{From: s.ID, To: r.To, Region: name, Path: path, Line: r.Line})
		}
		out = append(out, onEdges(s.ID, name, path, r.On)...)
		for i, it := range r.Items {
			at := fmt.Sprintf("%s.items[%d]", path, i)
			if it.To != "" && !IsExternal(it.To) {
				out = append(out, Edge{From: s.ID, To: it.To, Region: name, Path: at, Line: it.Line})
			}
			out = append(out, onEdges(s.ID, name, at, it.On)...)
		}
	})
	slices.SortFunc(out, func(a, b Edge) int {
		return cmp.Or(strings.Compare(a.To, b.To), strings.Compare(a.Path, b.Path))
	})
	return out
}

// onEdges are the edges of the on entries of the node at path: those whose
// to names a screen.
func onEdges(from, region, path string, on []Interaction) []Edge {
	var out []Edge
	for i, in := range on {
		if in.To != "" && !IsExternal(in.To) {
			out = append(out, Edge{From: from, To: in.To, Region: region, Path: fmt.Sprintf("%s.on[%d]", path, i), Line: in.Line})
		}
	}
	return out
}
