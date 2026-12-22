// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package schema

import (
	"bytes"
	"testing"

	"github.com/santhosh-tekuri/jsonschema/v6"
	"github.com/stretchr/testify/require"
)

func TestSchemaShouldAcceptStoryLinksOnWidgetsRegionsAndInstances(t *testing.T) {
	data, ok := Get("screens")
	require.True(t, ok)
	document, err := jsonschema.UnmarshalJSON(bytes.NewReader(data))
	require.NoError(t, err)
	id := document.(map[string]any)["$id"].(string)
	compiler := jsonschema.NewCompiler()
	require.NoError(t, compiler.AddResource(id, document))
	compiled, err := compiler.Compile(id)
	require.NoError(t, err)
	for _, story := range []any{"components-summary--default", "", 3, nil} {
		for _, where := range []string{"widget", "region", "instance"} {
			widget := map[string]any{"title": "Summary", "layout": []any{map[string]any{"region": "root", "kind": "text"}}}
			region := map[string]any{"region": "summary", "kind": "text"}
			instance := map[string]any{"region": "card", "widget": "summary"}
			entry := map[string]map[string]any{"widget": widget, "region": region, "instance": instance}[where]
			entry["story"] = story
			input := map[string]any{"widgets": map[string]any{"summary": widget}, "screens": map[string]any{"plans.home": map[string]any{"title": "Plans", "area": "plans", "presentation": "root", "layout": []any{region, instance}}}}
			if story == "components-summary--default" {
				require.NoError(t, compiled.Validate(input), where)
			} else {
				require.Error(t, compiled.Validate(input), where)
			}
		}
	}
}
