// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package wasmbridge

import (
	"encoding/json"
	"maps"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/c65llc/starboard/core"
)

func TestBridgeShouldPreserveSourceParametersWithoutJSONNumericCoercion(t *testing.T) {
	f := core.Files{
		"starboard.yaml": "version: 1\nplatforms:\n  web:\n    formFactors: [web-wide]\nareas: [plans]\n",
		"docs/flows/screens.yaml": `screens:
  plans.home:
    title: Plans
    area: plans
    presentation: root
    layout:
      - {region: action, kind: action, to: plans.home, params: {count: 9007199254740993, enabled: true, literal: "20"}}
`,
	}
	before := maps.Clone(f)
	original, err := core.Model(f)
	require.NoError(t, err)
	ok, value, message := call(t, "edit", map[string]any{"files": f, "ops": []map[string]any{{
		"op": "set", "screen": "plans.home", "path": "layout[0]", "key": "params",
		"valueSource": `{count: 9007199254740993, enabled: true, literal: "20"}`,
	}}})
	require.True(t, ok, message)
	var result core.EditResult
	require.NoError(t, json.Unmarshal(value, &result))
	next := maps.Clone(f)
	maps.Copy(next, result.Files)
	updated, err := core.Model(next)
	require.NoError(t, err)
	assert.Equal(t, original.Screens[0].Layout[0].Params, updated.Screens[0].Layout[0].Params)
	assert.Equal(t, original.Screens[0].Layout[0].ParamsSource, updated.Screens[0].Layout[0].ParamsSource)
	ok, _, message = call(t, "edit", map[string]any{"files": f, "ops": []map[string]any{{
		"op": "set", "screen": "plans.home", "path": "layout[0]", "key": "params", "valueSource": "[",
	}}})
	assert.False(t, ok)
	assert.Contains(t, message, "fix valueSource and retry")
	assert.Equal(t, before, f)
}
