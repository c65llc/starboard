// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package figma

import (
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"testing"
)

const validOutline = `{"format":"uijig.starboard.outline","version":1,"root":{"id":"1:2","name":"Checkout","type":"FRAME","reference":"starboard:checkout.main","layoutMode":"VERTICAL","bounds":{"x":0,"y":0,"width":390,"height":844},"children":[{"id":"1:3","name":"Total","type":"TEXT","characters":"Café 🐟","reference":"starboard:checkout.main#total","authored":{"region":"total","kind":"text","label":"Total"}},{"id":"1:4","name":"New panel","type":"FRAME","layoutMode":"HORIZONTAL","layoutWrap":"WRAP","layoutPositioning":"AUTO","primaryAxisAlignItems":"SPACE_BETWEEN","counterAxisAlignItems":"CENTER","itemSpacing":8,"paddingTop":4,"boundVariables":{"fill":"accent"}}]}}`

func TestDecodeOutlinePreservesKnownSourceAndNativeLayout(t *testing.T) {
	outline, err := DecodeOutline([]byte(validOutline))
	if err != nil {
		t.Fatal(err)
	}
	if outline.Root.Reference != "starboard:checkout.main" || len(outline.Root.Children) != 2 {
		t.Fatalf("root: %#v", outline.Root)
	}
	known, inferred := outline.Root.Children[0], outline.Root.Children[1]
	if known.Characters != "Café 🐟" || string(known.Authored["region"]) != `"total"` || string(known.Authored["kind"]) != `"text"` {
		t.Fatalf("known: %#v", known)
	}
	if inferred.LayoutMode != "HORIZONTAL" || inferred.LayoutWrap != "WRAP" || inferred.ItemSpacing == nil || *inferred.ItemSpacing != 8 || inferred.BoundVariables["fill"] != "accent" {
		t.Fatalf("inferred: %#v", inferred)
	}
}

func outlineError(t *testing.T, input, message string) {
	t.Helper()
	_, err := DecodeOutline([]byte(input))
	var invalid *InvalidOutlineError
	if !errors.As(err, &invalid) || !strings.Contains(err.Error(), message) || !strings.Contains(err.Error(), "export the selection again") {
		t.Fatalf("got %v, want %q", err, message)
	}
}

func TestDecodeOutlineRejectsAmbiguousAndInvalidTransport(t *testing.T) {
	for _, tc := range []struct{ name, input, want string }{
		{"malformed", `{"format":`, "invalid JSON"},
		{"malformed key", `{unquoted:1}`, "invalid JSON"},
		{"invalid UTF-8", string([]byte{0xff}), "UTF-8"},
		{"wrong field type", strings.Replace(validOutline, `"version":1`, `"version":"1"`, 1), "field type"},
		{"JSON depth", strings.Repeat("[", 2*MaxOutlineDepth+10) + strings.Repeat("]", 2*MaxOutlineDepth+10), "JSON depth"},
		{"trailing", validOutline + ` {}`, "one JSON document"},
		{"duplicate", strings.Replace(validOutline, `"version":1`, `"version":1,"version":1`, 1), "duplicate key"},
		{"aliased duplicate", strings.Replace(validOutline, `"id":"1:3"`, `"id":"1:3","ID":"1:4"`, 1), "duplicate key"},
		{"Unicode version alias", strings.Replace(validOutline, `"version":1`, `"version":2,"verſion":1`, 1), "duplicate key"},
		{"Unicode bounds alias", strings.Replace(validOutline, `"bounds":{`, `"boundſ":{},"bounds":{`, 1), "duplicate key"},
		{"unknown", strings.Replace(validOutline, `"version":1`, `"unknown":true,"version":1`, 1), "unknown field"},
		{"version", strings.Replace(validOutline, `"version":1`, `"version":2`, 1), "version"},
		{"format", strings.Replace(validOutline, "uijig.starboard.outline", "example", 1), "format"},
		{"null root", `{"format":"uijig.starboard.outline","version":1,"root":null}`, "root"},
		{"bad root", strings.Replace(validOutline, `"type":"FRAME"`, `"type":"TEXT"`, 1), "root"},
		{"duplicate ID", strings.Replace(validOutline, `"id":"1:4"`, `"id":"1:3"`, 1), "duplicate node ID"},
		{"missing ID", strings.Replace(validOutline, `"id":"1:3"`, `"id":""`, 1), "node ID"},
		{"empty type", strings.Replace(validOutline, `"type":"TEXT"`, `"type":""`, 1), "node type"},
		{"overlong name", strings.Replace(validOutline, `"name":"Total"`, `"name":"`+strings.Repeat("x", 4097)+`"`, 1), "length limit"},
		{"grid count", strings.Replace(validOutline, `"layoutMode":"HORIZONTAL"`, `"layoutMode":"GRID","gridColumnCount":0`, 1), "grid column count"},
		{"bad layout", strings.Replace(validOutline, `"layoutMode":"HORIZONTAL"`, `"layoutMode":"DIAGONAL"`, 1), "layoutMode"},
		{"bad wrap", strings.Replace(validOutline, `"layoutWrap":"WRAP"`, `"layoutWrap":"OTHER"`, 1), "layoutWrap"},
		{"bad positioning", strings.Replace(validOutline, `"layoutPositioning":"AUTO"`, `"layoutPositioning":"FIXED"`, 1), "layoutPositioning"},
		{"bad alignment", strings.Replace(validOutline, `"counterAxisAlignItems":"CENTER"`, `"counterAxisAlignItems":"OTHER"`, 1), "alignment"},
		{"negative size", strings.Replace(validOutline, `"width":390`, `"width":-1`, 1), "bounds"},
		{"out of range gap", strings.Replace(validOutline, `"itemSpacing":8`, `"itemSpacing":-10000001`, 1), "spacing"},
		{"negative padding", strings.Replace(validOutline, `"paddingTop":4`, `"paddingTop":-1`, 1), "padding"},
		{"invalid content alignment", strings.Replace(validOutline, `"itemSpacing":8`, `"counterAxisAlignContent":"OTHER","itemSpacing":8`, 1), "alignment"},
		{"invalid sizing", strings.Replace(validOutline, `"itemSpacing":8`, `"layoutSizingHorizontal":"OTHER","itemSpacing":8`, 1), "sizing"},
		{"bad marker", strings.Replace(validOutline, `"reference":"starboard:checkout.main#total"`, `"reference":"unknown:checkout.main#total"`, 1), "reference"},
		{"screen marker on child", strings.Replace(validOutline, `"reference":"starboard:checkout.main#total"`, `"reference":"starboard:checkout.main"`, 1), "Only the root"},
		{"invalid region marker", strings.Replace(validOutline, `#total"`, `#Total"`, 1), "region reference"},
		{"orphan authored", strings.Replace(validOutline, `"reference":"starboard:checkout.main#total",`, ``, 1), "authored"},
		{"conflicting name", strings.Replace(validOutline, `"region":"total"`, `"region":"other"`, 1), "authored.region"},
		{"missing kind", strings.Replace(validOutline, `,"kind":"text"`, ``, 1), "authored.kind"},
		{"unsupported kind", strings.Replace(validOutline, `"kind":"text"`, `"kind":"rectangle"`, 1), "authored.kind"},
		{"invalid widget", strings.Replace(validOutline, `"kind":"text"`, `"widget":"Bad Widget"`, 1), "authored.widget"},
		{"embedded children", strings.Replace(validOutline, `"kind":"text"`, `"kind":"column","children":[]`, 1), "shallow"},
		{"bad binding", strings.Replace(validOutline, `"fill":"accent"`, `"fill":""`, 1), "boundVariables"},
		{"oversized", strings.Repeat(" ", MaxOutlineBytes+1), "size"},
	} {
		t.Run(tc.name, func(t *testing.T) { outlineError(t, tc.input, tc.want) })
	}
}

func TestDecodeOutlineBoundedNodeTree(t *testing.T) {
	node := `{"id":"leaf","name":"","type":"TEXT"}`
	for i := 0; i < MaxOutlineDepth; i++ {
		node = fmt.Sprintf(`{"id":"n%d","name":"Group","type":"FRAME","children":[%s]}`, i, node)
	}
	outlineError(t, `{"format":"uijig.starboard.outline","version":1,"root":`+node+`}`, "depth")
	children := make([]OutlineNode, MaxOutlineNodes)
	for i := range children {
		children[i] = OutlineNode{ID: fmt.Sprintf("n%d", i), Type: "TEXT"}
	}
	document, err := json.Marshal(Outline{Format: "uijig.starboard.outline", Version: 1, Root: &OutlineNode{ID: "root", Type: "FRAME", Children: children}})
	if err != nil {
		t.Fatal(err)
	}
	outlineError(t, string(document), "node count")
	// A later syntax error must not defer enforcement of the structural budget.
	outlineError(t, strings.TrimSuffix(string(document), "}")+",", "node count")
	// Ordinary authored arrays are not part of the scene node budget.
	metadata := strings.TrimSuffix(strings.Repeat(`{},`, MaxOutlineNodes+1), ",")
	value := strings.Replace(validOutline, `"kind":"text"`, `"kind":"text","custom":[`+metadata+`] `, 1)
	if _, err := DecodeOutline([]byte(value)); err != nil {
		t.Fatalf("authored metadata consumed the scene node budget: %v", err)
	}

}

func TestDecodeOutlinePreservesAuthoredCaseAndDecoderCause(t *testing.T) {
	value := strings.Replace(validOutline, `"kind":"text"`, `"widget":"summary","set":{"Title":{"label":"A"},"title":{"label":"B"}}`, 1)
	outline, err := DecodeOutline([]byte(value))
	if err != nil {
		t.Fatal(err)
	}
	fields := outline.Root.Children[0].Authored
	if string(fields["widget"]) != `"summary"` || !strings.Contains(string(fields["set"]), `"Title"`) || !strings.Contains(string(fields["set"]), `"title"`) {
		t.Fatalf("lost authored fields: %s", fields)
	}
	_, err = DecodeOutline([]byte(strings.Replace(validOutline, `"version":1`, `"version":"1"`, 1)))
	var cause *json.UnmarshalTypeError
	if !errors.As(err, &cause) {
		t.Fatalf("expected preserved decoder cause, got %v", err)
	}
}

func TestDecodeOutlinePreservesAdvancedNativeLayoutForReview(t *testing.T) {
	value := strings.Replace(validOutline, `"layoutWrap":"WRAP","layoutPositioning":"AUTO","primaryAxisAlignItems":"SPACE_BETWEEN","counterAxisAlignItems":"CENTER","itemSpacing":8`, `"layoutWrap":"WRAP","layoutPositioning":"AUTO","primaryAxisAlignItems":"SPACE_EVENLY","counterAxisAlignItems":"BASELINE","counterAxisAlignContent":"SPACE_BETWEEN","layoutSizingHorizontal":"FILL","layoutSizingVertical":"HUG","itemSpacing":-8,"counterAxisSpacing":12,"gridRowGap":4,"gridColumnGap":6,"reactions":[{"trigger":{"type":"ON_CLICK"},"actions":[]}]`, 1)
	outline, err := DecodeOutline([]byte(value))
	if err != nil {
		t.Fatal(err)
	}
	node := outline.Root.Children[1]
	if node.PrimaryAxisAlignItems != "SPACE_EVENLY" || node.LayoutSizingHorizontal != "FILL" || node.ItemSpacing == nil || *node.ItemSpacing != -8 || node.CounterAxisSpacing == nil || len(node.Reactions) != 1 {
		t.Fatalf("lost native layout: %#v", node)
	}
}

func TestDecodeOutlineShouldUseDecoderFieldFoldingAndPreserveMapKeys(t *testing.T) {
	input := strings.Replace(validOutline, `"version":1`, `"verſion":1`, 1)
	input = strings.Replace(input, `"boundVariables":{"fill":"accent"}`, `"boundVariableſ":{"fill":"accent","Fill":"other","ſ":"long","s":"short"}`, 1)
	outline, err := DecodeOutline([]byte(input))
	if err != nil {
		t.Fatal(err)
	}
	bindings := outline.Root.Children[1].BoundVariables
	if len(bindings) != 4 || bindings["ſ"] != "long" || bindings["s"] != "short" || bindings["fill"] != "accent" || bindings["Fill"] != "other" {
		t.Fatalf("case-sensitive bindings: %#v", bindings)
	}
	outlineError(t, strings.Replace(validOutline, `"id":"1:3"`, `"İd":"1:3"`, 1), "unknown field")
}
