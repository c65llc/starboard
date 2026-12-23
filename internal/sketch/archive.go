// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Package sketch writes the portable Sketch document subset from resolved
// geometry. It has no editor, process, filesystem, or network dependency.
package sketch

import (
	"archive/zip"
	"bytes"
	"crypto/sha1" // #nosec G505 -- UUIDv5 namespacing, not authentication.
	"encoding/json"
	"fmt"
	"maps"
	"math"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

// Rect uses coordinates relative to the containing page or layer.
type Rect struct{ X, Y, Width, Height float64 }

// Color is sRGB with each component in the inclusive range zero to one.
type Color struct{ Red, Green, Blue, Alpha float64 }

// Document is the complete portable export for an explicit project and mode.
type Document struct {
	ProjectID string
	ModeKey   string
	Pages     []Page
}

// Page has a stable source key and an ordered list of screen frames.
type Page struct {
	Key, Name string
	Frames    []Frame
}

// Frame is one screen or form-factor artboard with resolved geometry.
type Frame struct {
	Key, Name, Reference string
	Bounds               Rect
	Background           Color
	Layers               []Layer
}

// LayerKind distinguishes portable fixed-geometry Sketch layers.
type LayerKind string

// The supported portable layer kinds.
const (
	Group     LayerKind = "group"
	Rectangle LayerKind = "rectangle"
	Text      LayerKind = "text"
)

// Stroke describes a solid or dashed outline in document units.
type Stroke struct {
	Color  Color
	Width  float64
	Dashed bool
}

// TextContent is the editable text and its resolved font and paint.
type TextContent struct {
	Value, Font string
	Size        float64
	Color       Color
	Centered    bool
}

// Layer keeps its stable local key, optional source reference and original
// authored region metadata. Child order is the intended drawing order.
type Layer struct {
	Key, Name, Reference string
	Kind                 LayerKind
	Bounds               Rect
	Hidden               bool
	Authored             json.RawMessage
	Fill                 *Color
	Stroke               *Stroke
	Radius               float64
	Text                 *TextContent
	Children             []Layer
}

// InvalidDocumentError names the failed portable document constraint.
type InvalidDocumentError struct{ Reason string }

func (e *InvalidDocumentError) Error() string {
	return e.Reason + "; correct the Sketch export inputs and retry"
}

func invalid(reason string) error { return &InvalidDocumentError{Reason: reason} }

type object map[string]any
type uuid [16]byte

var rootNamespace = uuidV5(uuid{0x6b, 0xa7, 0xb8, 0x11, 0x9d, 0xad, 0x11, 0xd1, 0x80, 0xb4, 0x00, 0xc0, 0x4f, 0xd4, 0x30, 0xc8}, "https://uijig.com/sketch")

func uuidV5(namespace uuid, name string) uuid {
	data := append(slices.Clone(namespace[:]), []byte(name)...)
	digest := sha1.Sum(data) // #nosec G401 -- UUIDv5 stable names, not cryptographic security.
	var id uuid
	copy(id[:], digest[:])
	id[6] = (id[6] & 0x0f) | 0x50
	id[8] = (id[8] & 0x3f) | 0x80
	return id
}

func (id uuid) String() string {
	return strings.ToUpper(fmt.Sprintf("%x-%x-%x-%x-%x", id[:4], id[4:6], id[6:8], id[8:10], id[10:]))
}

func tuple(first, second string) string {
	var data bytes.Buffer
	encoder := json.NewEncoder(&data)
	encoder.SetEscapeHTML(false)
	_ = encoder.Encode([2]string{first, second}) // Two strings always encode.
	return strings.TrimSuffix(data.String(), "\n")
}

type builder struct {
	namespace uuid
	frameKeys map[string]bool
	nodes     int
}

func (b *builder) id(kind, stableKey string) string {
	return uuidV5(b.namespace, tuple(kind, stableKey)).String()
}

const maxNodes = 100_000
const maxDepth = 64

func validKey(value string) bool {
	return value != "" && strings.TrimSpace(value) == value && len(value) <= 1024 && utf8.ValidString(value) && !strings.ContainsFunc(value, unicode.IsControl)
}

func reserve(keys map[string]bool, key string) error {
	if !validKey(key) || keys[key] {
		return invalid("Sketch document contains an empty, invalid or repeated stable identity")
	}
	keys[key] = true
	return nil
}

func (r Rect) valid() bool {
	return finite(r.X) && finite(r.Y) && finite(r.Width) && finite(r.Height) && r.Width >= 0 && r.Height >= 0
}

func finite(n float64) bool { return !math.IsNaN(n) && !math.IsInf(n, 0) }

func (c Color) valid() bool {
	for _, value := range []float64{c.Red, c.Green, c.Blue, c.Alpha} {
		if !finite(value) || value < 0 || value > 1 {
			return false
		}
	}
	return true
}

func class(name string, properties object) object {
	properties["_class"] = name
	return properties
}

func (r Rect) record() object {
	return class("rect", object{"x": r.X, "y": r.Y, "width": r.Width, "height": r.Height, "constrainProportions": false})
}

func (c Color) record() object {
	return class("color", object{"red": c.Red, "green": c.Green, "blue": c.Blue, "alpha": c.Alpha})
}

func layerRecord(kind, id, name string, bounds Rect, hidden bool, properties object) object {
	out := class(kind, object{
		"do_objectID": id, "name": name, "nameIsFixed": true, "frame": bounds.record(),
		"booleanOperation": -1, "layerListExpandedType": 0, "resizingConstraint": 63, "resizingType": 0, "rotation": 0,
		"isFixedToViewport": false, "isFlippedHorizontal": false, "isFlippedVertical": false, "isLocked": false,
		"isTemplate": false, "isVisible": !hidden, "shouldBreakMaskChain": false,
		"exportOptions": class("exportOptions", object{"exportFormats": []any{}, "includedLayerIds": []any{}, "layerOptions": 0, "shouldTrim": false}),
	})
	maps.Copy(out, properties)
	return out
}

func addMetadata(record object, reference string, authored json.RawMessage) error {
	if reference == "" && len(authored) == 0 {
		return nil
	}
	if !strings.HasPrefix(reference, "starboard:") || !validKey(reference) {
		return invalid("Sketch source metadata requires a valid Starboard reference")
	}
	value := object{"reference": reference}
	if len(authored) > 0 {
		var source map[string]json.RawMessage
		if err := json.Unmarshal(authored, &source); err != nil || source == nil {
			return invalid("Sketch authored region metadata must be a JSON object")
		}
		value["authored"] = authored
	}
	record["userInfo"] = object{"com.c65llc.starboard": value}
	return nil
}

func rulers() object { return class("rulerData", object{"base": 0, "guides": []any{}}) }

// Build returns a deterministic schema-146 archive. All identities, bounds,
// content and paint are checked before an archive is written. It preserves
// fixed geometry and does not claim a verified modern Stack layout.
func Build(input Document) ([]byte, error) {
	if !validKey(input.ProjectID) || !validKey(input.ModeKey) || len(input.Pages) == 0 {
		return nil, invalid("Sketch output requires a stable project ID, mode key and at least one page")
	}
	b := builder{namespace: uuidV5(rootNamespace, input.ProjectID), frameKeys: map[string]bool{}}
	entries := map[string]object{}
	pageKeys := map[string]bool{}
	pageRefs := []object{}
	pageMetadata := object{}
	for _, page := range input.Pages {
		if err := reserve(pageKeys, page.Key); err != nil {
			return nil, err
		}
		if err := b.count(); err != nil {
			return nil, err
		}
		pageID := b.id("page", page.Key)
		frames := []object{}
		artboards := object{}
		for _, frame := range page.Frames {
			record, err := b.frame(frame)
			if err != nil {
				return nil, err
			}
			frames = append(frames, record)
			artboards[record["do_objectID"].(string)] = object{"name": frame.Name}
		}
		if strings.TrimSpace(page.Name) == "" || !utf8.ValidString(page.Name) {
			return nil, invalid("Sketch page needs a readable name")
		}
		pagePath := "pages/" + pageID
		entries[pagePath+".json"] = layerRecord("page", pageID, page.Name, Rect{}, false, object{
			"hasClickThrough": true, "horizontalRulerData": rulers(), "verticalRulerData": rulers(), "layers": frames,
		})
		pageRefs = append(pageRefs, class("MSJSONFileReference", object{"_ref_class": "MSImmutablePage", "_ref": pagePath}))
		pageMetadata[pageID] = object{"name": page.Name, "artboards": artboards}
	}
	empty := []any{}
	entries["document.json"] = class("document", object{
		"do_objectID": b.id("document", input.ModeKey), "colorSpace": 1, "currentPageIndex": 0,
		"assets":             class("assetCollection", object{"do_objectID": b.id("container", "assets"), "colorAssets": empty, "gradientAssets": empty, "images": empty, "colors": empty, "gradients": empty, "exportPresets": empty}),
		"foreignLayerStyles": empty, "foreignSymbols": empty, "foreignTextStyles": empty, "foreignSwatches": empty, "perDocumentLibraries": empty,
		"layerStyles": class("sharedStyleContainer", object{"objects": empty}), "layerTextStyles": class("sharedTextStyleContainer", object{"objects": empty}),
		"sharedSwatches": class("swatchContainer", object{"objects": empty}), "pages": pageRefs,
	})
	created := object{"commit": "Starboard", "appVersion": "96", "build": 0, "app": "com.bohemiancoding.sketch3", "compatibilityVersion": 99, "version": 146, "variant": "NONAPPSTORE"}
	meta := maps.Clone(created)
	meta["created"], meta["pagesAndArtboards"], meta["autosaved"], meta["saveHistory"] = created, pageMetadata, 0, empty
	entries["meta.json"] = meta
	entries["user.json"] = object{"document": object{"pageListHeight": 100, "pageListCollapsed": 0}}
	return archive(entries)
}

func (b *builder) count() error {
	b.nodes++
	if b.nodes > maxNodes {
		return invalid("Sketch document exceeds 100,000 nodes")
	}
	return nil
}

func (b *builder) frame(frame Frame) (object, error) {
	if err := reserve(b.frameKeys, frame.Key); err != nil {
		return nil, err
	}
	if err := b.count(); err != nil {
		return nil, err
	}
	if strings.TrimSpace(frame.Name) == "" || !utf8.ValidString(frame.Name) || !frame.Bounds.valid() || frame.Bounds.Width == 0 || frame.Bounds.Height == 0 || !frame.Background.valid() {
		return nil, invalid("Sketch frame needs a readable name, positive finite dimensions and a valid background")
	}
	id := b.id("frame", frame.Key)
	layers, err := b.layers(id, frame.Layers, 1)
	if err != nil {
		return nil, err
	}
	// Current Sketch's CLI migrates a legacy artboard to a frame whose
	// background flag does not reach PNG exports. An ordinary locked backing
	// rectangle preserves the resolved surface in both document versions.
	if frame.Background.Alpha > 0 {
		if err := b.count(); err != nil {
			return nil, err
		}
		background, err := b.layer(b.id("background", id), Layer{
			Name: "Background", Kind: Rectangle,
			Bounds: Rect{Width: frame.Bounds.Width, Height: frame.Bounds.Height}, Fill: &frame.Background,
		}, 1)
		if err != nil {
			return nil, err
		}
		background["isLocked"] = true
		layers = append([]object{background}, layers...)
	}
	record := layerRecord("artboard", id, frame.Name, frame.Bounds, false, object{
		"backgroundColor": frame.Background.record(), "hasBackgroundColor": false, "includeBackgroundColorInExport": false,
		"hasClickThrough": true, "horizontalRulerData": rulers(), "verticalRulerData": rulers(), "isFlowHome": false, "resizesContent": false, "layers": layers,
	})
	if err := addMetadata(record, frame.Reference, nil); err != nil {
		return nil, err
	}
	return record, nil
}

func (b *builder) layers(parentID string, children []Layer, depth int) ([]object, error) {
	if depth > maxDepth && len(children) > 0 {
		return nil, invalid("Sketch regions exceed 64 nested levels")
	}
	if len(children) > maxNodes-b.nodes {
		return nil, invalid("Sketch document exceeds 100,000 nodes")
	}
	keys := map[string]bool{}
	out := make([]object, 0, len(children))
	for _, child := range children {
		if err := reserve(keys, child.Key); err != nil {
			return nil, err
		}
		if err := b.count(); err != nil {
			return nil, err
		}
		id := b.id("layer", tuple(parentID, child.Key))
		record, err := b.layer(id, child, depth)
		if err != nil {
			return nil, err
		}
		out = append(out, record)
	}
	return out, nil
}

func archive(entries map[string]object) ([]byte, error) {
	var data bytes.Buffer
	writer := zip.NewWriter(&data)
	for _, name := range slices.Sorted(maps.Keys(entries)) {
		var encoded bytes.Buffer
		encoder := json.NewEncoder(&encoded)
		encoder.SetEscapeHTML(false)
		if err := encoder.Encode(entries[name]); err != nil {
			return nil, err
		}
		header := &zip.FileHeader{Name: name, Method: zip.Deflate, Modified: time.Date(1980, 1, 1, 0, 0, 0, 0, time.UTC)}
		header.SetMode(0644)
		file, err := writer.CreateHeader(header)
		if err != nil {
			return nil, err
		}
		if _, err := file.Write(encoded.Bytes()); err != nil {
			return nil, err
		}
	}
	if err := writer.Close(); err != nil {
		return nil, err
	}
	return data.Bytes(), nil
}
