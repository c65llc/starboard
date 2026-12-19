// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package figma

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"math"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/c65llc/starboard/internal/registry"
)

// MaxOutlineBytes, MaxOutlineDepth and MaxOutlineNodes bound a selection before
// it is expanded into a proposal. The native adapter uses the same limits.
const (
	MaxOutlineBytes = 16 << 20
	MaxOutlineDepth = 64
	MaxOutlineNodes = 10_000
)

// Outline is the plugin's versioned offline export of one selected Figma frame.
type Outline struct {
	Format  string       `json:"format"`
	Version int          `json:"version"`
	Root    *OutlineNode `json:"root"`
}

// OutlineBounds describes a node's absolute geometry in Figma pixels.
type OutlineBounds struct {
	X      float64 `json:"x"`
	Y      float64 `json:"y"`
	Width  float64 `json:"width"`
	Height float64 `json:"height"`
}

// OutlineNode is the design-provider-neutral subset of Figma scene nodes that
// the plugin and REST adapter emit. Authored retains shallow Starboard source
// properties without converting numeric values or resolving references.
type OutlineNode struct {
	ID                      string                       `json:"id"`
	Name                    string                       `json:"name"`
	Type                    string                       `json:"type"`
	Characters              string                       `json:"characters,omitempty"`
	Reference               string                       `json:"reference,omitempty"`
	Authored                map[string]json.RawMessage   `json:"authored,omitempty"`
	LayoutMode              string                       `json:"layoutMode,omitempty"`
	LayoutWrap              string                       `json:"layoutWrap,omitempty"`
	LayoutPositioning       string                       `json:"layoutPositioning,omitempty"`
	PrimaryAxisAlignItems   string                       `json:"primaryAxisAlignItems,omitempty"`
	CounterAxisAlignItems   string                       `json:"counterAxisAlignItems,omitempty"`
	CounterAxisAlignContent string                       `json:"counterAxisAlignContent,omitempty"`
	LayoutSizingHorizontal  string                       `json:"layoutSizingHorizontal,omitempty"`
	LayoutSizingVertical    string                       `json:"layoutSizingVertical,omitempty"`
	ItemSpacing             *float64                     `json:"itemSpacing,omitempty"`
	CounterAxisSpacing      *float64                     `json:"counterAxisSpacing,omitempty"`
	GridRowGap              *float64                     `json:"gridRowGap,omitempty"`
	GridColumnGap           *float64                     `json:"gridColumnGap,omitempty"`
	PaddingTop              *float64                     `json:"paddingTop,omitempty"`
	PaddingRight            *float64                     `json:"paddingRight,omitempty"`
	PaddingBottom           *float64                     `json:"paddingBottom,omitempty"`
	PaddingLeft             *float64                     `json:"paddingLeft,omitempty"`
	GridColumnCount         *int                         `json:"gridColumnCount,omitempty"`
	Bounds                  *OutlineBounds               `json:"bounds,omitempty"`
	Visible                 *bool                        `json:"visible,omitempty"`
	BoundVariables          map[string]string            `json:"boundVariables,omitempty"`
	Reactions               []map[string]json.RawMessage `json:"reactions,omitempty"`
	Children                []OutlineNode                `json:"children,omitempty"`
}

// InvalidOutlineError locates a rejected transport property without echoing
// arbitrary designer data. The original decoder error is retained as a cause.
type InvalidOutlineError struct {
	Problem string
	cause   error
}

// Error states how the user can recover a rejected outline.
func (e *InvalidOutlineError) Error() string {
	return e.Problem + ". Check the selected frame and export the selection again"
}

// Unwrap preserves the original decoder or transport cause.
func (e *InvalidOutlineError) Unwrap() error { return e.cause }

func invalidOutline(problem string, cause error) *InvalidOutlineError {
	return &InvalidOutlineError{Problem: problem, cause: cause}
}

// DecodeOutline validates one versioned plugin outline document without
// accessing Figma or changing the screen registry. Unknown members, duplicate
// object keys and node IDs, invalid markers and oversized trees are refused.
func DecodeOutline(data []byte) (Outline, error) {
	if len(data) > MaxOutlineBytes {
		return Outline{}, invalidOutline("Outline size exceeds 16 MiB", nil)
	}
	if !utf8.Valid(data) {
		return Outline{}, invalidOutline("Outline JSON is not valid UTF-8", nil)
	}
	check := json.NewDecoder(bytes.NewReader(data))
	check.UseNumber()
	nodeCount := 0
	if err := checkOutlineJSON(check, 0, true, outlineDocument, &nodeCount); err != nil {
		var invalid *InvalidOutlineError
		if errors.As(err, &invalid) {
			return Outline{}, invalid
		}
		return Outline{}, invalidOutline("Outline contains invalid JSON", err)
	}
	if _, err := check.Token(); err != io.EOF {
		return Outline{}, invalidOutline("Outline must contain one JSON document", err)
	}
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.DisallowUnknownFields()
	var outline Outline
	if err := decoder.Decode(&outline); err != nil {
		if strings.HasPrefix(err.Error(), "json: unknown field") {
			return Outline{}, invalidOutline("Outline contains an unknown field", err)
		}
		return Outline{}, invalidOutline("Outline contains an invalid field type", err)
	}
	if outline.Format != "uijig.starboard.outline" {
		return Outline{}, invalidOutline("Unsupported outline format", nil)
	}
	if outline.Version != 1 {
		return Outline{}, invalidOutline("Unsupported outline version", nil)
	}
	if outline.Root == nil || !slices.Contains([]string{"FRAME", "COMPONENT", "INSTANCE", "GROUP"}, outline.Root.Type) {
		return Outline{}, invalidOutline("Outline root must be a frame, component, instance or group", nil)
	}
	if err := validateOutlineNode(outline.Root, 1, map[string]bool{}); err != nil {
		return Outline{}, err
	}
	return outline, nil
}

type outlineJSONRole uint8

const (
	outlineOther outlineJSONRole = iota
	outlineDocument
	outlineSceneNode
	outlineChildren
)

// checkOutlineJSON enforces the scene node budget before the struct decoder
// allocates the tree and rejects duplicate keys before it discards them. Node/children arrays and objects take two JSON levels per tree level;
// additional levels accommodate a shallow region's authored property values.
func checkOutlineJSON(decoder *json.Decoder, depth int, typed bool, role outlineJSONRole, nodeCount *int) error {
	if depth > 2*MaxOutlineDepth+8 {
		return invalidOutline("Outline JSON depth exceeds the supported limit", nil)
	}
	token, err := decoder.Token()
	if err != nil {
		return err
	}
	delimiter, composite := token.(json.Delim)
	if !composite {
		return nil
	}
	if role == outlineSceneNode && delimiter == '{' {
		(*nodeCount)++
		if *nodeCount > MaxOutlineNodes {
			return invalidOutline("Outline node count exceeds 10000", nil)
		}
	}
	names := make(map[string]bool)
	for decoder.More() {
		childTyped := typed
		childRole := outlineOther
		if role == outlineChildren && delimiter == '[' {
			childRole = outlineSceneNode
		}
		if delimiter == '{' {
			key, err := decoder.Token()
			if err != nil {
				return err
			}
			name := key.(string) // a valid JSON object key is always a string
			if typed {
				// encoding/json recognizes struct fields case-insensitively.
				// Refuse aliased duplicate keys while retaining case-sensitive
				// authored property names and bound variable names.
				name = foldOutlineField(name)
				childTyped = name != "authored" && name != "boundvariables"
			}
			if names[name] {
				return invalidOutline("Outline JSON contains a duplicate key", nil)
			}
			names[name] = true
			if role == outlineDocument && name == "root" {
				childRole = outlineSceneNode
			} else if role == outlineSceneNode && name == "children" {
				childRole = outlineChildren
			}
		}
		if err := checkOutlineJSON(decoder, depth+1, childTyped, childRole, nodeCount); err != nil {
			return err
		}
	}
	_, err = decoder.Token()
	return err
}

// foldOutlineField uses the same Unicode simple-fold equivalence as the JSON
// struct decoder. The ASCII representative stays lowercase for the field
// names recognized by the streaming traversal.
func foldOutlineField(name string) string {
	return strings.Map(func(r rune) rune {
		for next := unicode.SimpleFold(r); next > r; next = unicode.SimpleFold(r) {
			r = next
		}
		// The smallest member of a folding cycle is the first member after
		// its wrap. Preserve non-ASCII members without broader lowercasing.
		r = unicode.SimpleFold(r)
		if r >= 'A' && r <= 'Z' {
			r += 'a' - 'A'
		}
		return r
	}, name)
}

func validateOutlineNode(node *OutlineNode, depth int, seen map[string]bool) error {
	if depth > MaxOutlineDepth {
		return invalidOutline("Outline tree depth exceeds 64", nil)
	}
	if node.ID == "" || len(node.ID) > 256 || strings.ContainsAny(node.ID, " \t\n\r") {
		return invalidOutline("Outline contains an invalid node ID", nil)
	}
	if seen[node.ID] {
		return invalidOutline("Outline contains a duplicate node ID", nil)
	}
	seen[node.ID] = true
	if strings.TrimSpace(node.Type) == "" || len(node.Type) > 80 {
		return invalidOutline("Outline contains an invalid node type", nil)
	}
	if len(node.Name) > 4096 || len(node.Characters) > 65536 {
		return invalidOutline("Outline exceeds the layer name or text length limit", nil)
	}
	if !slices.Contains([]string{"", "NONE", "HORIZONTAL", "VERTICAL", "GRID"}, node.LayoutMode) {
		return invalidOutline("Outline contains an unsupported layoutMode", nil)
	}
	if !slices.Contains([]string{"", "NO_WRAP", "WRAP"}, node.LayoutWrap) {
		return invalidOutline("Outline contains an unsupported layoutWrap", nil)
	}
	if !slices.Contains([]string{"", "AUTO", "ABSOLUTE"}, node.LayoutPositioning) {
		return invalidOutline("Outline contains an unsupported layoutPositioning", nil)
	}
	if !slices.Contains([]string{"", "MIN", "CENTER", "MAX", "SPACE_BETWEEN", "SPACE_EVENLY", "SPACE_AROUND"}, node.PrimaryAxisAlignItems) || !slices.Contains([]string{"", "MIN", "CENTER", "MAX", "BASELINE"}, node.CounterAxisAlignItems) {
		return invalidOutline("Outline contains unsupported layout alignment", nil)
	}
	if !slices.Contains([]string{"", "AUTO", "SPACE_BETWEEN"}, node.CounterAxisAlignContent) {
		return invalidOutline("Outline contains unsupported counter-axis content alignment", nil)
	}
	for _, sizing := range []string{node.LayoutSizingHorizontal, node.LayoutSizingVertical} {
		if !slices.Contains([]string{"", "FIXED", "HUG", "FILL"}, sizing) {
			return invalidOutline("Outline contains an unsupported layout sizing", nil)
		}
	}
	if bounds := node.Bounds; bounds != nil && (math.Abs(bounds.X) > 1e7 || math.Abs(bounds.Y) > 1e7 || bounds.Width < 0 || bounds.Height < 0 || bounds.Width > 1e7 || bounds.Height > 1e7) {
		return invalidOutline("Outline contains invalid node bounds", nil)
	}
	// Figma permits negative item spacing for overlapping items; preserve
	// the value so the planner can flag a mapping that requires review.
	if node.ItemSpacing != nil && math.Abs(*node.ItemSpacing) > 1e7 {
		return invalidOutline("Outline contains invalid item spacing", nil)
	}
	for _, value := range []*float64{node.CounterAxisSpacing, node.GridRowGap, node.GridColumnGap, node.PaddingTop, node.PaddingRight, node.PaddingBottom, node.PaddingLeft} {
		if value != nil && (*value < 0 || *value > 1e7) {
			return invalidOutline("Outline contains invalid layout spacing or padding", nil)
		}
	}
	if node.GridColumnCount != nil && (*node.GridColumnCount < 1 || *node.GridColumnCount > MaxOutlineNodes) {
		return invalidOutline("Outline contains invalid grid column count", nil)
	}
	for property, name := range node.BoundVariables {
		if strings.TrimSpace(property) == "" || strings.TrimSpace(name) == "" || len(property) > 4096 || len(name) > 4096 {
			return invalidOutline("Outline contains invalid boundVariables", nil)
		}
	}
	if err := validateOutlineReference(node, depth == 1); err != nil {
		return err
	}
	for i := range node.Children {
		if err := validateOutlineNode(&node.Children[i], depth+1, seen); err != nil {
			return err
		}
	}
	return nil
}

func validateOutlineReference(node *OutlineNode, root bool) error {
	if node.Reference == "" {
		if len(node.Authored) > 0 {
			return invalidOutline("Outline authored properties require a Starboard reference", nil)
		}
		return nil
	}
	reference, ok := strings.CutPrefix(node.Reference, "starboard:")
	screen, region, hasRegion := strings.Cut(reference, "#")
	if !ok || !registry.IDPattern.MatchString(screen) {
		return invalidOutline("Outline contains an invalid Starboard reference", nil)
	}
	if !hasRegion {
		if !root || len(node.Authored) > 0 {
			return invalidOutline("Only the root may carry a screen reference without authored properties", nil)
		}
		return nil
	}
	if !registry.RegionPattern.MatchString(region) {
		return invalidOutline("Outline contains an invalid region reference", nil)
	}
	var name string
	if err := json.Unmarshal(node.Authored["region"], &name); err != nil || name != region {
		return invalidOutline("Outline authored.region does not match its reference", err)
	}
	if _, exists := node.Authored["children"]; exists {
		return invalidOutline("Outline authored properties must be shallow; children are separate nodes", nil)
	}
	kind, hasKind := node.Authored["kind"]
	widget, hasWidget := node.Authored["widget"]
	if hasKind == hasWidget {
		return invalidOutline("Outline authored.kind or authored.widget is required", nil)
	}
	if hasKind {
		var value string
		if err := json.Unmarshal(kind, &value); err != nil || !registry.Kinds[value] {
			return invalidOutline("Outline authored.kind is invalid", err)
		}
	} else {
		var value string
		if err := json.Unmarshal(widget, &value); err != nil || !registry.RegionPattern.MatchString(value) {
			return invalidOutline("Outline authored.widget is invalid", err)
		}
	}
	return nil
}
