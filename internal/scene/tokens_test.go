// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package scene_test

import (
	"encoding/json"
	"os"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/c65llc/starboard/internal/design"
	"github.com/c65llc/starboard/internal/registry"
	"github.com/c65llc/starboard/internal/render"
	"github.com/c65llc/starboard/internal/scene"
)

func tokenContract(t *testing.T) *design.Contract {
	t.Helper()
	data, err := os.ReadFile("../design/testdata/design-system/generated/json/tokens.json")
	require.NoError(t, err)
	contract, err := design.Parse(data)
	require.NoError(t, err)
	return contract
}

func TestRoleTokensOnlyNamesValuesTheRendererCanResolve(t *testing.T) {
	contract := tokenContract(t)
	defaults := scene.RoleTokens(contract, nil, nil, nil)
	assert.Equal(t, map[string]string{"surface": "surface", "text": "ink", "border": "border", "accent": "accent", "font": "font-sans", "spacing": "gap-sm", "radius": "radius-sm", "text-size": "text-sm"}, defaults)
	got := scene.RoleTokens(contract, map[string]string{"surface": "accent"}, map[string]string{"surface": "missing", "text": "font-sans"}, nil)
	assert.Equal(t, "accent", got["surface"], "a missing regional pick falls back to the project's pick")
	assert.NotContains(t, got, "text", "an existing token of the wrong type is not a usable binding")
	ink := contract.Tokens["ink"]
	ink.Modes = map[string]json.RawMessage{"appearance:dark": json.RawMessage(`"invalid colour"`)}
	contract.Tokens["ink"] = ink
	assert.NotContains(t, scene.RoleTokens(contract, nil, nil, map[string]string{"appearance": "dark"}), "text")
	assert.Contains(t, scene.RoleTokens(contract, nil, nil, map[string]string{"appearance": "obsolete"}), "text", "stale modes resolve to the usable base")
	assert.Empty(t, scene.RoleTokens(nil, nil, nil, nil))
}

func TestPaintBindingsDistinguishDirectTokensFromDerivedFinishes(t *testing.T) {
	contract := tokenContract(t)
	theme, _ := design.Resolve(contract, nil, nil)
	style := render.FromTheme(theme)
	roles := scene.RoleTokens(contract, nil, nil, nil)
	direct := func(names ...string) scene.TokenBinding { return scene.TokenBinding{Sources: names, Direct: true} }
	derived := func(names ...string) scene.TokenBinding { return scene.TokenBinding{Sources: names} }
	card := scene.PaintTokenBindings(registry.Region{Kind: "card"}, false, style, roles)
	assert.Equal(t, direct("surface"), card["paint.fill"])
	assert.Equal(t, direct("border"), card["paint.stroke"])
	assert.Equal(t, direct("ink"), card["paint.label"])
	assert.Equal(t, derived("ink"), card["paint.name"])
	assert.Equal(t, derived("radius-sm"), card["paint.radius"])
	assert.Equal(t, derived("text-sm"), card["paint.textSize"])
	assert.Equal(t, derived("font-sans"), card["paint.font"])
	assert.Equal(t, derived("gap-sm"), card["layout.padding"])
	primary := scene.PaintTokenBindings(registry.Region{Kind: "primary-action"}, false, style, roles)
	assert.Equal(t, direct("accent"), primary["paint.fill"])
	assert.Equal(t, direct("accent"), primary["paint.stroke"])
	assert.Equal(t, derived("accent", "ink", "surface"), primary["paint.label"], "contrast-selected ink is not a direct accent binding")
	chrome := scene.PaintTokenBindings(registry.Region{Kind: "bar"}, false, style, roles)
	assert.Equal(t, derived("accent", "surface"), chrome["paint.fill"])
	media := scene.PaintTokenBindings(registry.Region{Kind: "media"}, false, style, roles)
	assert.Equal(t, derived("border", "surface"), media["paint.fill"])
	assert.Equal(t, direct("surface"), scene.PaintTokenBindings(registry.Region{Kind: "popover"}, false, style, roles)["paint.fill"])
}

func TestBindingsRespectNeutralAbsentAccentAndExplicitLayoutValues(t *testing.T) {
	assert.Empty(t, scene.PaintTokenBindings(registry.Region{Kind: "primary-action"}, false, render.NeutralStyle(), nil))
	roles := map[string]string{"surface": "surface", "text": "ink", "border": "border", "spacing": "gap-sm"}
	style := render.FromTheme(design.Theme{Surface: "#ffffff", Text: "#222222", Border: "#aaaaaa", Spacing: 8})
	primary := scene.PaintTokenBindings(registry.Region{Kind: "primary-action"}, false, style, roles)
	assert.Equal(t, scene.TokenBinding{Sources: []string{"ink", "surface"}}, primary["paint.fill"])
	assert.Equal(t, scene.TokenBinding{Sources: []string{"border"}, Direct: true}, primary["paint.stroke"])
	assert.Equal(t, scene.TokenBinding{Sources: []string{"ink"}, Direct: true}, primary["paint.label"])
	zero := 0
	region := registry.Region{Kind: "card", Layout: registry.Layout{Gap: &zero, Padding: &zero}}
	got := scene.PaintTokenBindings(region, false, style, roles)
	assert.NotContains(t, got, "layout.gap")
	assert.NotContains(t, got, "layout.padding")
	for _, kind := range []string{"text", "header", "spacer", "divider"} {
		got = scene.PaintTokenBindings(registry.Region{Kind: kind}, false, style, roles)
		assert.NotContains(t, got, "paint.fill")
		assert.NotContains(t, got, "paint.stroke")
		got = scene.PaintTokenBindings(registry.Region{Kind: kind, Status: registry.Proposed}, false, style, roles)
		assert.Equal(t, []string{"border"}, got["paint.stroke"].Sources)
	}
}

func TestCollapsedBindingsUseOnlyTheParentsStripSources(t *testing.T) {
	roles := map[string]string{"surface": "surface", "text": "ink", "border": "border", "accent": "accent", "spacing": "gap-sm"}
	style := render.FromTheme(design.Theme{Surface: "#ffffff", Text: "#222222", Accent: "#008855", Spacing: 8})
	got := scene.PaintTokenBindings(registry.Region{Kind: "primary-action"}, true, style, roles)
	assert.Equal(t, scene.TokenBinding{Sources: []string{"ink", "surface"}}, got["paint.fill"])
	assert.Equal(t, scene.TokenBinding{Sources: []string{"border"}, Direct: true}, got["paint.stroke"])
	assert.NotContains(t, got, "layout.gap")
	assert.NotContains(t, got, "layout.padding")
}

func TestActionLabelBindingsFollowTheActualContrastChoice(t *testing.T) {
	for _, accent := range []string{"#000000", "#ffffff"} {
		style := render.FromTheme(design.Theme{Surface: "#ffffff", Text: "#222222", Accent: accent})
		got := scene.PaintTokenBindings(registry.Region{Kind: "action"}, false, style, map[string]string{"accent": "brand", "text": "ink", "surface": "surface"})
		expected := "brand"
		if accent == "#ffffff" {
			expected = "ink"
		}
		assert.Equal(t, scene.TokenBinding{Sources: []string{expected}, Direct: true}, got["paint.label"])
	}
	roles := map[string]string{"surface": "same", "text": "same"}
	got := scene.PaintTokenBindings(registry.Region{Kind: "column"}, false, render.FromTheme(design.Theme{Surface: "#ffffff", Text: "#ffffff"}), roles)
	assert.Equal(t, scene.TokenBinding{Sources: []string{"same"}}, got["paint.fill"], "deduplicating source names must not relabel a derived finish as direct")
}

func TestEveryDirectPaintBindingMatchesItsResolvedTokenValue(t *testing.T) {
	contract := tokenContract(t)
	theme, _ := design.Resolve(contract, nil, nil)
	style := render.FromTheme(theme)
	roles := scene.RoleTokens(contract, nil, nil, nil)
	for kind := range registry.Kinds {
		for _, proposed := range []bool{false, true} {
			region := registry.Region{Kind: kind}
			if proposed {
				region.Status = registry.Proposed
			}
			paint := style.PaintForRegion(kind, proposed)
			values := map[string]string{"paint.surface": style.Surface, "paint.fill": paint.Fill, "paint.stroke": paint.Stroke, "paint.label": paint.Label}
			for property, binding := range scene.PaintTokenBindings(region, false, style, roles) {
				if !binding.Direct {
					continue
				}
				require.Len(t, binding.Sources, 1)
				token, _ := design.Resolve(contract, map[string]string{"surface": binding.Sources[0]}, nil)
				assert.Equal(t, token.Surface, values[property], kind+"/"+property)
			}
		}
	}
}

func TestRegionalBindingsFollowRestylePreservedProjectDimensions(t *testing.T) {
	contract := tokenContract(t)
	spacing := contract.Tokens["gap-sm"]
	spacing.Value, spacing.Modes = json.RawMessage(`{"value":24,"unit":"px"}`), nil
	contract.Tokens["regional-gap"] = spacing
	text := contract.Tokens["text-sm"]
	text.Value, text.Modes = json.RawMessage(`{"value":30,"unit":"px"}`), nil
	contract.Tokens["regional-size"] = text
	ink := contract.Tokens["ink"]
	ink.Value, ink.Modes = json.RawMessage(`{"colorSpace":"srgb","components":[0.5,0.25,0.1],"alpha":1}`), nil
	contract.Tokens["regional-ink"] = ink
	baseTheme, problems := design.Resolve(contract, nil, nil)
	require.Empty(t, problems)
	base := render.FromTheme(baseTheme)
	for _, picks := range []map[string]string{
		{"spacing": "regional-gap", "text-size": "regional-size", "text": "regional-ink"},
		{"spacing": "accent", "text-size": "accent", "text": "regional-ink"},
		{"spacing": "missing", "text-size": "missing", "text": "regional-ink"},
	} {
		regionalTheme, _ := design.Resolve(contract, picks, nil)
		scoped := render.Restyle(base, render.FromTheme(regionalTheme))
		require.Equal(t, base.Gap, scoped.Gap)
		require.Equal(t, base.Pad, scoped.Pad)
		require.Equal(t, base.LabelSize, scoped.LabelSize)
		require.Equal(t, base.NameSize, scoped.NameSize)
		bindings := scene.PaintTokenBindings(registry.Region{Kind: "card"}, false, scoped, scene.RoleTokens(contract, nil, picks, nil))
		assert.Equal(t, []string{"gap-sm"}, bindings["layout.gap"].Sources)
		assert.Equal(t, []string{"gap-sm"}, bindings["layout.padding"].Sources)
		assert.Equal(t, []string{"text-sm"}, bindings["paint.textSize"].Sources)
		assert.Equal(t, []string{"text-sm"}, bindings["paint.nameSize"].Sources)
		assert.Equal(t, []string{"regional-ink"}, bindings["paint.label"].Sources)
	}
	invalidProject := map[string]string{"spacing": "accent", "text-size": "accent"}
	roles := scene.RoleTokens(contract, invalidProject, map[string]string{"spacing": "regional-gap", "text-size": "regional-size"}, nil)
	assert.NotContains(t, roles, "spacing", "regional layout tokens do not repair an unusable project dimension")
	assert.NotContains(t, roles, "text-size")
}
