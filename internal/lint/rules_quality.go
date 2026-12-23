// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package lint

import (
	"fmt"
	"maps"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/c65llc/starboard/internal/config"
	"github.com/c65llc/starboard/internal/diag"
	"github.com/c65llc/starboard/internal/flows"
	"github.com/c65llc/starboard/internal/project"
	"github.com/c65llc/starboard/internal/registry"
)

// quality registers a quality rule at its default severity from
// diag.QualityRules; Config.Rules may change it.
func quality(id, summary string, run func(*project.Project, *Context) []diag.Diagnostic) Rule {
	return Rule{ID: id, Default: diag.QualityRules[id], Summary: summary, Run: run}
}

// limit is the configured limit for rule id, or its default.
func limit(c *Context, id string) int {
	if n, ok := c.Limits[id]; ok {
		return n
	}
	return config.DefaultLimits[id]
}

// targets is every to in one layout tree, regions and nav items alike.
func targets(regions []*registry.Region) map[string]bool {
	out := map[string]bool{}
	registry.Walk(regions, func(r *registry.Region, _ string) {
		if r.To != "" {
			out[r.To] = true
		}
		onTargets(out, r.On)
		for _, it := range r.Items {
			if it.To != "" {
				out[it.To] = true
			}
			onTargets(out, it.On)
		}
	})
	return out
}

// onTargets adds the screens on entries link to, as registry.Edges does.
func onTargets(out map[string]bool, on []registry.Interaction) {
	for _, in := range on {
		if in.To != "" && !registry.IsExternal(in.To) {
			out[in.To] = true
		}
	}
}

func ruleUnreachableScreen(p *project.Project, _ *Context) []diag.Diagnostic {
	inbound := map[string]bool{}
	screens(p, func(s *registry.Screen) {
		for _, t := range trees(s) {
			for to := range targets(t.regions) {
				if to != s.ID {
					inbound[to] = true
				}
			}
		}
	})
	flowEach(p, func(_, _ string, f *flows.Flow) {
		if f.Entry != "" {
			inbound[f.Entry] = true
		}
	})
	var out []diag.Diagnostic
	screens(p, func(s *registry.Screen) {
		if !inbound[s.ID] && s.Presentation != "root" {
			out = append(out, finding("unreachable-screen", registryFile(p), s.Line, screenPath(s),
				"no other screen links to %s, it is not presentation: root, and no flow starts there", s.ID))
		}
	})
	return out
}

func ruleOrphanScreen(p *project.Project, _ *Context) []diag.Diagnostic {
	referenced := map[string]bool{}
	flowEach(p, func(_, _ string, f *flows.Flow) {
		if f.Entry != "" {
			referenced[f.Entry] = true
		}
		for _, r := range f.Refs {
			referenced[r.Screen] = true
		}
	})
	var out []diag.Diagnostic
	screens(p, func(s *registry.Screen) {
		if !referenced[s.ID] {
			out = append(out, finding("orphan-screen", registryFile(p), s.Line, screenPath(s),
				"no flow references %s", s.ID))
		}
	})
	return out
}

func ruleMissingPurpose(p *project.Project, _ *Context) []diag.Diagnostic {
	var out []diag.Diagnostic
	screens(p, func(s *registry.Screen) {
		if strings.TrimSpace(s.Purpose) == "" {
			out = append(out, finding("missing-purpose", registryFile(p), s.Line, screenPath(s)+".purpose",
				"%s has no purpose; say in a sentence what the screen is for", s.ID))
		}
	})
	return out
}

func ruleLabelTooLong(p *project.Project, c *Context) []diag.Diagnostic {
	lim := limit(c, "label-too-long")
	var out []diag.Diagnostic
	check := func(label, where string, line int) {
		if n := utf8.RuneCountInString(label); n > lim {
			out = append(out, finding("label-too-long", registryFile(p), line, where+".label",
				"label is %d characters, over the limit of %d", n, lim))
		}
	}
	screens(p, func(s *registry.Screen) {
		for _, t := range trees(s) {
			registry.WalkFrom(t.regions, screenPath(s)+"."+t.path, func(r *registry.Region, at string) {
				// A text region's label may be the copy itself, such as a
				// tagline: only the other kinds' labels name content.
				if r.Kind != "text" {
					check(r.Label, at, r.Line)
				}
				for i, it := range r.Items {
					check(it.Label, fmt.Sprintf("%s.items[%d]", at, i), it.Line)
				}
			})
		}
	})
	return out
}

func ruleFlowRefNotInDiagram(p *project.Project, _ *Context) []diag.Diagnostic {
	var out []diag.Diagnostic
	flowEach(p, func(file, _ string, f *flows.Flow) {
		if !f.HasDiagram {
			return
		}
		inDiagram := map[string]bool{}
		for _, r := range f.Refs {
			if r.InDiagram {
				inDiagram[r.Screen] = true
			}
		}
		reported := map[string]bool{}
		for _, r := range f.Refs {
			if r.InDiagram || inDiagram[r.Screen] || reported[r.Screen] {
				continue
			}
			reported[r.Screen] = true
			out = append(out, finding("flow-ref-not-in-diagram", file, r.Line, "",
				"@%s is referenced but the flow does not visit it", r.Screen))
		}
	})
	return out
}

// ruleFlowFormatOld reports a flow with no sections, at the line after its
// front matter. One whose front matter is missing or never closed is not
// reported: that is the error to fix first.
func ruleFlowFormatOld(p *project.Project, _ *Context) []diag.Diagnostic {
	var out []diag.Diagnostic
	flowEach(p, func(file, _ string, f *flows.Flow) {
		if !f.HasSections && f.FrontMatterLines[1] > 0 {
			d := finding("flow-format-old", file, f.FrontMatterLines[1], "", "this flow is in the older format, without sections")
			d.Fix = &diag.Fix{Description: "run starboard migrate flows"}
			out = append(out, d)
		}
	})
	return out
}

// parentPath is the path of the node holding the region at p: the list for
// a list item, the container for a child, the tree for a top-level region.
func parentPath(p string) string {
	if s, ok := strings.CutSuffix(p, ".item"); ok {
		return s
	}
	p = p[:strings.LastIndexByte(p, '[')]
	return strings.TrimSuffix(p, ".children")
}

func ruleDuplicateEdge(p *project.Project, _ *Context) []diag.Diagnostic {
	var out []diag.Diagnostic
	screens(p, func(s *registry.Screen) {
		for _, t := range trees(s) {
			seen := map[[3]string]bool{}
			check := func(parent, to string, params map[string]string, where string, line int) {
				if to == "" {
					return
				}
				// Links to one screen with different params open it in
				// different states (a catalog at two categories), so they
				// are not duplicates.
				key := [3]string{parent, to, paramKey(params)}
				if seen[key] {
					out = append(out, finding("duplicate-edge", registryFile(p), line, where,
						"a second link to %s under %s", to, parent))
				}
				seen[key] = true
			}
			registry.WalkFrom(t.regions, screenPath(s)+"."+t.path, func(r *registry.Region, at string) {
				check(parentPath(at), r.To, r.Params, at, r.Line)
				for i, it := range r.Items {
					check(at, it.To, it.Params, fmt.Sprintf("%s.items[%d]", at, i), it.Line)
				}
			})
		}
	})
	return out
}

// paramKey is a link's params in one canonical string, by sorted name.
func paramKey(params map[string]string) string {
	var b strings.Builder
	for _, k := range slices.Sorted(maps.Keys(params)) {
		fmt.Fprintf(&b, "%s=%s\x00", k, params[k])
	}
	return b.String()
}

func ruleDeepNesting(p *project.Project, c *Context) []diag.Diagnostic {
	lim := limit(c, "deep-nesting")
	var out []diag.Diagnostic
	var visit func(r *registry.Region, at string, depth int)
	visit = func(r *registry.Region, at string, depth int) {
		if depth > lim {
			out = append(out, finding("deep-nesting", registryFile(p), r.Line, at,
				"nested %d deep, over the limit of %d", depth, lim))
			return
		}
		for i, ch := range r.Children {
			visit(ch, fmt.Sprintf("%s.children[%d]", at, i), depth+1)
		}
		if r.Item != nil {
			visit(r.Item, at+".item", depth+1)
		}
	}
	screens(p, func(s *registry.Screen) {
		for _, t := range trees(s) {
			for i, r := range t.regions {
				visit(r, fmt.Sprintf("%s.%s[%d]", screenPath(s), t.path, i), 1)
			}
		}
	})
	return out
}

// ruleEdgeParity reports a form factor's layout that drops a link the
// default layout has. A link to a screen that none of the platforms drawing
// this screen at that form factor has is not dropped: it could never be
// there (a desktop layout cannot link to a phone-only screen).
func ruleEdgeParity(p *project.Project, _ *Context) []diag.Diagnostic {
	var out []diag.Diagnostic
	screens(p, func(s *registry.Screen) {
		def := slices.Sorted(maps.Keys(targets(s.Layout)))
		for _, ff := range slices.Sorted(maps.Keys(s.Layouts)) {
			have := targets(s.Layouts[ff])
			at := platformsAt(p, s, ff)
			for _, to := range def {
				// A screen drawn only at other form factors, such as a
				// filters sheet on phones alone, cannot be linked to here.
				if t := p.Registry.Screens[to]; t != nil && len(t.FormFactors) > 0 && !slices.Contains(t.FormFactors, ff) {
					continue
				}
				if !have[to] && reachableFrom(p, to, at) {
					out = append(out, finding("edge-parity", registryFile(p), s.FieldLine("layouts"),
						screenPath(s)+"."+s.LayoutPath(ff),
						"the %s layout drops the link to %s that the default layout has", ff, to))
				}
			}
		}
	})
	return out
}

// platformsAt is the platforms that draw s at form factor ff: those s is on
// whose formFactors list ff. With no platforms configured it is nil.
func platformsAt(p *project.Project, s *registry.Screen, ff string) []string {
	var out []string
	for _, pl := range platformsOf(p, s) {
		if slices.Contains(p.Config.Platforms[pl].FormFactors, ff) {
			out = append(out, pl)
		}
	}
	return out
}

// reachableFrom reports whether the screen to is on any of platforms, so a
// layout drawn only on them could link to it. An unknown screen, or no
// platforms to judge by, counts as reachable: other rules report those.
func reachableFrom(p *project.Project, to string, platforms []string) bool {
	target, ok := p.Registry.Screens[to]
	if !ok || len(platforms) == 0 {
		return true
	}
	for _, pl := range platformsOf(p, target) {
		if slices.Contains(platforms, pl) {
			return true
		}
	}
	return false
}

func ruleStepWithoutRef(p *project.Project, _ *Context) []diag.Diagnostic {
	var out []diag.Diagnostic
	flowEach(p, func(file, _ string, f *flows.Flow) {
		for _, st := range f.Steps {
			if st.Ref == nil {
				out = append(out, finding("step-without-ref", file, st.Line, "",
					"step %d has no @screen reference to say where it happens", st.Number))
			}
		}
	})
	return out
}

// ruleCompMissing reports a shipped screen with no comp in an area where
// another screen has one: once an area has comps, every shipped screen in
// it is expected to have one too. comp: pending says the comp is still to
// be made, so it is not reported; it does not make its area one with comps.
func ruleCompMissing(p *project.Project, _ *Context) []diag.Diagnostic {
	withComps := map[string]string{} // area to the first screen with a comp
	screens(p, func(s *registry.Screen) {
		if len(s.Comp.Paths()) > 0 && withComps[s.Area] == "" {
			withComps[s.Area] = s.ID
		}
	})
	var out []diag.Diagnostic
	screens(p, func(s *registry.Screen) {
		other := withComps[s.Area]
		if !s.Comp.IsZero() || other == "" || !shipped(p, s) {
			return
		}
		out = append(out, finding("comp-missing", registryFile(p), s.Line, screenPath(s),
			"%s is shipped but has no comp, while other screens in area %s have one (such as %s); add comp: with the design it is built to match, or comp: pending until it is made",
			s.ID, s.Area, other))
	})
	return out
}

// shipped reports whether s is shipped on any of its platforms. With no
// platforms configured only a scalar status can say so.
func shipped(p *project.Project, s *registry.Screen) bool {
	pls := platformsOf(p, s)
	if len(pls) == 0 {
		return s.Status.For("") == registry.Shipped
	}
	return slices.ContainsFunc(pls, func(pl string) bool { return s.Status.For(pl) == registry.Shipped })
}
