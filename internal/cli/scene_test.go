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

func TestSceneExportRefusesBrokenProjectsBeforeWriting(t *testing.T) {
	for _, config := range []string{"not: [valid", "version: 1\n"} {
		dir := t.TempDir()
		write(t, dir, map[string]string{"starboard.yaml": config, "docs/flows/screens.yaml": "screens: {home.main: 7}\n"})
		output := t.TempDir()
		code, out, errOut := run("--dir", dir, "export", "scene", "--out", output)
		assert.Equal(t, 1, code)
		assert.Empty(t, out)
		assert.NotEmpty(t, errOut)
		entries, err := os.ReadDir(output)
		require.NoError(t, err)
		assert.Empty(t, entries)
	}
	code, out, errOut := run("--dir", t.TempDir(), "export", "scene")
	assert.Equal(t, 2, code)
	assert.Empty(t, out)
	assert.Contains(t, errOut, "starboard init")
}

func TestSceneExportReportsAtomicOutputFailureWithoutChangingSources(t *testing.T) {
	dir := sceneExportProject(t)
	source := read(t, dir, "docs/flows/screens.yaml")
	output := t.TempDir()
	code, listed, errOut := run("--dir", dir, "export", "scene", "--out", output)
	require.Equal(t, 0, code, errOut)
	first := strings.Fields(listed)[0]
	require.NoError(t, os.Remove(filepath.Join(output, first)))
	require.NoError(t, os.Mkdir(filepath.Join(output, first), 0o750))
	code, _, errOut = run("--dir", dir, "export", "scene", "--out", output)
	assert.Equal(t, 2, code)
	assert.Contains(t, errOut, first)
	assert.Contains(t, errOut, "check output permissions and retry")
	assert.Equal(t, source, read(t, dir, "docs/flows/screens.yaml"))
}

func TestSceneExportEmptyProjectWritesAnEmptyArray(t *testing.T) {
	dir := t.TempDir()
	write(t, dir, map[string]string{"starboard.yaml": "version: 1\n"})
	code, out, errOut := run("--dir", dir, "export", "scene")
	assert.Equal(t, 0, code, errOut)
	assert.Equal(t, "[]\n", out)
}

func TestSceneExportThemeMatchesCoreScreensAndWidgets(t *testing.T) {
	dir := themedProject(t)
	write(t, dir, map[string]string{"docs/flows/screens.yaml": themedScreens + themedWidget})
	files := core.Files{}
	for _, name := range []string{"starboard.yaml", "docs/flows/screens.yaml", "brand/airframe.yaml", "brand/design-system/generated/json/tokens.json"} {
		files[name] = read(t, dir, name)
	}
	for _, args := range [][]string{nil, {"--theme"}, {"--mode", "appearance=dark"}, {"--mode", "appearance=dark", "--mode", "density=compact"}} {
		code, output, errOut := run(append([]string{"--dir", dir, "export", "scene"}, args...)...)
		require.Equal(t, ExitOK, code, errOut)
		assert.Empty(t, errOut)
		var actual []core.SceneDocument
		require.NoError(t, json.Unmarshal([]byte(output), &actual))
		var theme *core.Theme
		if len(args) > 0 {
			theme = &core.Theme{Modes: map[string]string{}}
			for i := 0; i < len(args); i++ {
				if args[i] == "--mode" {
					axis, value, _ := strings.Cut(args[i+1], "=")
					theme.Modes[axis] = value
					i++
				}
			}
		}
		screen, err := core.Scene(files, "home.main", "phone", theme)
		require.NoError(t, err)
		widget, err := core.WidgetScene(files, "plan-card", theme)
		require.NoError(t, err)
		assert.Equal(t, []core.SceneDocument{screen, widget}, actual)
		if theme == nil {
			assert.Equal(t, "#ffffff", actual[0].Surface)
			assert.Empty(t, actual[0].Bindings)
		} else {
			assert.NotEmpty(t, actual[0].Bindings)
			assert.NotEmpty(t, actual[1].Bindings)
			assert.Equal(t, screen.Modes, actual[0].Modes)
		}
	}
}

func TestSceneExportThemeModesAreDeterministicAcrossFilesAndFlagOrder(t *testing.T) {
	dir := themedProject(t)
	write(t, dir, map[string]string{"docs/flows/screens.yaml": themedScreens + themedWidget})
	args := []string{"--dir", dir, "export", "scene", "--mode", "appearance=dark", "--mode", "density=compact"}
	code, output, errOut := run(args...)
	require.Equal(t, ExitOK, code, errOut)
	code, reordered, errOut := run("--dir", dir, "export", "scene", "--theme", "--mode", "density=compact", "--mode", "appearance=dark")
	require.Equal(t, ExitOK, code, errOut)
	assert.Equal(t, output, reordered)
	var expected []core.SceneDocument
	require.NoError(t, json.Unmarshal([]byte(output), &expected))
	destination := t.TempDir()
	code, listed, errOut := run(append(args, "--out", destination)...)
	require.Equal(t, ExitOK, code, errOut)
	var actual []core.SceneDocument
	for _, name := range strings.Fields(listed) {
		var document core.SceneDocument
		require.NoError(t, json.Unmarshal([]byte(read(t, destination, name)), &document))
		actual = append(actual, document)
	}
	assert.ElementsMatch(t, expected, actual)
	for _, document := range actual {
		assert.Equal(t, map[string]string{"appearance": "dark", "density": "compact"}, document.Modes)
	}
}

func TestSceneExportThemeRefusesInvalidRequestsBeforeAnyWrite(t *testing.T) {
	dir := themedProject(t)
	for _, test := range []struct {
		args    []string
		message string
	}{
		{[]string{"--mode", "dark"}, "AXIS=VALUE"},
		{[]string{"--mode", "appearance="}, "AXIS=VALUE"},
		{[]string{"--mode", "=dark"}, "AXIS=VALUE"},
		{[]string{"--mode", "appearance=sepia"}, "use light or dark"},
		{[]string{"--mode", "contrast=high"}, "use appearance or density"},
	} {
		destination := t.TempDir()
		write(t, destination, map[string]string{"designer.json": "preserve me"})
		args := append([]string{"--dir", dir, "export", "scene", "--out", destination}, test.args...)
		code, output, errOut := run(args...)
		assert.Equal(t, ExitUsage, code)
		assert.Empty(t, output)
		assert.Contains(t, errOut, "starboard export scene:")
		assert.Contains(t, errOut, test.message)
		assert.Equal(t, "preserve me", read(t, destination, "designer.json"))
		entries, err := os.ReadDir(destination)
		require.NoError(t, err)
		assert.Len(t, entries, 1)
	}
}

func TestSceneExportThemeRequiresAUsableDesignContract(t *testing.T) {
	bare := sceneExportProject(t)
	broken := themedProject(t)
	require.NoError(t, os.Remove(filepath.Join(broken, "brand/design-system/generated/json/tokens.json")))
	for _, test := range []struct{ dir, message string }{
		{bare, "add design.path to starboard.yaml"},
		{broken, "no usable token contract; run starboard lint"},
	} {
		for _, args := range [][]string{{"--theme"}, {"--mode", "appearance=dark"}} {
			destination := t.TempDir()
			code, output, errOut := run(append([]string{"--dir", test.dir, "export", "scene", "--out", destination}, args...)...)
			assert.Equal(t, ExitUsage, code)
			assert.Empty(t, output)
			assert.Contains(t, errOut, "starboard export scene:")
			assert.Contains(t, errOut, test.message)
			entries, err := os.ReadDir(destination)
			require.NoError(t, err)
			assert.Empty(t, entries)
		}
		code, _, errOut := run("--dir", test.dir, "export", "scene")
		assert.Equal(t, ExitOK, code, errOut)
	}
}

func TestSceneExportThemeHonorsAnExplicitContractWithoutAirframeManifest(t *testing.T) {
	dir := themedProject(t)
	code, original, errOut := run("--dir", dir, "export", "scene", "--mode", "appearance=dark")
	require.Equal(t, ExitOK, code, errOut)
	config := strings.Replace(read(t, dir, "starboard.yaml"), "path: brand", "path: brand\n  contract: custom/tokens.json", 1)
	contract := read(t, dir, "brand/design-system/generated/json/tokens.json")
	write(t, dir, map[string]string{"starboard.yaml": config, "brand/custom/tokens.json": contract})
	require.NoError(t, os.Remove(filepath.Join(dir, "brand/airframe.yaml")))
	require.NoError(t, os.Remove(filepath.Join(dir, "brand/design-system/generated/json/tokens.json")))
	code, actual, errOut := run("--dir", dir, "export", "scene", "--mode", "appearance=dark")
	require.Equal(t, ExitOK, code, errOut)
	assert.Empty(t, errOut)
	assert.Equal(t, original, actual)
	assert.Equal(t, config, read(t, dir, "starboard.yaml"))
	assert.Equal(t, contract, read(t, dir, "brand/custom/tokens.json"))
}
