// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package mcp

import (
	"bytes"
	"encoding/json"
	"maps"
	"os"
	"path/filepath"
	"testing"

	"github.com/c65llc/starboard/core"
	"github.com/santhosh-tekuri/jsonschema/v6"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestSceneGetMatchesCoreInReadOnlyModeWithoutWrites(t *testing.T) {
	fsys := travelApp(t)
	before := maps.Clone(fsys)
	r := callTool(t, fsys, Options{ReadOnly: true}, "starboard_scene_get", map[string]any{"screen": "trip.timeline", "formFactor": "phone"})
	require.False(t, r.IsError)
	var got core.SceneDocument
	require.NoError(t, json.Unmarshal([]byte(unfence(t, r, "json")), &got))
	files := map[string]string{}
	for name, data := range fsys {
		files[name] = string(data)
	}
	want, err := core.Scene(files, "trip.timeline", "phone", nil)
	require.NoError(t, err)
	assert.Equal(t, want, got)
	assert.Equal(t, before, fsys)
	agent := agentCall(t, files, "starboard_scene_get", map[string]any{"screen": "trip.timeline"})
	assert.False(t, agent.IsError)
	assert.Empty(t, agent.Changes)
	assert.Contains(t, agent.Audit, "starboard_scene_get")
}

func TestSceneGetWidgetAndStrictArguments(t *testing.T) {
	fsys := travelApp(t)
	ok(t, fsys, "starboard_widget_set", map[string]any{"id": "price-card", "fields": priceCardFields}, nil)
	var document core.SceneDocument
	ok(t, fsys, "starboard_scene_get", map[string]any{"widget": "price-card"}, &document)
	assert.Equal(t, "price-card", document.Widget)
	before := maps.Clone(fsys)
	for _, args := range []map[string]any{
		{}, {"screen": ""}, {"screen": nil}, {"screen": 2}, {"widget": ""}, {"widget": nil}, {"widget": 2},
		{"screen": "trip.timeline", "widget": "price-card"},
		{"widget": "price-card", "formFactor": "phone"},
		{"screen": "trip.timeline", "formFactor": nil},
		{"screen": "trip.timeline", "formFactor": ""},
		{"screen": "trip.timeline", "theme": map[string]any{"extra": true}},
		{"screen": "trip.timeline", "files": map[string]any{}},
		{"screen": "trip.timeline", "theme": map[string]any{"modes": map[string]any{"appearance": 2}}},
	} {
		assert.NotEmpty(t, fails(t, fsys, "starboard_scene_get", args), args)
	}
	assert.Contains(t, fails(t, fsys, "starboard_scene_get", map[string]any{"screen": "missing.screen"}), "starboard_query")
	assert.Contains(t, fails(t, fsys, "starboard_scene_get", map[string]any{"widget": "missing"}), "starboard_widget_get")
	assert.Equal(t, before, fsys)
}

func TestSceneGetResolvesThemesAndMatchesCoreErrors(t *testing.T) {
	fsys := travelApp(t)
	fsys["starboard.yaml"] = append(fsys["starboard.yaml"], []byte("design:\n  path: brand\n")...)
	for _, name := range []string{"airframe.yaml", "design-system/generated/json/tokens.json"} {
		data, err := os.ReadFile(filepath.Join("..", "design", "testdata", filepath.FromSlash(name)))
		require.NoError(t, err)
		fsys["brand/"+name] = data
	}
	files := map[string]string{}
	for name, data := range fsys {
		files[name] = string(data)
	}
	for _, theme := range []*core.Theme{nil, {}, {Modes: map[string]string{"appearance": "dark"}}} {
		var got core.SceneDocument
		ok(t, fsys, "starboard_scene_get", map[string]any{"screen": "trip.timeline", "theme": theme}, &got)
		want, err := core.Scene(files, "trip.timeline", "", theme)
		require.NoError(t, err)
		assert.Equal(t, want, got)
	}
	delete(fsys, "brand/design-system/generated/json/tokens.json")
	delete(files, "brand/design-system/generated/json/tokens.json")
	var unavailable core.SceneDocument
	ok(t, fsys, "starboard_scene_get", map[string]any{"screen": "trip.timeline", "theme": map[string]any{}}, &unavailable)
	fallback, err := core.Scene(files, "trip.timeline", "", &core.Theme{})
	require.NoError(t, err)
	assert.Equal(t, fallback, unavailable)
	assert.Empty(t, unavailable.Bindings)
	assert.Contains(t, fails(t, fsys, "starboard_scene_get", map[string]any{"screen": "trip.timeline", "formFactor": "missing"}), "starboard_screen_get")
	invalid := travelApp(t)
	invalid["starboard.yaml"] = []byte("not: [valid")
	assert.Contains(t, fails(t, invalid, "starboard_scene_get", map[string]any{"screen": "trip.timeline"}), "starboard_lint")
}

func TestSceneToolInputSchemaMatchesStrictTargetAndThemeContract(t *testing.T) {
	data, err := json.Marshal(sceneGetTool.input)
	require.NoError(t, err)
	document, err := jsonschema.UnmarshalJSON(bytes.NewReader(data))
	require.NoError(t, err)
	compiler := jsonschema.NewCompiler()
	const resource = "https://starboard.example/scene-tool-input.json"
	require.NoError(t, compiler.AddResource(resource, document))
	compiled, err := compiler.Compile(resource)
	require.NoError(t, err)
	for _, args := range []map[string]any{
		{"screen": "trip.timeline"}, {"widget": "price-card"},
		{"screen": "trip.timeline", "theme": nil},
		{"screen": "trip.timeline", "formFactor": "phone", "theme": map[string]any{"modes": map[string]any{"appearance": "dark"}}},
	} {
		assert.NoError(t, compiled.Validate(args))
	}
	for _, args := range []map[string]any{
		{}, {"screen": ""}, {"widget": nil}, {"screen": "a.b", "widget": "card"},
		{"widget": "card", "formFactor": "phone"}, {"screen": "a.b", "formFactor": nil},
		{"screen": "a.b", "files": map[string]any{}},
		{"screen": "a.b", "theme": map[string]any{"extra": true}},
		{"screen": "a.b", "theme": map[string]any{"modes": map[string]any{"appearance": true}}},
	} {
		assert.Error(t, compiled.Validate(args))
	}
}
