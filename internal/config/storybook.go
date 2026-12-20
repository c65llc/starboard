// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package config

import (
	"io/fs"
	"net/url"
	"strings"

	"github.com/bmatcuk/doublestar/v4"
	"github.com/c65llc/starboard/internal/yamlx"
)

// Storybook names the local CSF source globs and optional published preview.
type Storybook struct {
	Stories []string
	URL     string
}

// StoryURL returns a Storybook manager link for the exact authored story ID,
// or an empty string when no preview URL or story ID is configured.
func (s *Storybook) StoryURL(id string) string {
	if s == nil || s.URL == "" || id == "" {
		return ""
	}
	base, valid := storybookURL(s.URL)
	if !valid {
		return ""
	}
	query := url.Values{"path": {"/story/" + id}}
	base.RawQuery = query.Encode()
	return base.String()
}

func storybookURL(raw string) (*url.URL, bool) {
	parsed, err := url.Parse(raw)
	if err != nil || strings.ContainsAny(raw, "\\\r\n\t") {
		return nil, false
	}
	return parsed, (parsed.Scheme == "https" || parsed.Scheme == "http") && parsed.Hostname() != "" &&
		parsed.User == nil && parsed.Opaque == "" && parsed.RawQuery == "" && !parsed.ForceQuery && parsed.Fragment == ""
}

func (p *parser) storybook(e *yamlx.Entry, cfg *Config) {
	fields, ok := p.Mapping(e.V, e.Field, map[string]bool{"stories": true, "url": true})
	if !ok {
		return
	}
	var settings Storybook
	start := len(p.Diags)
	seen := map[string]bool{}
	for _, field := range fields {
		switch field.Key {
		case "stories":
			for _, item := range p.StrList(field.V, field.Field) {
				glob := item.Value
				if !fs.ValidPath(glob) || glob == "." || strings.ContainsAny(glob, "\\:") || !doublestar.ValidatePattern(glob) {
					p.Invalidf(item.Node, item.Path, "story path must be a valid project-relative glob")
					continue
				}
				if seen[glob] {
					p.Invalidf(item.Node, item.Path, "story path repeats an existing glob")
					continue
				}
				seen[glob] = true
				settings.Stories = append(settings.Stories, glob)
			}
		case "url":
			if value, ok := p.Str(field.V, field.Field); ok {
				if _, valid := storybookURL(value); !valid {
					p.Invalidf(field.V, field.Field, "Storybook URL must be an absolute HTTP or HTTPS base without credentials, query or fragment")
				} else {
					settings.URL = value
				}
			}
		}
	}
	if len(settings.Stories) == 0 {
		p.Invalidf(e.V, e.Field, "storybook.stories requires at least one project-relative CSF glob")
	}
	if len(p.Diags) == start {
		cfg.Storybook = &settings
	}
}
