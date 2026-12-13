// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package core

import (
	"maps"

	"github.com/c65llc/starboard/internal/design"
	"github.com/c65llc/starboard/internal/project"
	"github.com/c65llc/starboard/internal/registry"
	"github.com/c65llc/starboard/internal/render"
	"github.com/c65llc/starboard/internal/scene"
)

// SceneTokenBinding names the validated tokens contributing to a property.
// Direct allows binding its one source; derived finishes retain resolved values.
type SceneTokenBinding = scene.TokenBinding

type sceneStyle struct {
	render.Style
	contract                                *design.Contract
	projectTokens, modes, roles, roleTokens map[string]string
}

func sceneStyleFor(p *project.Project, theme *Theme) sceneStyle {
	style, contract := resolvedStyle(p, theme)
	out := sceneStyle{Style: style, contract: contract}
	if contract != nil {
		out.projectTokens = p.Config.Design.Tokens
		out.modes = theme.Modes
	}
	out.roleTokens = scene.RoleTokens(contract, out.projectTokens, nil, out.modes)
	return out
}

func (style sceneStyle) resolveModes() map[string]string {
	return design.ResolveModes(style.contract, style.modes)
}

func (style sceneStyle) bindSurface() map[string]SceneTokenBinding {
	out := map[string]SceneTokenBinding{}
	if name := style.roleTokens["surface"]; name != "" {
		out["surface"] = SceneTokenBinding{Sources: []string{name}, Direct: true}
	}
	return out
}

func (style sceneStyle) applyRegionStyle(region *registry.Region, isCollapsed bool) sceneStyle {
	if isCollapsed || len(region.Style) == 0 || style.Scoped == nil {
		return style
	}
	style.roles = maps.Clone(style.roles)
	if style.roles == nil {
		style.roles = map[string]string{}
	}
	maps.Copy(style.roles, region.Style)
	style.Style = render.Restyle(style.Style, style.Scoped.For(style.roles))
	// Descendants reuse their parent's validated sources until their own style
	// changes, avoiding repeated token parsing for every ordinary region.
	style.roleTokens = scene.RoleTokens(style.contract, style.projectTokens, style.roles, style.modes)
	return style
}
