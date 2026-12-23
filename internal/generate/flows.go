// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package generate

import (
	"cmp"
	"maps"
	"path"
	"slices"
	"strings"

	"github.com/c65llc/starboard/internal/flows"
	"github.com/c65llc/starboard/internal/project"
	"github.com/c65llc/starboard/internal/registry"
	"github.com/c65llc/starboard/internal/render"
)

// flowsHeading follows the header of flows.md, and tells it from a page of
// the project's own by that name.
const flowsHeading = "\n# Flows\n"

// flowPages adds flows.md, the project's flows as pictures, and flows/, the
// picture of each, to out. A flow in the older format has no path to draw,
// and a project with no path has neither, so its pages stay as they were.
func flowPages(p *project.Project, dir string, out map[string][]byte) {
	var b strings.Builder
	for _, stem := range slices.Sorted(maps.Keys(p.Flows)) {
		f := p.Flows[stem]
		if len(f.Path.Places) == 0 {
			continue
		}
		title := cmp.Or(oneLine(f.Title), stem)
		picture := path.Join("flows", stem+".svg")
		out[path.Join(dir, picture)] = render.Flow(title, flowCards(p, f))
		b.WriteString("\n## [" + md(title) + "](" + target("../flows/"+stem+".md") + ")\n")
		b.WriteString("\n![" + md(title) + "](" + target(picture) + ")\n")
	}
	if b.Len() > 0 {
		out[path.Join(dir, "flows.md")] = []byte(header + flowsHeading + b.String())
	}
}

// hasPath reports whether any flow of p has a path to draw.
func hasPath(p *project.Project) bool {
	for _, f := range p.Flows {
		if len(f.Path.Places) > 0 {
			return true
		}
	}
	return false
}

// flowCards is f's path as its picture shows it: from its entry, screens by
// their titles and regions by their labels.
func flowCards(p *project.Project, f *flows.Flow) []render.FlowCard {
	places := slices.Clone(f.Path.Places)
	if i := slices.IndexFunc(places, func(x flows.Place) bool { return x.Screen == f.Entry }); i > 0 {
		entry := places[i]
		places = slices.Insert(slices.Delete(places, i, i+1), 0, entry)
	}
	cards := make([]render.FlowCard, len(places))
	for i, pl := range places {
		s := p.Registry.Screens[pl.Screen]
		cards[i].Title = pl.Moment
		if pl.Screen != "" {
			cards[i].Ref = pl.String()
			cards[i].Title = pl.Screen
			if s != nil {
				cards[i].Title = cmp.Or(oneLine(s.Title), pl.Screen)
			}
		}
		for _, m := range pl.Moves {
			label := "Then"
			if m.Region != "" {
				label = cmp.Or(regionLabel(s, m.Region), m.Region)
			}
			if m.When != "" {
				label += " when " + m.When
			}
			to := slices.IndexFunc(places, func(x flows.Place) bool { return x.Stop == m.To })
			cards[i].Exits = append(cards[i].Exits, render.FlowExit{Label: label, To: to})
		}
	}
	return cards
}

// regionLabel is the label the region name shows on s, in the first of its
// layouts that gives it one, or "".
func regionLabel(s *registry.Screen, name string) string {
	if s == nil {
		return ""
	}
	label := ""
	find := func(r *registry.Region, _ string) {
		if r.Name == name {
			label = cmp.Or(label, oneLine(r.Label))
		}
	}
	registry.Walk(s.Layout, find)
	for _, ff := range slices.Sorted(maps.Keys(s.Layouts)) {
		registry.Walk(s.Layouts[ff], find)
	}
	return label
}
