// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package figmaclient

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestFrameBoundsShouldBatchAndDeduplicateNodesAtTheMetadataVersion(t *testing.T) {
	calls := 0
	client := fakeClient(t, func(w http.ResponseWriter, r *http.Request) {
		calls++
		assert.Equal(t, "/v1/files/ExampleKey/nodes", r.URL.Path)
		assert.Equal(t, "1:2,3:4", r.URL.Query().Get("ids"))
		assert.Equal(t, "1", r.URL.Query().Get("depth"))
		assert.Equal(t, "opaque/+version", r.URL.Query().Get("version"))
		assert.Equal(t, fixtureCredential, r.Header.Get("X-Figma-Token"))
		_, err := fmt.Fprint(w, `{"nodes":{"1:2":{"document":{"id":"1:2","absoluteBoundingBox":{"width":375,"height":812}}},"3:4":{"document":{"id":"3:4","absoluteBoundingBox":{"width":1440,"height":900}}}}}`)
		assert.NoError(t, err)
	})
	frames, err := client.FrameBounds(context.Background(), []string{frameURL, strings.Replace(frameURL, "1-2", "3-4", 1), frameURL}, "opaque/+version")
	require.NoError(t, err)
	assert.Equal(t, map[string]Bounds{"1:2": {Width: 375, Height: 812}, "3:4": {Width: 1440, Height: 900}}, frames)
	assert.Equal(t, 1, calls)
}

func TestFrameBoundsShouldRejectMissingOrInvalidNodesWithoutLeakingPayloads(t *testing.T) {
	for name, body := range map[string]string{
		"missing": `{"nodes":{}}`, "null": `{"nodes":{"1:2":null}}`,
		"missing document":    `{"nodes":{"1:2":{}}}`,
		"mismatched identity": `{"nodes":{"1:2":{"document":{"id":"3:4","absoluteBoundingBox":{"width":375,"height":812}}}}}`,
		"zero bounds":         `{"nodes":{"1:2":{"document":{"id":"1:2","absoluteBoundingBox":{"width":0,"height":812}}}}}`,
		"negative height":     `{"nodes":{"1:2":{"document":{"id":"1:2","absoluteBoundingBox":{"width":375,"height":-1}}}}}`,
		"HTTP payload":        fixtureCredential,
	} {
		t.Run(name, func(t *testing.T) {
			client := fakeClient(t, func(w http.ResponseWriter, _ *http.Request) { _, err := fmt.Fprint(w, body); assert.NoError(t, err) })
			_, err := client.FrameBounds(context.Background(), []string{frameURL}, "version")
			require.Error(t, err)
			assert.Contains(t, err.Error(), "geometry")
			assert.NotContains(t, err.Error(), fixtureCredential)
		})
	}
}

func TestFrameBoundsShouldPreflightAllSourcesAndRequireOneFileVersion(t *testing.T) {
	calls := 0
	client := fakeClient(t, func(w http.ResponseWriter, _ *http.Request) { calls++; w.WriteHeader(http.StatusInternalServerError) })
	for _, input := range []struct {
		addresses []string
		version   string
	}{
		{nil, "version"}, {[]string{frameURL}, ""},
		{[]string{frameURL, "https://attacker.invalid/" + fixtureCredential}, "version"},
		{[]string{frameURL, strings.Replace(frameURL, "ExampleKey", "AnotherKey", 1)}, "version"},
	} {
		_, err := client.FrameBounds(context.Background(), input.addresses, input.version)
		require.Error(t, err)
		assert.NotContains(t, err.Error(), fixtureCredential)
	}
	assert.Zero(t, calls)
}
