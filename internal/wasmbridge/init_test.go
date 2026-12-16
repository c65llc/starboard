// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package wasmbridge

import (
	"encoding/json"
	"testing"

	"github.com/c65llc/starboard/core"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestInitBridgeShouldReturnACompleteStarterWithoutAProjectInput(t *testing.T) {
	ok, value, message := call(t, "init", map[string]any{"platforms": []string{"web"}})
	require.True(t, ok, message)
	var files core.Files
	require.NoError(t, json.Unmarshal([]byte(value), &files))
	assert.Contains(t, files["starboard.yaml"], "web:")
	assert.Contains(t, files, "docs/flows/screens.yaml")
	assert.Contains(t, files, ".gitattributes")
}

func TestInitBridgeShouldRejectMalformedOrUnknownArguments(t *testing.T) {
	for name, arguments := range map[string]map[string]any{
		"string":        {"platforms": "web"},
		"mixed array":   {"platforms": []any{"web", true}},
		"unknown field": {"platform": []string{"web"}},
		"invalid name":  {"platforms": []string{"Web"}},
	} {
		t.Run(name, func(t *testing.T) {
			ok, _, message := call(t, "init", arguments)
			assert.False(t, ok)
			assert.NotContains(t, message, "unknown function")
			assert.NotEmpty(t, message)
		})
	}
}
