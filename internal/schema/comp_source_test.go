// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package schema

import (
	"bytes"
	"testing"

	"github.com/santhosh-tekuri/jsonschema/v6"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestScreensSchemaShouldValidateFigmaCompSources(t *testing.T) {
	data, ok := Get("screens")
	require.True(t, ok)
	document, err := jsonschema.UnmarshalJSON(bytes.NewReader(data))
	require.NoError(t, err)
	identifier := document.(map[string]any)["$id"].(string)
	compiler := jsonschema.NewCompiler()
	require.NoError(t, compiler.AddResource(identifier, document))
	compiled, err := compiler.Compile(identifier)
	require.NoError(t, err)
	for name, value := range map[string]struct {
		source map[string]any
		valid  bool
	}{
		"source":          {map[string]any{"figma": "https://www.figma.com/design/ExampleKey/Plans?node-id=1-2", "file": "comps/phone.png", "version": "123"}, true},
		"penpot source":   {map[string]any{"penpot": "https://design.penpot.app/#/workspace?file-id=123", "file": "comps/phone.png", "version": "123"}, true},
		"mixed providers": {map[string]any{"penpot": "example", "figma": "example", "file": "comps/phone.png"}, false},
		"unpulled source": {map[string]any{"figma": "https://www.figma.com/design/ExampleKey/Plans?node-id=1-2", "file": "comps/phone.png"}, true},
		"missing source":  {map[string]any{"file": "comps/phone.png"}, false},
		"missing path":    {map[string]any{"figma": "example"}, false},
		"not PNG":         {map[string]any{"figma": "example", "file": "comps/phone.svg"}, false},
		"numeric version": {map[string]any{"figma": "example", "file": "comps/phone.png", "version": 123}, false},
		"unknown field":   {map[string]any{"figma": "example", "file": "comps/phone.png", "token": "forbidden"}, false},
	} {
		t.Run(name, func(t *testing.T) {
			input := map[string]any{"screens": map[string]any{"plans.home": map[string]any{
				"title": "Plans", "area": "plans", "presentation": "root",
				"comp": map[string]any{"phone": value.source, "web-wide": "comps/desktop.png"},
			}}}
			if value.valid {
				assert.NoError(t, compiled.Validate(input))
			} else {
				assert.Error(t, compiled.Validate(input))
			}
		})
	}
}

func TestPenpotConfigurationSchemaAcceptsOnlyBaseURLString(t *testing.T) {
	compiled := compile(t, "config")
	assert.NoError(t, compiled.Validate(map[string]any{"version": 1, "penpot": map[string]any{"baseUrl": "http://127.0.0.1:9287"}}))
	assert.NoError(t, compiled.Validate(map[string]any{"version": 1, "penpot": map[string]any{}}))
	assert.Error(t, compiled.Validate(map[string]any{"version": 1, "penpot": map[string]any{"baseUrl": 123}}))
	assert.Error(t, compiled.Validate(map[string]any{"version": 1, "penpot": map[string]any{"token": "example"}}))
}
