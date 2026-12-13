// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package core

import (
	"encoding/json"
	"fmt"
	"maps"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// sourceEdit decodes the same additive JSON operation sent by worker consumers.
func sourceEdit(t *testing.T, f Files, fields map[string]any) (EditResult, error) {
	t.Helper()
	data, err := json.Marshal(fields)
	require.NoError(t, err)
	var op EditOp
	require.NoError(t, json.Unmarshal(data, &op))
	return Edit(f, []EditOp{op})
}

func TestEditShouldReplayParameterSourceLiteralsWithoutNumericCoercion(t *testing.T) {
	f := parameterProject()
	initial := maps.Clone(f)
	m := modelJSON(t, f)
	direct := m["screens"].([]any)[0].(map[string]any)["layout"].([]any)[0].(map[string]any)
	sources, ok := direct["paramsSource"].(map[string]any)
	require.True(t, ok)
	var entries []string
	for key, value := range sources {
		entries = append(entries, fmt.Sprintf("%q: %s", key, value))
	}
	source := `[{region: direct, kind: action, label: Updated, to: plans.home, params: {` + strings.Join(entries, ", ") + `}}]`
	res, err := sourceEdit(t, f, map[string]any{"op": "set", "screen": "plans.home", "key": "layout", "valueSource": source})
	require.NoError(t, err)
	require.Contains(t, res.Files, screensFile)
	next := maps.Clone(f)
	maps.Copy(next, res.Files)
	changedLayout := modelJSON(t, next)["screens"].([]any)[0].(map[string]any)["layout"].([]any)
	require.Len(t, changedLayout, 1, "the source-valued edit must retain the supplied layout")
	changed := changedLayout[0].(map[string]any)
	assert.Equal(t, "Updated", changed["label"])
	assert.Equal(t, direct["params"], changed["params"])
	assert.Equal(t, direct["paramsSource"], changed["paramsSource"])
	for _, tc := range []struct{ name, tag, value string }{
		{"count", "!!int", "20"}, {"enabled", "!!bool", "true"}, {"literal", "!!str", "20"},
		{"huge", "!!int", "9007199254740993"}, {"decimal", "!!float", "1.0"},
		{"not-a-number", "!!float", ".nan"}, {"day", "!!timestamp", "2026-12-13"},
	} {
		assertParameterSource(t, changed, tc.name, tc.tag, tc.value)
	}
	assert.Equal(t, initial, f, "the pure edit never mutates its input")
}

func TestEditShouldRefuseInvalidSourceValuesAtomically(t *testing.T) {
	for name, fields := range map[string]map[string]any{
		"empty document":   {"valueSource": "---\n# No value\n"},
		"empty":            {"valueSource": ""},
		"whitespace":       {"valueSource": "  \n"},
		"syntax":           {"valueSource": "["},
		"documents":        {"valueSource": "20\n---\n21"},
		"anchor":           {"valueSource": "&x 20"},
		"alias":            {"valueSource": "*x"},
		"merge":            {"valueSource": "{<<: {count: 20}}"},
		"both values":      {"valueSource": "20", "value": 20},
		"unused operation": {"op": "removeRegion", "path": "layout[0]", "valueSource": "20"},
	} {
		t.Run(name, func(t *testing.T) {
			f := parameterProject()
			before := maps.Clone(f)
			args := map[string]any{"op": "set", "screen": "plans.home", "path": "layout[0]", "key": "params"}
			maps.Copy(args, fields)
			result, err := sourceEdit(t, f, args)
			require.ErrorIs(t, err, ErrBadEdit)
			assert.Empty(t, result.Files)
			assert.Equal(t, before, f)
		})
	}
}

func TestSourceEditsShouldPreserveNullRemovalAndInstanceGuards(t *testing.T) {
	f := parameterProject()
	result, err := sourceEdit(t, f, map[string]any{"op": "set", "screen": "plans.home", "path": "layout[0]", "key": "to", "valueSource": "null"})
	require.NoError(t, err)
	next := maps.Clone(f)
	maps.Copy(next, result.Files)
	direct := modelJSON(t, next)["screens"].([]any)[0].(map[string]any)["layout"].([]any)[0].(map[string]any)
	assert.NotContains(t, direct, "params")
	assert.NotContains(t, direct, "paramsSource")
	assert.Equal(t, "", direct["to"])

	refused, err := sourceEdit(t, f, map[string]any{"op": "set", "screen": "plans.home", "path": "layout[2]", "key": "label", "valueSource": "Changed"})
	require.ErrorIs(t, err, ErrBadEdit)
	assert.Empty(t, refused.Files)
	inserted, err := sourceEdit(t, f, map[string]any{"op": "insertRegion", "screen": "plans.home", "index": 0, "valueSource": `{region: inserted, kind: action, to: plans.home, params: {count: 9007199254740993, enabled: true, literal: "20"}}`})
	require.NoError(t, err)
	next = maps.Clone(f)
	maps.Copy(next, inserted.Files)
	added := modelJSON(t, next)["screens"].([]any)[0].(map[string]any)["layout"].([]any)[0].(map[string]any)
	assertParameterSource(t, added, "count", "!!int", "9007199254740993")
	assertParameterSource(t, added, "enabled", "!!bool", "true")
	assertParameterSource(t, added, "literal", "!!str", "20")
}

func TestSourceEditShouldPreserveUnsupportedTagRefusal(t *testing.T) {
	f := parameterProject()
	before := maps.Clone(f)
	result, err := sourceEdit(t, f, map[string]any{"op": "set", "screen": "plans.home", "path": "layout[0]", "key": "params", "valueSource": `{custom: !example "tagged"}`})
	require.ErrorIs(t, err, ErrBadEdit)
	assert.Contains(t, err.Error(), "tags")
	assert.Empty(t, result.Files)
	assert.Equal(t, before, f)
}

func TestSourceEditsShouldRemainAtomicAcrossOperations(t *testing.T) {
	f := parameterProject()
	before := maps.Clone(f)
	invalid := "["
	result, err := Edit(f, []EditOp{
		{Op: "set", Screen: "plans.home", Key: "title", Value: "Changed"},
		{Op: "set", Screen: "plans.home", Path: "layout[0]", Key: "params", ValueSource: &invalid},
	})
	require.ErrorIs(t, err, ErrBadEdit)
	assert.Contains(t, err.Error(), "op 1")
	assert.Empty(t, result.Files)
	assert.Equal(t, before, f)
}
