// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package cli

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/c65llc/starboard/core"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func sceneExportProject(t *testing.T) string {
	t.Helper()
	dir := t.TempDir()
	write(t, dir, map[string]string{
		"starboard.yaml": renderConfig,
		"docs/flows/screens.yaml": `widgets:
  price-card:
    title: Price card
    layout: [{region: body, kind: card}]
screens:
  home.main:
    title: Home
    presentation: root
    area: home
    layout: [{region: price, widget: price-card}]
`,
	})
	return dir
}

func TestSceneExportIsDeterministicAndPreservesWidgetReferences(t *testing.T) {
	dir := sceneExportProject(t)
	code, first, errOut := run("--dir", dir, "export", "scene")
	require.Equal(t, 0, code, errOut)
	assert.Empty(t, errOut)
	code, second, errOut := run("--dir", dir, "export", "scene")
	require.Equal(t, 0, code, errOut)
	assert.Equal(t, first, second)
	var documents []core.SceneDocument
	require.NoError(t, json.Unmarshal([]byte(first), &documents))
	require.Len(t, documents, 2)
	assert.Equal(t, "home.main", documents[0].Screen)
	assert.Equal(t, "phone", documents[0].FormFactor)
	assert.Equal(t, "price-card", documents[0].Regions[0].Widget)
	assert.Empty(t, documents[0].Regions[0].Children)
	assert.Equal(t, "price-card", documents[1].Widget)
	assert.Equal(t, "#ffffff", documents[0].Surface)
	assert.Empty(t, documents[0].Bindings)
}

func TestSceneExportFiltersAndConfinesOutput(t *testing.T) {
	dir := sceneExportProject(t)
	output := t.TempDir()
	code, listed, errOut := run("--dir", dir, "export", "scene", "--screen", "home.main", "--form-factor", "tablet", "--out", output)
	require.Equal(t, 0, code, errOut)
	names := strings.Fields(listed)
	require.Len(t, names, 2)
	for _, name := range names {
		assert.Regexp(t, `^(screen|widget)\.[a-f0-9]{64}\.json$`, name)
		var document core.SceneDocument
		require.NoError(t, json.Unmarshal([]byte(read(t, output, name)), &document))
		if document.Screen != "" {
			assert.Equal(t, "tablet", document.FormFactor)
		}
	}
	code, again, errOut := run("--dir", dir, "export", "scene", "--screen", "home.main", "--form-factor", "tablet", "--out", output)
	require.Equal(t, 0, code, errOut)
	assert.Equal(t, listed, again)
	assert.NoFileExists(t, filepath.Join(dir, names[0]))
}

func TestSceneExportRefusesInvalidInputsWithoutWrites(t *testing.T) {
	dir := sceneExportProject(t)
	for _, args := range [][]string{{"--screen", "absent.screen"}, {"--form-factor", "missing"}, {"extra"}} {
		output := t.TempDir()
		cmd := append([]string{"--dir", dir, "export", "scene", "--out", output}, args...)
		code, out, errOut := run(cmd...)
		assert.NotEqual(t, 0, code, cmd)
		assert.Empty(t, out)
		assert.NotEmpty(t, errOut)
		entries, err := os.ReadDir(output)
		require.NoError(t, err)
		assert.Empty(t, entries)
	}
	missing := filepath.Join(t.TempDir(), "missing")
	code, _, errOut := run("--dir", dir, "export", "scene", "--out", missing)
	assert.Equal(t, 2, code)
	assert.Contains(t, errOut, "create")
}

func TestSceneExportNeverUsesFormFactorAsAnOutputPath(t *testing.T) {
	dir := sceneExportProject(t)
	write(t, dir, map[string]string{"starboard.yaml": renderConfig + "formFactors:\n  ../escape: {width: 100, height: 200}\n"})
	output := t.TempDir()
	code, listed, errOut := run("--dir", dir, "export", "scene", "--form-factor", "../escape", "--out", output)
	require.Equal(t, 0, code, errOut)
	for _, name := range strings.Fields(listed) {
		assert.Equal(t, filepath.Base(name), name)
		assert.Regexp(t, `^(screen|widget)\.[a-f0-9]{64}\.json$`, name)
		assert.FileExists(t, filepath.Join(output, name))
	}
}
