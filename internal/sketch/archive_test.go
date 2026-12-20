// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package sketch

import (
	"archive/tar"
	"archive/zip"
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"os"
	"path"
	"slices"
	"strings"
	"testing"

	"github.com/santhosh-tekuri/jsonschema/v6"
	"github.com/stretchr/testify/require"
)

func probeDocument() Document {
	return Document{ProjectID: "suite.probe", ModeKey: "appearance:light", Pages: []Page{{
		Key: "checkout", Name: "Checkout", Frames: []Frame{{
			Key: "checkout.main|phone", Name: "Checkout (phone)", Reference: "starboard:checkout.main", Bounds: Rect{Width: 320, Height: 240}, Background: Color{Red: 1, Green: 1, Blue: 1, Alpha: 1},
			Layers: []Layer{{
				Key: "cart", Name: "cart", Kind: Group, Bounds: Rect{X: 12, Y: 18, Width: 296, Height: 100},
				Reference: "starboard:checkout.main#cart", Authored: json.RawMessage(`{"region":"cart","kind":"column","gap":8}`),
				Children: []Layer{
					{Key: "surface", Name: "Surface", Kind: Rectangle, Bounds: Rect{Width: 296, Height: 100}, Fill: &Color{Red: .2, Green: .4, Blue: .7, Alpha: 1}, Stroke: &Stroke{Color: Color{Alpha: 1}, Width: 1, Dashed: true}, Radius: 6},
					{Key: "label", Name: "Label", Kind: Text, Bounds: Rect{X: 10, Y: 8, Width: 200, Height: 25}, Text: &TextContent{Value: "Cart 🐟", Font: "Helvetica", Size: 14, Color: Color{Alpha: 1}, Centered: true}},
				},
			}},
		}},
	}}}
}

func archiveEntries(t *testing.T, data []byte) map[string]map[string]any {
	t.Helper()
	reader, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	require.NoError(t, err)
	entries := make(map[string]map[string]any)
	var names []string
	for _, file := range reader.File {
		names = append(names, file.Name)
		require.Equal(t, uint16(zip.Deflate), file.Method)
		require.Equal(t, 1980, file.Modified.Year())
		stream, err := file.Open()
		require.NoError(t, err)
		var value map[string]any
		require.NoError(t, json.NewDecoder(stream).Decode(&value))
		require.NoError(t, stream.Close())
		entries[file.Name] = value
	}
	require.True(t, slices.IsSorted(names))
	return entries
}

func compileSketchSchemas(t *testing.T) map[string]*jsonschema.Schema {
	t.Helper()
	data, err := os.ReadFile("testdata/sketch-hq-sketch-file-format-6.5.0.tgz")
	require.NoError(t, err)
	require.Equal(t, "c0eec578a7ece291a88aeac010fad8258c3ca3663b5e39c3c2baef8509beff6f", fmt.Sprintf("%x", sha256.Sum256(data)))
	gzipReader, err := gzip.NewReader(bytes.NewReader(data))
	require.NoError(t, err)
	defer func() { require.NoError(t, gzipReader.Close()) }()
	tarReader := tar.NewReader(gzipReader)
	compiler := jsonschema.NewCompiler()
	resources := map[string]string{}
	for {
		header, err := tarReader.Next()
		if err == io.EOF {
			break
		}
		require.NoError(t, err)
		if !strings.HasSuffix(header.Name, ".schema.json") {
			continue
		}
		document, err := jsonschema.UnmarshalJSON(tarReader)
		require.NoError(t, err)
		id := document.(map[string]any)["$id"].(string)
		require.NoError(t, compiler.AddResource(id, document))
		resources[strings.TrimSuffix(path.Base(header.Name), ".schema.json")] = id
	}
	compiled := map[string]*jsonschema.Schema{}
	for _, name := range []string{"document", "page", "meta", "user"} {
		compiled[name], err = compiler.Compile(resources[name])
		require.NoError(t, err)
	}
	return compiled
}

func TestPortableArchiveIsByteStableAndSchemaValid(t *testing.T) {
	first, err := Build(probeDocument())
	require.NoError(t, err)
	second, err := Build(probeDocument())
	require.NoError(t, err)
	require.Equal(t, first, second)
	entries := archiveEntries(t, first)
	require.Len(t, entries, 4)
	schemas := compileSketchSchemas(t)
	for name, entry := range entries {
		kind := strings.TrimSuffix(name, ".json")
		if strings.HasPrefix(kind, "pages/") {
			kind = "page"
		}
		require.NoError(t, schemas[kind].Validate(entry), name)
	}
	pageRef := entries["document.json"]["pages"].([]any)[0].(map[string]any)["_ref"].(string)
	page := entries[pageRef+".json"]
	frame := page["layers"].([]any)[0].(map[string]any)
	require.Equal(t, "artboard", frame["_class"])
	require.Equal(t, "starboard:checkout.main", frame["userInfo"].(map[string]any)["com.c65llc.starboard"].(map[string]any)["reference"])
	require.Equal(t, float64(320), frame["frame"].(map[string]any)["width"])
	require.Equal(t, float64(240), frame["frame"].(map[string]any)["height"])
	background := frame["layers"].([]any)[0].(map[string]any)
	require.Equal(t, "rectangle", background["_class"], "the current CLI's migrated artboard background is transparent without an explicit layer")
	require.Equal(t, float64(320), background["frame"].(map[string]any)["width"])
	require.Equal(t, float64(240), background["frame"].(map[string]any)["height"])
	require.Equal(t, true, background["isLocked"])
	require.Equal(t, false, frame["includeBackgroundColorInExport"])
	group := frame["layers"].([]any)[1].(map[string]any)
	require.Equal(t, "group", group["_class"])
	metadata := group["userInfo"].(map[string]any)["com.c65llc.starboard"].(map[string]any)
	require.Equal(t, "starboard:checkout.main#cart", metadata["reference"])
	require.Equal(t, float64(8), metadata["authored"].(map[string]any)["gap"])
	text := group["layers"].([]any)[1].(map[string]any)
	attributes := text["attributedString"].(map[string]any)["attributes"].([]any)[0].(map[string]any)
	require.Equal(t, float64(7), attributes["length"], "Sketch uses UTF-16 ranges")
	changed := probeDocument()
	changed.ModeKey = "appearance:dark"
	changed.Pages[0].Frames[0].Layers[0].Bounds.Width = 280
	layers := changed.Pages[0].Frames[0].Layers[0].Children
	slices.Reverse(layers)
	third, err := Build(changed)
	require.NoError(t, err)
	changedEntries := archiveEntries(t, third)
	require.NotEqual(t, entries["document.json"]["do_objectID"], changedEntries["document.json"]["do_objectID"])
	changedFrame := changedEntries[pageRef+".json"]["layers"].([]any)[0].(map[string]any)
	require.Equal(t, frame["do_objectID"], changedFrame["do_objectID"])
	changedGroup := changedFrame["layers"].([]any)[1].(map[string]any)
	require.Equal(t, group["do_objectID"], changedGroup["do_objectID"])
	require.Equal(t, text["do_objectID"], changedGroup["layers"].([]any)[0].(map[string]any)["do_objectID"])
}

func TestPortableArchiveRefusesInvalidIdentitiesAndGeometry(t *testing.T) {
	for name, mutate := range map[string]func(*Document){
		"missing project":         func(d *Document) { d.ProjectID = "" },
		"missing pages":           func(d *Document) { d.Pages = nil },
		"invalid page name":       func(d *Document) { d.Pages[0].Name = " " },
		"invalid frame name":      func(d *Document) { d.Pages[0].Frames[0].Name = "" },
		"invalid frame reference": func(d *Document) { d.Pages[0].Frames[0].Reference = "foreign:checkout" },
		"invalid layer reference": func(d *Document) { d.Pages[0].Frames[0].Layers[0].Reference = "foreign:checkout" },
		"invalid layer geometry":  func(d *Document) { d.Pages[0].Frames[0].Layers[0].Bounds.Y = math.NaN() },
		"group paint":             func(d *Document) { d.Pages[0].Frames[0].Layers[0].Fill = &Color{} },
		"rectangle children":      func(d *Document) { d.Pages[0].Frames[0].Layers[0].Children[0].Children = []Layer{{Key: "invalid"}} },
		"rectangle fill":          func(d *Document) { d.Pages[0].Frames[0].Layers[0].Children[0].Fill.Alpha = -1 },
		"rectangle stroke":        func(d *Document) { d.Pages[0].Frames[0].Layers[0].Children[0].Stroke.Width = -1 },
		"text without content":    func(d *Document) { d.Pages[0].Frames[0].Layers[0].Children[1].Text = nil },
		"oversized collection":    func(d *Document) { d.Pages[0].Frames[0].Layers = make([]Layer, maxNodes+1) },
		"excessive depth": func(d *Document) {
			layer := Layer{Key: "leaf", Name: "Leaf", Kind: Rectangle}
			for i := 0; i <= maxDepth; i++ {
				layer = Layer{Key: "group", Name: "Group", Kind: Group, Children: []Layer{layer}}
			}
			d.Pages[0].Frames[0].Layers = []Layer{layer}
		},
		"missing mode":    func(d *Document) { d.ModeKey = "" },
		"duplicate page":  func(d *Document) { d.Pages = append(d.Pages, d.Pages[0]) },
		"duplicate frame": func(d *Document) { d.Pages[0].Frames = append(d.Pages[0].Frames, d.Pages[0].Frames[0]) },
		"duplicate sibling": func(d *Document) {
			g := &d.Pages[0].Frames[0].Layers[0]
			g.Children = append(g.Children, g.Children[0])
		},
		"negative width":   func(d *Document) { d.Pages[0].Frames[0].Bounds.Width = -1 },
		"invalid paint":    func(d *Document) { d.Pages[0].Frames[0].Background.Alpha = 2 },
		"unknown kind":     func(d *Document) { d.Pages[0].Frames[0].Layers[0].Kind = "unsupported" },
		"invalid metadata": func(d *Document) { d.Pages[0].Frames[0].Layers[0].Authored = json.RawMessage(`[]`) },
		"invalid text":     func(d *Document) { d.Pages[0].Frames[0].Layers[0].Children[1].Text.Size = 0 },
	} {
		t.Run(name, func(t *testing.T) {
			d := probeDocument()
			mutate(&d)
			data, err := Build(d)
			require.Error(t, err)
			require.Empty(t, data)
		})
	}
}

func TestPortableIdentityMatchesSuiteReferenceAndTransparentFramesRemainTransparent(t *testing.T) {
	b := builder{namespace: uuidV5(rootNamespace, "uijig-sketch-format-probe")}
	require.Equal(t, "86985EF4-7FB6-5785-9D04-4A4EDD7F9EE4", b.id("swatch", "accent"))
	require.NotEqual(t, b.id("swatch", "accent"), b.id("layer-style", "accent"))
	d := probeDocument()
	d.Pages[0].Frames[0].Background.Alpha = 0
	d.Pages[0].Frames[0].Layers[0].Children[0].Stroke.Dashed = false
	d.Pages[0].Frames[0].Layers[0].Children[1].Text.Centered = false
	data, err := Build(d)
	require.NoError(t, err)
	entries := archiveEntries(t, data)
	pageRef := entries["document.json"]["pages"].([]any)[0].(map[string]any)["_ref"].(string)
	frame := entries[pageRef+".json"]["layers"].([]any)[0].(map[string]any)
	require.Len(t, frame["layers"], 1, "no backing layer for transparent frames")
}

func TestArchiveRefusesUnencodableEntriesAndNodeLimit(t *testing.T) {
	_, err := archive(map[string]object{"bad.json": {"invalid": math.NaN()}})
	require.Error(t, err)
	b := builder{nodes: maxNodes}
	require.ErrorContains(t, b.count(), "100,000")
}
