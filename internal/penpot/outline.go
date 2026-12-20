// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package penpot

import (
	"encoding/json"
	"math"
	"slices"
	"strings"
)

const (
	maxBoardResponseBytes = 32 << 20
	maxBoardNodes         = 10_000
	maxBoardDepth         = 64
	maxMarkerBytes        = 1 << 20
	rootShapeID           = "00000000-0000-0000-0000-000000000000"
)

// Bounds are absolute Penpot file coordinates in pixels. Retain full floating
// point values so the outline projector can calculate relative positions.
type Bounds struct{ X, Y, Width, Height float64 }

// Insets preserve the four individual layout paddings.
type Insets struct {
	Top    float64 `json:"p1"`
	Right  float64 `json:"p2"`
	Bottom float64 `json:"p3"`
	Left   float64 `json:"p4"`
}

// Gap retains the separate row and column gaps of a native layout.
type Gap struct {
	Row    float64 `json:"rowGap"`
	Column float64 `json:"columnGap"`
}

// Track describes a grid row or column in the native file's authored units.
type Track struct {
	Type  string  `json:"type"`
	Value float64 `json:"value"`
}

// GridCell retains placement, spans, alignment and the native shape inventory.
type GridCell struct {
	ID          string   `json:"id"`
	Row         int      `json:"row"`
	Column      int      `json:"column"`
	RowSpan     int      `json:"rowSpan"`
	ColumnSpan  int      `json:"columnSpan"`
	Position    string   `json:"position"`
	AlignSelf   string   `json:"alignSelf"`
	JustifySelf string   `json:"justifySelf"`
	Shapes      []string `json:"shapes"`
}

// Shape is a validated selected native shape with ordered descendants. The
// layout, text and marker belong to the provider; authored Starboard properties
// are recovered only after the later outline projector validates their contract.
type Shape struct {
	ID, Name, Type                                         string
	Bounds                                                 Bounds
	Layout, FlexDirection, Wrap                            string
	AlignItems, AlignContent, JustifyContent, JustifyItems string
	GridDirection                                          string
	HorizontalSizing, VerticalSizing                       string
	Gap                                                    Gap
	Padding                                                Insets
	Rows, Columns                                          []Track
	Cells                                                  map[string]GridCell
	Hidden, Absolute                                       bool
	ComponentID, ComponentFile, ShapeRef, SceneMarker      string
	AppliedTokens                                          map[string]string
	Content                                                json.RawMessage
	Children                                               []Shape
}

// Board is the explicit file/page/board selection with its observed file edit
// revision, ready for provider-neutral outline projection.
type Board struct {
	FileID, PageID string
	Revision       int64
	Root           Shape
}

// InvalidBoardError locates an invalid saved provider response without
// repeating arbitrary provider values or credentials in the message.
type InvalidBoardError struct {
	Reason string
	cause  error
}

// Error describes the refused input and the next step.
func (e *InvalidBoardError) Error() string {
	return e.Reason + ". Refresh the Penpot file or select a valid board and retry"
}

// Unwrap retains the local decoding cause for diagnostic callers.
func (e *InvalidBoardError) Unwrap() error { return e.cause }

func invalidBoard(reason string, cause error) *InvalidBoardError {
	return &InvalidBoardError{Reason: reason, cause: cause}
}

type rpcFile struct {
	ID       string `json:"id"`
	Revision *int64 `json:"revn"`
	Data     struct {
		ID        string                     `json:"id"`
		Pages     []string                   `json:"pages"`
		PageIndex map[string]json.RawMessage `json:"pagesIndex"`
	} `json:"data"`
}

type rpcPage struct {
	ID      string                     `json:"id"`
	Objects map[string]json.RawMessage `json:"objects"`
}

type rpcShape struct {
	ID               string                       `json:"id"`
	ParentID         string                       `json:"parentId"`
	Name             string                       `json:"name"`
	Type             string                       `json:"type"`
	X                *float64                     `json:"x"`
	Y                *float64                     `json:"y"`
	Width            *float64                     `json:"width"`
	Height           *float64                     `json:"height"`
	Layout           string                       `json:"layout"`
	FlexDirection    string                       `json:"layoutFlexDir"`
	Wrap             string                       `json:"layoutWrapType"`
	AlignItems       string                       `json:"layoutAlignItems"`
	AlignContent     string                       `json:"layoutAlignContent"`
	JustifyContent   string                       `json:"layoutJustifyContent"`
	JustifyItems     string                       `json:"layoutJustifyItems"`
	GridDirection    string                       `json:"layoutGridDir"`
	HorizontalSizing string                       `json:"layoutItemHSizing"`
	VerticalSizing   string                       `json:"layoutItemVSizing"`
	Gap              Gap                          `json:"layoutGap"`
	Padding          Insets                       `json:"layoutPadding"`
	Rows             []Track                      `json:"layoutGridRows"`
	Columns          []Track                      `json:"layoutGridColumns"`
	Cells            map[string]GridCell          `json:"layoutGridCells"`
	Hidden           bool                         `json:"hidden"`
	Absolute         bool                         `json:"layoutItemAbsolute"`
	ComponentID      string                       `json:"componentId"`
	ComponentFile    string                       `json:"componentFile"`
	ShapeRef         string                       `json:"shapeRef"`
	PluginData       map[string]map[string]string `json:"pluginData"`
	AppliedTokens    map[string]string            `json:"appliedTokens"`
	Content          json.RawMessage              `json:"content"`
	Children         []string                     `json:"shapes"`
}

// DecodeBoard reads the ordinary JSON body of Penpot's get-file command and
// validates only the explicitly selected board and its descendants. Transit
// representations and malformed, oversized or ambiguous trees are refused.
// It has no network or write capabilities. Source contains the exact file, page
// and board UUIDs (from ParseSource for a live link or an offline selection).
func DecodeBoard(data []byte, source Source) (Board, error) {
	if len(data) > maxBoardResponseBytes {
		return Board{}, invalidBoard("Penpot response exceeds 32 MiB", nil)
	}
	if !uuid.MatchString(source.FileID) || !uuid.MatchString(source.PageID) || !uuid.MatchString(source.BoardID) || source.BoardID == rootShapeID {
		return Board{}, invalidBoard("Penpot selection needs explicit file, page and board IDs", nil)
	}
	source.FileID, source.PageID, source.BoardID = strings.ToLower(source.FileID), strings.ToLower(source.PageID), strings.ToLower(source.BoardID)
	var file rpcFile
	// Preflight duplicate members and typed keys before decoding ordinary JSON.
	if err := decodePenpotJSON(data, &file); err != nil {
		return Board{}, invalidBoard("Penpot response contains invalid JSON or field types", err)
	}
	if file.ID != source.FileID || file.Data.ID != source.FileID {
		return Board{}, invalidBoard("Penpot file identity does not match the selected file", nil)
	}
	if file.Revision == nil || *file.Revision < 0 {
		return Board{}, invalidBoard("Penpot file revision is missing or invalid", nil)
	}
	pageData, ok := file.Data.PageIndex[source.PageID]
	pageCount := 0
	for _, id := range file.Data.Pages {
		if id == source.PageID {
			pageCount++
		}
	}
	if !ok || pageCount != 1 {
		return Board{}, invalidBoard("Penpot page does not match the selected page", nil)
	}
	var page rpcPage
	if err := decodePenpotJSON(pageData, &page); err != nil {
		return Board{}, invalidBoard("Penpot selected page contains invalid JSON or field types", err)
	}
	if page.ID != source.PageID {
		return Board{}, invalidBoard("Penpot page does not match the selected page", nil)
	}
	if _, exists := page.Objects[source.BoardID]; !exists {
		return Board{}, invalidBoard("Penpot board must be an existing frame on the selected page", nil)
	}
	seen := map[string]bool{}
	result, err := readShape(page.Objects, source.BoardID, "", 1, seen)
	if err != nil {
		return Board{}, err
	}
	return Board{FileID: file.ID, PageID: page.ID, Revision: *file.Revision, Root: result}, nil
}

func readShape(objects map[string]json.RawMessage, id, parent string, depth int, seen map[string]bool) (Shape, error) {
	if depth > maxBoardDepth || len(seen) >= maxBoardNodes {
		return Shape{}, invalidBoard("Penpot selected board exceeds the shape or depth limit", nil)
	}
	if seen[id] {
		return Shape{}, invalidBoard("Penpot selected tree contains a repeated shape or cycle", nil)
	}
	data, exists := objects[id]
	if !exists {
		return Shape{}, invalidBoard("Penpot selected tree contains a missing child", nil)
	}
	// The entire response has already passed UTF-8, JSON depth and duplicate
	// member checks. Only shapes reachable from the selected board acquire
	// typed field validation; an unrelated provider object cannot prevent
	// importing a well-formed board.
	var raw rpcShape
	if err := decodePenpotJSON(data, &raw); err != nil {
		return Shape{}, invalidBoard("Penpot selected shape contains invalid JSON or field types", err)
	}
	if depth == 1 {
		if raw.Type != "frame" {
			return Shape{}, invalidBoard("Penpot board must be an existing frame on the selected page", nil)
		}
		if raw.Width == nil || raw.Height == nil || *raw.Width <= 0 || *raw.Height <= 0 {
			return Shape{}, invalidBoard("Penpot board geometry must have positive dimensions", nil)
		}
		parent = raw.ParentID
	}
	seen[id] = true
	if !uuid.MatchString(id) || id != strings.ToLower(id) || raw.ID != id || !uuid.MatchString(raw.ParentID) || raw.ParentID != strings.ToLower(raw.ParentID) || raw.ParentID != parent || raw.Type == "" || len(raw.Name) > 4096 {
		return Shape{}, invalidBoard("Penpot shape identity, parent or name is invalid", nil)
	}
	bounds, ok := shapeBounds(raw)
	if !ok {
		return Shape{}, invalidBoard("Penpot shape geometry is missing or invalid", nil)
	}
	if err := checkNativeLayout(raw); err != nil {
		return Shape{}, err
	}
	marker, err := sceneMarker(raw.PluginData)
	if err != nil {
		return Shape{}, err
	}
	result := Shape{
		ID: raw.ID, Name: raw.Name, Type: raw.Type, Bounds: bounds,
		Layout: raw.Layout, FlexDirection: raw.FlexDirection, Wrap: raw.Wrap,
		AlignItems: raw.AlignItems, AlignContent: raw.AlignContent, JustifyContent: raw.JustifyContent, JustifyItems: raw.JustifyItems,
		GridDirection: raw.GridDirection, HorizontalSizing: raw.HorizontalSizing, VerticalSizing: raw.VerticalSizing,
		Gap: raw.Gap, Padding: raw.Padding, Rows: raw.Rows, Columns: raw.Columns, Cells: raw.Cells,
		Hidden: raw.Hidden, Absolute: raw.Absolute, ComponentID: raw.ComponentID, ComponentFile: raw.ComponentFile, ShapeRef: raw.ShapeRef,
		SceneMarker: marker, AppliedTokens: raw.AppliedTokens, Content: raw.Content,
	}
	for _, child := range raw.Children {
		next, err := readShape(objects, child, id, depth+1, seen)
		if err != nil {
			return Shape{}, err
		}
		result.Children = append(result.Children, next)
	}
	return result, nil
}

func shapeBounds(raw rpcShape) (Bounds, bool) {
	if raw.X == nil || raw.Y == nil || raw.Width == nil || raw.Height == nil || *raw.Width < 0 || *raw.Height < 0 {
		return Bounds{}, false
	}
	bounds := Bounds{X: *raw.X, Y: *raw.Y, Width: *raw.Width, Height: *raw.Height}
	for _, value := range []float64{bounds.X, bounds.Y, bounds.Width, bounds.Height} {
		if math.IsInf(value, 0) || math.IsNaN(value) {
			return Bounds{}, false
		}
	}
	return bounds, true
}

func checkNativeLayout(raw rpcShape) error {
	switch raw.Layout {
	case "":
		return nil
	case "flex":
		if !slices.Contains([]string{"row", "row-reverse", "column", "column-reverse"}, raw.FlexDirection) || !slices.Contains([]string{"wrap", "nowrap"}, raw.Wrap) {
			return invalidBoard("Penpot flex layout has an invalid direction or wrap", nil)
		}
	case "grid":
		if len(raw.Columns) == 0 || len(raw.Columns) > maxBoardNodes || len(raw.Rows) > maxBoardNodes || len(raw.Cells) > maxBoardNodes {
			return invalidBoard("Penpot grid layout has an invalid track or cell inventory", nil)
		}
		children := map[string]bool{}
		for _, child := range raw.Children {
			children[child] = true
		}
		placed := map[string]bool{}
		for id, cell := range raw.Cells {
			if !uuid.MatchString(id) || cell.ID != id || cell.Row <= 0 || cell.Column <= 0 || cell.RowSpan <= 0 || cell.ColumnSpan <= 0 || cell.Row > len(raw.Rows) || cell.RowSpan > len(raw.Rows)-cell.Row+1 || cell.Column > len(raw.Columns) || cell.ColumnSpan > len(raw.Columns)-cell.Column+1 {
				return invalidBoard("Penpot grid cell placement is invalid", nil)
			}
			for _, child := range cell.Shapes {
				if !children[child] || placed[child] {
					return invalidBoard("Penpot grid cell references a missing or repeated child", nil)
				}
				placed[child] = true
			}
		}
	default:
		return invalidBoard("Penpot shape has an unsupported layout", nil)
	}
	return nil
}

func sceneMarker(data map[string]map[string]string) (string, error) {
	marker := ""
	for _, namespace := range data {
		value, ok := namespace["starboard-scene"]
		if !ok {
			continue
		}
		if marker != "" || value == "" || len(value) > maxMarkerBytes {
			return "", invalidBoard("Penpot shape has ambiguous or oversized Starboard plugin metadata", nil)
		}
		var object map[string]json.RawMessage
		if err := decodePenpotJSON([]byte(value), &object); err != nil || object == nil {
			return "", invalidBoard("Penpot shape contains invalid Starboard plugin metadata", err)
		}
		marker = value
	}
	return marker, nil
}
