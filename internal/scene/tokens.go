// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package scene

import (
	"maps"
	"slices"

	"github.com/c65llc/starboard/internal/design"
	"github.com/c65llc/starboard/internal/registry"
	"github.com/c65llc/starboard/internal/render"
)

// TokenBinding records the token names contributing to a resolved property.
// Direct permits a literal paint-role binding to its one source; false
// preserves derived finishes and transformed/clamped font or length values.
// Sources are unique and sorted, including when several roles share a token.
type TokenBinding struct {
	Sources []string `json:"sources"`
	Direct  bool     `json:"direct"`
}

// RoleTokens returns usable role-to-token names for the contract and modes.
// Regional paint picks follow render.Scoper: missing tokens keep the project pick,
// existing but invalid values leave the role neutral. Omitted roles use the
// canonical defaults. Spacing and text sizes keep project sources, matching
// render.Restyle's preserved dimensions. Nil contracts yield no token names.
func RoleTokens(contract *design.Contract, project, regional, modes map[string]string) map[string]string {
	out := map[string]string{}
	if contract == nil {
		return out
	}
	effective := maps.Clone(project)
	if effective == nil {
		effective = map[string]string{}
	}
	for role, name := range regional {
		if role == "spacing" || role == "text-size" {
			continue
		}
		if _, exists := contract.Tokens[name]; exists {
			effective[role] = name
		}
	}
	_, problems := design.Resolve(contract, effective, modes)
	invalid := map[string]bool{}
	for _, problem := range problems {
		invalid[problem.Role] = true
	}
	for _, role := range design.Roles {
		name, explicit := effective[role.Name]
		if !explicit {
			name = role.Default
		}
		if _, exists := contract.Tokens[name]; exists && !invalid[role.Name] {
			out[role.Name] = name
		}
	}
	return out
}

// PaintTokenBindings describes resolved renderer paint and default spacing.
// Roles must be RoleTokens' result for the same effective style. Collapsed
// previews pass the parent's style/roles, as the renderer ignores child picks.
// Dimensions/font families conservatively retain provenance without promising
// direct bindings: the renderer clamps lengths and transforms font values.
func PaintTokenBindings(region registry.Region, isCollapsed bool, style render.Style, roles map[string]string) map[string]TokenBinding {
	out := map[string]TokenBinding{}
	bind := func(property string, direct bool, keys ...string) {
		sources := []string{}
		for _, key := range keys {
			if name := roles[key]; name != "" {
				sources = append(sources, name)
			}
		}
		slices.Sort(sources)
		sources = slices.Compact(sources)
		if len(sources) > 0 {
			out[property] = TokenBinding{Sources: sources, Direct: direct && len(sources) == 1}
		}
	}
	bind("paint.surface", true, "surface")
	bind("paint.fill", false, "surface", "text")
	bind("paint.stroke", true, "border")
	bind("paint.label", true, "text")
	bind("paint.name", false, "text")
	bind("paint.font", false, "font")
	bind("paint.textSize", false, "text-size")
	bind("paint.nameSize", false, "text-size")
	bind("paint.radius", false, "radius")
	if isCollapsed {
		return out
	}
	if region.Layout.Gap == nil {
		bind("layout.gap", false, "spacing")
	}
	if region.Layout.Padding == nil {
		bind("layout.padding", false, "spacing")
	}
	switch region.Kind {
	case "primary-action":
		if roles["accent"] != "" {
			delete(out, "paint.fill")
			delete(out, "paint.stroke")
			delete(out, "paint.label")
			delete(out, "paint.name")
			bind("paint.fill", true, "accent")
			bind("paint.stroke", true, "accent")
			bind("paint.label", false, "accent", "surface", "text")
			bind("paint.name", false, "accent", "surface", "text")
		}
	case "action":
		if style.Finished {
			delete(out, "paint.fill")
			bind("paint.fill", true, "surface")
		}
		if roles["accent"] != "" {
			delete(out, "paint.stroke")
			bind("paint.stroke", true, "accent")
			if contrast, err := design.Contrast(style.Outline, style.Surface); err == nil && contrast >= 4.5 {
				delete(out, "paint.label")
				bind("paint.label", true, "accent")
			}
		}
	case "bar", "footer", "tabs", "nav", "sidebar":
		if roles["accent"] != "" {
			delete(out, "paint.fill")
			bind("paint.fill", false, "surface", "accent")
		}
	case "popover":
		delete(out, "paint.fill")
		bind("paint.fill", true, "surface")
	case "card", "field":
		if style.Finished {
			delete(out, "paint.fill")
			bind("paint.fill", true, "surface")
		}
	case "media", "map":
		if style.Finished {
			delete(out, "paint.fill")
			bind("paint.fill", false, "surface", "border")
		}
	case "spacer", "divider":
		delete(out, "paint.fill")
		if region.Status != registry.Proposed {
			delete(out, "paint.stroke")
		}
	case "text", "header":
		if style.Finished {
			delete(out, "paint.fill")
			if region.Status != registry.Proposed {
				delete(out, "paint.stroke")
			}
		}
	}
	return out
}
