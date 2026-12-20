//go:build darwin && sketchtool

// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package sketch

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"image/png"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

// This opt-in acceptance test uses the official free CLI on a disposable
// original document. Standard CI validates the published schemas on all hosts.
func TestPortableArchiveNativeSketchCLI(t *testing.T) {
	tool := os.Getenv("STARBOARD_SKETCHTOOL_PATH")
	require.True(t, filepath.IsAbs(tool), "set STARBOARD_SKETCHTOOL_PATH to the official Sketch.app/Contents/MacOS/sketchtool")
	command := func(args ...string) string {
		t.Helper()
		output, err := exec.Command(tool, args...).CombinedOutput()
		require.NoError(t, err, "%v: %s", args, output)
		return string(output)
	}
	version := strings.TrimSpace(command("--version"))
	directory := t.TempDir()
	data, err := Build(probeDocument())
	require.NoError(t, err)
	original := filepath.Join(directory, "probe.sketch")
	require.NoError(t, os.WriteFile(original, data, 0600))
	entries := archiveEntries(t, data)
	pagePath := entries["document.json"]["pages"].([]any)[0].(map[string]any)["_ref"].(string) + ".json"
	frame := entries[pagePath]["layers"].([]any)[0].(map[string]any)
	frameID := frame["do_objectID"].(string)
	command("metadata", original)
	duplicates := command("duplicates", original)
	require.GreaterOrEqual(t, strings.Count(duplicates, "No duplicates found"), 8)
	require.NotContains(t, duplicates, "Duplicate IDs found")
	output := filepath.Join(directory, "png")
	require.NoError(t, os.Mkdir(output, 0700))
	command("export", "frames", original, "--item="+frameID, "--formats=png", "--scales=1", "--output="+output)
	images, err := os.ReadDir(output)
	require.NoError(t, err)
	require.Len(t, images, 1)
	file, err := os.Open(filepath.Join(output, images[0].Name()))
	require.NoError(t, err)
	picture, err := png.Decode(file)
	require.NoError(t, file.Close())
	require.NoError(t, err)
	require.Equal(t, 320, picture.Bounds().Dx())
	require.Equal(t, 240, picture.Bounds().Dy())
	red, green, blue, alpha := picture.At(0, 0).RGBA()
	require.Equal(t, [4]uint32{65535, 65535, 65535, 65535}, [4]uint32{red, green, blue, alpha}, "the resolved white surface must remain opaque")
	exported, err := os.ReadFile(filepath.Join(output, images[0].Name()))
	require.NoError(t, err)
	migrated := filepath.Join(directory, "migrated.sketch")
	command("migrate", original, "--output="+migrated)
	migratedData, err := os.ReadFile(migrated)
	require.NoError(t, err)
	// Native saves may add archive entries and change their dates and ordering.
	// Inspect the document and page directly instead of applying writer checks.
	reopened := readNativeFrame(t, migratedData, pagePath)
	require.Equal(t, frameID, reopened["do_objectID"])
	oldRegion := frame["layers"].([]any)[1].(map[string]any)
	newRegion := reopened["layers"].([]any)[1].(map[string]any)
	require.Equal(t, oldRegion["do_objectID"], newRegion["do_objectID"])
	require.Equal(t, oldRegion["userInfo"], newRegion["userInfo"])
	oldText := oldRegion["layers"].([]any)[1].(map[string]any)["attributedString"].(map[string]any)["string"]
	newText := newRegion["layers"].([]any)[1].(map[string]any)["attributedString"].(map[string]any)["string"]
	require.Equal(t, oldText, newText)
	t.Logf("%s; frame %s; 320x240 opaque surface; PNG SHA-256 %x; native identities, region metadata and text retained", version, frameID, sha256.Sum256(exported))
}

func readNativeFrame(t *testing.T, native []byte, pagePath string) map[string]any {
	t.Helper()
	archive, err := zip.NewReader(bytes.NewReader(native), int64(len(native)))
	require.NoError(t, err)
	for _, file := range archive.File {
		if file.Name != pagePath {
			continue
		}
		stream, err := file.Open()
		require.NoError(t, err)
		var page map[string]any
		require.NoError(t, json.NewDecoder(stream).Decode(&page))
		require.NoError(t, stream.Close())
		return page["layers"].([]any)[0].(map[string]any)
	}
	t.Fatalf("native archive has no page %s", pagePath)
	return nil
}
