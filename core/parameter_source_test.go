// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package core

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/c65llc/starboard/internal/project"
	"github.com/c65llc/starboard/internal/yamlx"
)

func parameterProject() Files {
	f := widgetProject()
	f[screensFile] = `screens:
  plans.home:
    title: Plans
    area: plans
    presentation: root
    layout:
      - region: direct
        kind: action
        to: plans.home
        params: {count: 20, enabled: true, literal: "20", huge: 9007199254740993, decimal: 1.0, not-a-number: .nan, day: 2026-12-13, escaped: "line\n"}
      - region: navigation
        kind: menu
        items:
          - {label: Home, to: plans.home, params: {count: 20, enabled: true, literal: "20"}}
      - region: card
        widget: linked-action
        set:
          choose: {params: {count: 21, enabled: false, literal: "21"}}
    layouts:
      web-wide:
        - {region: override, kind: action, to: plans.home, params: {count: 22, enabled: true, literal: "22"}}
widgets:
  linked-action:
    title: Linked action
    layout:
      - {region: choose, kind: action, to: plans.home, params: {count: 20, enabled: true, literal: "20"}}
`
	return f
}

// modelJSON exercises the public wire contract rather than a private registry field.
func modelJSON(t *testing.T, f Files) map[string]any {
	t.Helper()
	m, err := Model(f)
	require.NoError(t, err)
	data, err := json.Marshal(m)
	require.NoError(t, err)
	var out map[string]any
	require.NoError(t, json.Unmarshal(data, &out))
	return out
}

func assertParameterSource(t *testing.T, record map[string]any, name, tag, value string) {
	t.Helper()
	sources, ok := record["paramsSource"].(map[string]any)
	require.True(t, ok, "the public model must expose source scalar values")
	literal, ok := sources[name].(string)
	require.True(t, ok, "parameter %s must have a source literal", name)
	n, ds := yamlx.Decode([]byte(literal), "parameter")
	require.Empty(t, ds)
	require.NotNil(t, n)
	assert.Equal(t, tag, n.ShortTag(), "parameter %s", name)
	assert.Equal(t, value, n.Value, "parameter %s", name)
}

func TestModelShouldPreserveParameterScalarSources(t *testing.T) {
	m := modelJSON(t, parameterProject())
	screen := m["screens"].([]any)[0].(map[string]any)
	layout := screen["layout"].([]any)
	direct := layout[0].(map[string]any)
	assert.Equal(t, map[string]any{"count": "20", "enabled": "true", "literal": "20", "huge": "9007199254740993", "decimal": "1.0", "not-a-number": ".nan", "day": "2026-12-13", "escaped": "line\n"}, direct["params"])
	for _, tc := range []struct{ name, tag, value string }{
		{"count", "!!int", "20"}, {"enabled", "!!bool", "true"},
		{"literal", "!!str", "20"}, {"huge", "!!int", "9007199254740993"},
		{"decimal", "!!float", "1.0"}, {"not-a-number", "!!float", ".nan"},
		{"day", "!!timestamp", "2026-12-13"},
		{"escaped", "!!str", "line\n"},
	} {
		t.Run(tc.name, func(t *testing.T) { assertParameterSource(t, direct, tc.name, tc.tag, tc.value) })
	}
	override := screen["layouts"].(map[string]any)["web-wide"].([]any)[0].(map[string]any)
	assertParameterSource(t, override, "count", "!!int", "22")
	assertParameterSource(t, override, "enabled", "!!bool", "true")
	assertParameterSource(t, override, "literal", "!!str", "22")
	nav := layout[1].(map[string]any)["items"].([]any)[0].(map[string]any)
	instance := layout[2].(map[string]any)
	set := instance["set"].(map[string]any)["choose"].(map[string]any)
	widget := m["widgets"].([]any)[0].(map[string]any)["layout"].([]any)[0].(map[string]any)
	for name, record := range map[string]map[string]any{"navigation": nav, "instance": instance, "set": set, "widget": widget} {
		t.Run(name, func(t *testing.T) {
			expected := "20"
			if name == "instance" || name == "set" {
				expected = "21"
			}
			assertParameterSource(t, record, "count", "!!int", expected)
			assertParameterSource(t, record, "literal", "!!str", expected)
			boolean := "true"
			if name == "instance" || name == "set" {
				boolean = "false"
			}
			assertParameterSource(t, record, "enabled", "!!bool", boolean)
		})
	}
}

func TestModelShouldPreserveInheritedParameterSources(t *testing.T) {
	f := baseProject("")
	base := `widgets:
  app-header:
    title: Header
    layout:
      - {region: header, kind: action, to: plans.home, params: {count: 20, enabled: true, literal: "20"}}
`
	f[".starboard/base/shell/screens.yaml"] = base
	f[project.LockFile] = string(project.LockFor(project.BaseInfo{
		Name: "shell", Repo: "../shell", Commit: basePin,
		Digest: project.BaseDigest(map[string][]byte{"screens.yaml": []byte(base)}), Widgets: []string{"app-header"},
	}))
	m := modelJSON(t, f)
	inherited := m["widgets"].([]any)[1].(map[string]any)["layout"].([]any)[0].(map[string]any)
	instance := m["screens"].([]any)[0].(map[string]any)["layout"].([]any)[0].(map[string]any)
	for name, record := range map[string]map[string]any{"definition": inherited, "instance": instance} {
		t.Run(name, func(t *testing.T) {
			assertParameterSource(t, record, "count", "!!int", "20")
			assertParameterSource(t, record, "enabled", "!!bool", "true")
			assertParameterSource(t, record, "literal", "!!str", "20")
		})
	}
}

func TestModelShouldPreserveVerbatimParameterTagSources(t *testing.T) {
	for name, value := range map[string]struct{ source, tag string }{
		"URI":                      {`!<tag:example.com,2026:kind> text`, "tag:example.com,2026:kind"},
		"escaped URI":              {`!<tag:example.com,2026:a%20name%25%3E> text`, "tag:example.com,2026:a name%>"},
		"Unicode URI":              {`!<tag:example.com,2026:caf%C3%A9> text`, "tag:example.com,2026:café"},
		"local tag":                {`!custom text`, "!custom"},
		"non-shorthand schema URI": {`!<tag:yaml.org,2002:custom%20kind> text`, "!!custom kind"},
	} {
		t.Run(name, func(t *testing.T) {
			files := parameterProject()
			files[screensFile] = strings.Replace(files[screensFile], `literal: "20"`, "literal: "+value.source, 1)
			model := modelJSON(t, files)
			direct := model["screens"].([]any)[0].(map[string]any)["layout"].([]any)[0].(map[string]any)
			assertParameterSource(t, direct, "literal", value.tag, "text")
			assert.Equal(t, "text", direct["params"].(map[string]any)["literal"])
		})
	}
}
