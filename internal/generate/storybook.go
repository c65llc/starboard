// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package generate

import (
	"cmp"
	"fmt"
	"maps"
	"slices"
	"strings"

	"github.com/c65llc/starboard/internal/config"
	"github.com/c65llc/starboard/internal/project"
	"github.com/c65llc/starboard/internal/registry"
)

// storyLink escapes the authored story ID as link text and delegates URL
// query encoding to the validated Storybook configuration.
func storyLink(settings *config.Storybook, label, story string) string {
	href := settings.StoryURL(story)
	if href == "" {
		return ""
	}
	return md(label) + ": [" + md(story) + "](" + target(href) + ")"
}

func regionStories(settings *config.Storybook, regions []*registry.Region, context string) []string {
	var links []string
	registry.Walk(regions, func(region *registry.Region, path string) {
		label := cmp.Or(region.Name, path)
		if context != "" {
			label = context + " · " + label
		}
		if link := storyLink(settings, label, region.Story); link != "" {
			links = append(links, link)
		}
	})
	return links
}

func (g *graph) screenStories(b *strings.Builder, screen *registry.Screen) {
	settings := g.p.Config.Storybook
	if settings == nil || settings.URL == "" {
		return
	}
	links := regionStories(settings, screen.Layout, "")
	for _, factor := range slices.Sorted(maps.Keys(screen.Layouts)) {
		links = append(links, regionStories(settings, screen.Layouts[factor], factor)...)
	}
	if len(links) != 0 {
		list(b, "Storybook", links)
	}
}

// widgetStories emits the optional story catalog only for widgets with links,
// leaving projects with no configured Storybook preview unchanged.
func widgetStories(p *project.Project) string {
	settings := p.Config.Storybook
	if settings == nil || settings.URL == "" {
		return ""
	}
	var b strings.Builder
	for _, id := range p.Registry.AllWidgetIDs() {
		widget := p.Registry.Widgets[id]
		var links []string
		if link := storyLink(settings, "Widget", widget.Story); link != "" {
			links = append(links, link)
		}
		links = append(links, regionStories(settings, widget.Layout, "")...)
		if len(links) == 0 {
			continue
		}
		if b.Len() == 0 {
			b.WriteString(header + "\n# Widgets\n")
		}
		fmt.Fprintf(&b, "\n## %s (`%s`)\n", md(cmp.Or(widget.Title, id)), id)
		list(&b, "Storybook", links)
	}
	return b.String()
}
