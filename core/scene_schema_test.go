// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package core

import (
	"bytes"
	"encoding/json"
	"fmt"
	"strings"
	"testing"

	"github.com/santhosh-tekuri/jsonschema/v6"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/c65llc/starboard/internal/schema"
)

func compileSceneSchema(t *testing.T) *jsonschema.Schema {
	t.Helper()
	data, ok := schema.Get("scene")
	require.True(t, ok, "the versioned scene schema must be embedded")
	document, err := jsonschema.UnmarshalJSON(bytes.NewReader(data))
	require.NoError(t, err)
	compiler := jsonschema.NewCompiler()
	url := "https://starboard.uijig.com/schema/v1/scene.json"
	require.NoError(t, compiler.AddResource(url, document))
	compiled, err := compiler.Compile(url)
	require.NoError(t, err)
	return compiled
}

func sceneJSON(t *testing.T, document SceneDocument) map[string]any {
	t.Helper()
	encoded, err := json.Marshal(document)
	require.NoError(t, err)
	var value map[string]any
	require.NoError(t, json.Unmarshal(encoded, &value))
	return value
}

func TestSceneSchemaValidatesNeutralThemedAndWidgetDocuments(t *testing.T) {
	compiled := compileSceneSchema(t)
	for _, theme := range []*Theme{nil, {}} {
		document, err := Scene(withDesign(t, ""), "trip.timeline", "phone", theme)
		require.NoError(t, err)
		assert.NoError(t, compiled.Validate(sceneJSON(t, document)))
		widget, err := WidgetScene(widgetProject(), "price-card", theme)
		require.NoError(t, err)
		assert.NoError(t, compiled.Validate(sceneJSON(t, widget)))
	}
}

func TestSceneSchemaRejectsMalformedVersionGeometryLayoutAndBindings(t *testing.T) {
	compiled := compileSceneSchema(t)
	document, err := Scene(withDesign(t, ""), "trip.timeline", "phone", &Theme{})
	require.NoError(t, err)
	for name, mutate := range map[string]func(map[string]any){
		"unsupported version": func(v map[string]any) { v["version"] = 2 },
		"missing regions":     func(v map[string]any) { delete(v, "regions") },
		"unknown field":       func(v map[string]any) { v["providerSecret"] = "invalid" },
		"negative width":      func(v map[string]any) { v["width"] = -1 },
		"null children": func(v map[string]any) {
			v["regions"].([]any)[0].(map[string]any)["children"] = nil
		},
		"unknown layout mode": func(v map[string]any) {
			v["regions"].([]any)[0].(map[string]any)["layout"].(map[string]any)["mode"] = "invented"
		},
		"unknown justification": func(v map[string]any) {
			v["regions"].([]any)[0].(map[string]any)["layout"].(map[string]any)["justify"] = "stretch"
		},
		"ambiguous direct binding": func(v map[string]any) {
			v["bindings"] = map[string]any{"surface": map[string]any{"sources": []any{"a", "b"}, "direct": true}}
		},
		"empty token name": func(v map[string]any) {
			v["bindings"] = map[string]any{"surface": map[string]any{"sources": []any{""}, "direct": true}}
		},
	} {
		t.Run(name, func(t *testing.T) {
			value := sceneJSON(t, document)
			mutate(value)
			assert.Error(t, compiled.Validate(value))
		})
	}
}

func TestSceneSchemaShouldPreserveAuthoredJustification(t *testing.T) {
	compiled := compileSceneSchema(t)
	for _, justify := range []string{"", "start"} {
		t.Run("justify="+justify, func(t *testing.T) {
			f := widgetProject()
			authored := ""
			if justify != "" {
				authored = "        justify: " + justify + "\n"
			}
			f[screensFile] = fmt.Sprintf(`screens:
  plans.home:
    title: Plans
    area: plans
    presentation: root
    layout:
      - region: actions
        kind: row
%s        children:
          - {region: back, kind: action, label: Back}
          - {region: save, kind: primary-action, label: Save}
`, authored)
			document, err := Scene(f, "plans.home", "web-wide", nil)
			require.NoError(t, err)
			value := sceneJSON(t, document)
			layout := value["regions"].([]any)[0].(map[string]any)["layout"].(map[string]any)
			assert.Equal(t, justify, layout["justify"])
			assert.NoError(t, compiled.Validate(value))
		})
	}
}

func TestSceneSchemaAcceptsLegacyInsetsAndRejectsMalformedPresentInsets(t *testing.T) {
	compiled := compileSceneSchema(t)
	document, err := Scene(withDesign(t, ""), "trip.timeline", "phone", nil)
	require.NoError(t, err)
	for name, insets := range map[string]any{
		"negative":     map[string]any{"top": -1, "right": 0, "bottom": 0, "left": 0},
		"missing edge": map[string]any{"top": 0, "right": 0, "bottom": 0},
		"extra field":  map[string]any{"top": 0, "right": 0, "bottom": 0, "left": 0, "unknown": 0},
		"null":         nil,
	} {
		t.Run(name, func(t *testing.T) {
			value := sceneJSON(t, document)
			value["regions"].([]any)[0].(map[string]any)["layout"].(map[string]any)["insets"] = insets
			assert.Error(t, compiled.Validate(value))
		})
	}
	legacy := sceneJSON(t, document)
	delete(legacy["regions"].([]any)[0].(map[string]any)["layout"].(map[string]any), "insets")
	assert.NoError(t, compiled.Validate(legacy))
}

func TestSceneSchemaShouldExcludeEditorMetadataFromWidgetOverrides(t *testing.T) {
	files := widgetProject()
	files[screensFile] = strings.Replace(widgetScreens, "name: {label: Pro}", `name: {label: Pro}
          choose: {to: plans.home, params: {count: 20, enabled: true, literal: "20"}}`, 1)
	document, err := Scene(files, "plans.home", "web-wide", nil)
	require.NoError(t, err)
	value := sceneJSON(t, document)
	overrides := value["regions"].([]any)[0].(map[string]any)["set"].(map[string]any)
	choose := overrides["choose"].(map[string]any)
	assert.Equal(t, "plans.home", choose["to"])
	assert.Equal(t, map[string]any{"count": "20", "enabled": "true", "literal": "20"}, choose["params"])
	assert.NotContains(t, choose, "paramsSource")
	assert.NoError(t, compileSceneSchema(t).Validate(value))
}
