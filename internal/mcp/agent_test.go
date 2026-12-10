// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package mcp

import (
	"encoding/json"
	"slices"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// memFiles is fsys as the page holds it.
func memFiles(t *testing.T) map[string]string {
	t.Helper()
	out := map[string]string{}
	for name, data := range travelApp(t) {
		out[name] = string(data)
	}
	return out
}

func agentCall(t *testing.T, files map[string]string, name string, args any) AgentResult {
	t.Helper()
	raw, err := json.Marshal(args)
	require.NoError(t, err)
	r, err := AgentCall(files, name, raw)
	require.NoError(t, err)
	return r
}

func TestAgentToolsMatchTheServerLessGenerate(t *testing.T) {
	c := AgentTools()
	assert.Equal(t, UntrustedDataRule, c.FenceRule)
	assert.Contains(t, c.Instructions, "proposals")
	var names []string
	for _, tl := range c.Tools {
		names = append(names, tl.Name)
		assert.NotEmpty(t, tl.InputSchema)
	}
	assert.NotContains(t, names, "starboard_generate")
	assert.Contains(t, names, "starboard_screen_set")
	assert.Len(t, names, len(tools)-1)
	i := slices.IndexFunc(c.Tools, func(tl AgentTool) bool { return tl.Name == "starboard_flow_set" })
	assert.True(t, c.Tools[i].Writes)
}

func TestAgentCallReadsAndChangesNothing(t *testing.T) {
	files := memFiles(t)
	r := agentCall(t, files, "starboard_screen_get", map[string]any{"id": "trip.timeline"})
	assert.False(t, r.IsError)
	assert.Empty(t, r.Changes)
	require.NotEmpty(t, r.Content)
	assert.True(t, strings.HasPrefix(r.Content[0].Text, "<untrusted-data"), "project text is fenced")
}

func TestAgentCallReturnsWritesAsChangesWithoutTouchingTheFiles(t *testing.T) {
	files := memFiles(t)
	was := files[registryFile]
	r := agentCall(t, files, "starboard_screen_set", map[string]any{"id": "trip.notes", "fields": map[string]any{
		"title": "Notes", "area": "trip", "purpose": "Shared notes.", "presentation": "push", "status": "proposed",
	}})
	assert.False(t, r.IsError)
	require.Contains(t, r.Changes, registryFile)
	assert.Contains(t, *r.Changes[registryFile], "trip.notes:")
	assert.Equal(t, was, files[registryFile], "the caller's files are left as they were")
	// The call is audit-logged as the MCP server logs one.
	assert.Contains(t, r.Audit, "tool=starboard_screen_set class=write")
	assert.Contains(t, r.Audit, "outcome=ok")
}

func TestAgentCallDeletesAScreenInTheRegistry(t *testing.T) {
	files := memFiles(t)
	r := agentCall(t, files, "starboard_screen_set", map[string]any{"id": "trip.timeline", "delete": true})
	assert.False(t, r.IsError)
	require.Contains(t, r.Changes, registryFile)
	require.NotNil(t, r.Changes[registryFile])
	assert.NotContains(t, *r.Changes[registryFile], "trip.timeline:")
}

func TestAgentCallToolErrorsAreResultsTheModelSees(t *testing.T) {
	r := agentCall(t, memFiles(t), "starboard_screen_get", map[string]any{"id": "no.such"})
	assert.True(t, r.IsError)
	assert.Empty(t, r.Changes)
	r = agentCall(t, memFiles(t), "starboard_screen_get", map[string]any{"nope": 1})
	assert.True(t, r.IsError, "bad arguments too")
}

func TestAgentCallRefusesUnknownAndLeftOutTools(t *testing.T) {
	for _, name := range []string{"starboard_generate", "nope"} {
		_, err := AgentCall(memFiles(t), name, nil)
		assert.ErrorContains(t, err, "unknown tool")
	}
}
