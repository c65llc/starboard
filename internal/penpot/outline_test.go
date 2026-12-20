// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package penpot

import (
	"encoding/json"
	"fmt"
	"math"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const probeFile = "b7f7e9f1-26a0-81fd-8009-167f747632c0"
const probePage = "b7f7e9f1-26a0-81fd-8009-167f747632c1"
const flexBoard = "144f57a0-9a8a-803c-8009-168156d4ed3e"
const flexChild = "144f57a0-9a8a-803c-8009-1681570a19f3"
const gridBoard = "144f57a0-9a8a-803c-8009-168157169ee3"

func savedPenpotResponse(t *testing.T) []byte {
	t.Helper()
	data, err := os.ReadFile(filepath.Join("..", "..", "docs", "specs", "fixtures", "penpot-2.20.0", "get-file-after-plugin.json"))
	require.NoError(t, err)
	var envelope struct {
		Response struct {
			Body json.RawMessage `json:"body"`
		} `json:"response"`
	}
	require.NoError(t, json.Unmarshal(data, &envelope))
	return envelope.Response.Body
}

func TestDecodePenpotBoardUsesRecordedNativeLayoutAndRevision(t *testing.T) {
	data := savedPenpotResponse(t)
	source := Source{FileID: probeFile, PageID: probePage, BoardID: flexBoard}
	board, err := DecodeBoard(data, source)
	require.NoError(t, err)
	assert.Equal(t, probeFile, board.FileID)
	assert.Equal(t, probePage, board.PageID)
	assert.EqualValues(t, 2, board.Revision)
	assert.Equal(t, flexBoard, board.Root.ID)
	assert.Equal(t, "flex", board.Root.Layout)
	assert.Equal(t, "column", board.Root.FlexDirection)
	assert.Equal(t, "nowrap", board.Root.Wrap)
	assert.EqualValues(t, 8, board.Root.Gap.Row)
	assert.Equal(t, Insets{Top: 12, Right: 12, Bottom: 12, Left: 12}, board.Root.Padding)
	assert.InDelta(t, 320, board.Root.Bounds.Width, 0.01)
	assert.Equal(t, `{"version":1,"fixture":"flex"}`, board.Root.SceneMarker)
	require.Len(t, board.Root.Children, 1)
	child := board.Root.Children[0]
	assert.Equal(t, flexChild, child.ID)
	assert.Equal(t, "rect", child.Type)
	assert.InDelta(t, 12, child.Bounds.X, 0.01)
	assert.Equal(t, "accent", child.AppliedTokens["fill"])
	assert.NotEmpty(t, board.Root.ComponentID)
	source.BoardID = gridBoard
	grid, err := DecodeBoard(data, source)
	require.NoError(t, err)
	assert.Equal(t, "grid", grid.Root.Layout)
	assert.Equal(t, []Track{{Type: "flex", Value: 1}}, grid.Root.Columns)
	assert.Equal(t, []Track{{Type: "fixed", Value: 40}}, grid.Root.Rows)
	assert.EqualValues(t, 8, grid.Root.Gap.Column)
	require.Len(t, grid.Root.Cells, 1)
	assert.Empty(t, grid.Root.Children)
}

func modifiedBoardResponse(t *testing.T, edit func(map[string]any, map[string]any, map[string]any)) []byte {
	t.Helper()
	var response map[string]any
	require.NoError(t, json.Unmarshal(savedPenpotResponse(t), &response))
	page := response["data"].(map[string]any)["pagesIndex"].(map[string]any)[probePage].(map[string]any)
	objects := page["objects"].(map[string]any)
	edit(response, objects, objects[flexBoard].(map[string]any))
	data, err := json.Marshal(response)
	require.NoError(t, err)
	return data
}

func TestDecodePenpotBoardRejectsBrokenOwnershipAndTree(t *testing.T) {
	source := Source{FileID: probeFile, PageID: probePage, BoardID: flexBoard}
	for _, example := range []struct {
		name, reason string
		edit         func(map[string]any, map[string]any, map[string]any)
	}{
		{"wrong file", "file identity", func(r, _, _ map[string]any) { r["id"] = probePage }},
		{"no revision", "revision", func(r, _, _ map[string]any) { delete(r, "revn") }},
		{"missing child", "missing child", func(_, objects, _ map[string]any) { delete(objects, flexChild) }},
		{"parent differs", "parent", func(_, objects, _ map[string]any) { objects[flexChild].(map[string]any)["parentId"] = gridBoard }},
		{"duplicate child", "repeated shape", func(_, _, root map[string]any) { root["shapes"] = []string{flexChild, flexChild} }},
		{"cycle", "repeated shape", func(_, objects, _ map[string]any) {
			objects[flexChild].(map[string]any)["shapes"] = []string{flexBoard}
		}},
		{"wrong kind", "board must be", func(_, _, root map[string]any) { root["type"] = "rect" }},
		{"negative width", "geometry", func(_, _, root map[string]any) { root["width"] = -1 }},
		{"unknown layout", "unsupported layout", func(_, _, root map[string]any) { root["layout"] = "new-layout" }},
	} {
		t.Run(example.name, func(t *testing.T) {
			_, err := DecodeBoard(modifiedBoardResponse(t, example.edit), source)
			require.ErrorContains(t, err, example.reason)
		})
	}
	_, err := DecodeBoard(savedPenpotResponse(t), Source{FileID: probeFile, PageID: probePage, BoardID: probePage})
	require.ErrorContains(t, err, "board")
	_, err = DecodeBoard([]byte(`{"id":"`+probeFile+`","id":"`+probeFile+`"}`), source)
	require.ErrorContains(t, err, "invalid JSON")
}

func TestDecodePenpotBoardValidatesSelectionAndResponseBoundaries(t *testing.T) {
	source := Source{FileID: probeFile, PageID: probePage, BoardID: flexBoard}
	for _, invalid := range []Source{{}, {FileID: probeFile, PageID: probePage, BoardID: rootShapeID}, {FileID: probeFile, PageID: probeFile, BoardID: flexBoard}} {
		_, err := DecodeBoard(savedPenpotResponse(t), invalid)
		require.Error(t, err)
	}
	_, err := DecodeBoard(make([]byte, maxBoardResponseBytes+1), source)
	require.ErrorContains(t, err, "exceeds 32 MiB")
	_, err = DecodeBoard([]byte(`[]`), source)
	require.ErrorContains(t, err, "invalid JSON")
	var invalid *InvalidBoardError
	require.ErrorAs(t, err, &invalid)
	assert.NotNil(t, invalid.Unwrap())
	for _, example := range []struct {
		name, reason string
		edit         func(map[string]any, map[string]any, map[string]any)
	}{
		{"repeated page", "page does not match", func(r, _, _ map[string]any) { r["data"].(map[string]any)["pages"] = []string{probePage, probePage} }},
		{"missing coordinate", "geometry", func(_, _, root map[string]any) { delete(root, "x") }},
		{"bad direction", "flex layout", func(_, _, root map[string]any) { root["layoutFlexDir"] = "diagonal" }},
		{"bad marker", "invalid Starboard plugin", func(_, _, root map[string]any) {
			root["pluginData"] = map[string]any{"namespace": map[string]any{"starboard-scene": `{"oops":`}}
		}},
		{"multi marker", "ambiguous", func(_, _, root map[string]any) {
			root["pluginData"] = map[string]any{"one": map[string]any{"starboard-scene": "{}"}, "two": map[string]any{"starboard-scene": "{}"}}
		}},
		{"identity mismatch", "shape identity", func(_, objects, _ map[string]any) { objects[flexChild].(map[string]any)["id"] = gridBoard }},
	} {
		t.Run(example.name, func(t *testing.T) {
			_, err := DecodeBoard(modifiedBoardResponse(t, example.edit), source)
			require.ErrorContains(t, err, example.reason)
		})
	}
}

func TestDecodePenpotGridRefusesInvalidCellsAndTracks(t *testing.T) {
	source := Source{FileID: probeFile, PageID: probePage, BoardID: gridBoard}
	for _, example := range []struct {
		reason string
		edit   func(map[string]any)
	}{
		{"track or cell", func(grid map[string]any) { grid["layoutGridColumns"] = []any{} }},
		{"invalid", func(grid map[string]any) {
			for _, cell := range grid["layoutGridCells"].(map[string]any) {
				cell.(map[string]any)["columnSpan"] = 2
			}
		}},
		{"missing or repeated child", func(grid map[string]any) {
			for _, cell := range grid["layoutGridCells"].(map[string]any) {
				cell.(map[string]any)["shapes"] = []string{flexChild}
			}
		}},
	} {
		_, err := DecodeBoard(modifiedBoardResponse(t, func(_, objects, _ map[string]any) { example.edit(objects[gridBoard].(map[string]any)) }), source)
		require.ErrorContains(t, err, example.reason)
	}
}

func TestDecodePenpotNativeBoundsAndMetadataRemainBounded(t *testing.T) {
	negative := -1.0
	zero := 0.0
	infinite := math.Inf(1)
	for _, raw := range []rpcShape{{X: &zero, Y: &zero, Width: &negative, Height: &zero}, {X: &infinite, Y: &zero, Width: &zero, Height: &zero}, {}} {
		_, ok := shapeBounds(raw)
		assert.False(t, ok)
	}
	_, err := readShape(nil, flexBoard, probePage, maxBoardDepth+1, map[string]bool{})
	require.ErrorContains(t, err, "depth limit")
	seen := map[string]bool{}
	for n := range maxBoardNodes {
		seen[fmt.Sprint(n)] = true
	}
	_, err = readShape(nil, flexBoard, probePage, 1, seen)
	require.ErrorContains(t, err, "shape or depth limit")
	_, err = sceneMarker(map[string]map[string]string{"ns": {"starboard-scene": strings.Repeat("x", maxMarkerBytes+1)}})
	require.ErrorContains(t, err, "oversized")
	marker, err := sceneMarker(map[string]map[string]string{"other": {"unrelated": "ignore"}})
	require.NoError(t, err)
	require.Empty(t, marker)
}

func TestDecodePenpotGridPreservesCellOrderAndShapeMembership(t *testing.T) {
	source := Source{FileID: probeFile, PageID: probePage, BoardID: gridBoard}
	data := modifiedBoardResponse(t, func(_, objects, oldParent map[string]any) {
		oldParent["shapes"] = []string{}
		child := objects[flexChild].(map[string]any)
		child["parentId"] = gridBoard
		child["frameId"] = gridBoard
		grid := objects[gridBoard].(map[string]any)
		grid["shapes"] = []string{flexChild}
		for _, entry := range grid["layoutGridCells"].(map[string]any) {
			entry.(map[string]any)["shapes"] = []string{flexChild}
		}
	})
	board, err := DecodeBoard(data, source)
	require.NoError(t, err)
	require.Len(t, board.Root.Children, 1)
	assert.Equal(t, flexChild, board.Root.Children[0].ID)
	for _, cell := range board.Root.Cells {
		assert.Equal(t, []string{flexChild}, cell.Shapes)
		assert.EqualValues(t, 1, cell.Column)
		assert.EqualValues(t, 1, cell.Row)
	}
}

func TestDecodePenpotBoardDefersTypedValidationOfUnselectedPagesAndShapes(t *testing.T) {
	source := Source{FileID: probeFile, PageID: probePage, BoardID: flexBoard}
	want, err := DecodeBoard(savedPenpotResponse(t), source)
	require.NoError(t, err)
	data := modifiedBoardResponse(t, func(response, objects, _ map[string]any) {
		objects[gridBoard].(map[string]any)["width"] = "malformed unrelated field"
		pages := response["data"].(map[string]any)["pagesIndex"].(map[string]any)
		pages["12345678-1234-1234-1234-123456789abc"] = map[string]any{"id": 7, "objects": []any{"invalid unrelated page"}}
	})
	got, err := DecodeBoard(data, source)
	require.NoError(t, err)
	assert.Equal(t, want, got)
	source.BoardID = gridBoard
	_, err = DecodeBoard(data, source)
	require.ErrorContains(t, err, "field types")

	source.BoardID = flexBoard
	badChild := modifiedBoardResponse(t, func(_, objects, _ map[string]any) {
		objects[flexChild].(map[string]any)["Width"] = 12
	})
	_, err = DecodeBoard(badChild, source)
	require.ErrorContains(t, err, "field types")
}

func TestDecodePenpotBoardRejectsMalformedSelectedPageBeforeTraversal(t *testing.T) {
	source := Source{FileID: probeFile, PageID: probePage, BoardID: flexBoard}
	for _, item := range []struct {
		id     any
		reason string
	}{{7, "field types"}, {gridBoard, "page does not match"}} {
		data := modifiedBoardResponse(t, func(response, _, _ map[string]any) {
			page := response["data"].(map[string]any)["pagesIndex"].(map[string]any)[probePage].(map[string]any)
			page["id"] = item.id
		})
		_, err := DecodeBoard(data, source)
		require.ErrorContains(t, err, item.reason)
	}
}
