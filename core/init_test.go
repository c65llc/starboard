// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package core_test

import (
	"slices"
	"testing"

	"github.com/c65llc/starboard/core"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestInitShouldMatchCLIWithoutMutatingPlatformSelection(t *testing.T) {
	for _, platforms := range [][]string{nil, {"web"}, {"ios", "android", "custom-app", "web", "web"}} {
		t.Run("platforms="+marshal(t, platforms), func(t *testing.T) {
			original := slices.Clone(platforms)
			files, err := core.Init(platforms)
			require.NoError(t, err)
			assert.Equal(t, original, platforms)
			directory := t.TempDir()
			arguments := []string{"--dir", directory, "init"}
			for _, platform := range platforms {
				arguments = append(arguments, "--platform", platform)
			}
			code, output := starboard(t, arguments...)
			require.Zero(t, code, output)
			assert.Equal(t, readTree(t, directory), files)
			result, err := core.Lint(files, true)
			require.NoError(t, err)
			assert.Zero(t, result.Errors)
			assert.Zero(t, result.Warnings)
		})
	}
}

func TestInitShouldRefuseInvalidPlatformsWithoutPartialFiles(t *testing.T) {
	for _, platform := range []string{"", "Web", "../web", "web,ios", "a b"} {
		files, err := core.Init([]string{"web", platform})
		require.ErrorIs(t, err, core.ErrInitPlatform)
		assert.Nil(t, files)
		assert.Contains(t, err.Error(), "platform")
		assert.Contains(t, err.Error(), "lowercase")
	}
}

func TestInitShouldReturnIndependentCanonicalFiles(t *testing.T) {
	first, err := core.Init([]string{"web"})
	require.NoError(t, err)
	expected := first["starboard.yaml"]
	first["starboard.yaml"] = "changed"
	second, err := core.Init([]string{"web"})
	require.NoError(t, err)
	assert.Equal(t, expected, second["starboard.yaml"])
	formatted, err := core.Format(second)
	require.NoError(t, err)
	assert.Empty(t, formatted)
}
