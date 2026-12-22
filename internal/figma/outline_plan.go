// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package figma

import (
	"encoding/json"
	"math"
	"strconv"
	"strings"

	"github.com/c65llc/starboard/internal/registry"
)

// OutlineFinding records a layer that needs a person's review.
type OutlineFinding struct {
	NodeID string `json:"nodeId"`
	Name   string `json:"name"`
	Action string `json:"action"`
	Reason string `json:"reason"`
}

// OutlinePlan is a canonical region tree proposal and its ordered review
// findings. Authored fields retain their original JSON types. The proposal
// requires validation against the target project before it can be applied.
type OutlinePlan struct {
	Layout   []map[string]any `json:"layout"`
	Findings []OutlineFinding `json:"findings"`
}

type outlinePlanner struct {
	plan       OutlinePlan
	names      map[string]bool
	nextSuffix map[string]int
	screen     string
}

// PlanOutline generates a deterministic, offline proposal from a validated
// selection document. Conflicting authored identities are refused. No Figma
// or Starboard files are changed.
func PlanOutline(data []byte) (OutlinePlan, error) {
	outline, err := DecodeOutline(data)
	if err != nil {
		return OutlinePlan{}, err
	}
	planner := outlinePlanner{names: map[string]bool{}, nextSuffix: map[string]int{}, plan: OutlinePlan{
		Layout: []map[string]any{}, Findings: []OutlineFinding{},
	}}
	if err := planner.reserve(outline.Root); err != nil {
		return OutlinePlan{}, err
	}
	if outline.Root.Reference != "" && len(outline.Root.Authored) == 0 {
		planner.plan.Layout = planner.children(outline.Root, "")
	} else if region := planner.region(outline.Root, nil, ""); region != nil {
		planner.plan.Layout = append(planner.plan.Layout, region)
	}
	if len(planner.plan.Layout) == 0 {
		return OutlinePlan{}, invalidOutline("Outline contains no importable regions", nil)
	}
	return planner.plan, nil
}

func (p *outlinePlanner) reserve(node *OutlineNode) error {
	if node.Reference != "" {
		screen, name, _ := strings.Cut(strings.TrimPrefix(node.Reference, "starboard:"), "#")
		if p.screen != "" && p.screen != screen {
			return invalidOutline("Outline contains regions from different authored screens", nil)
		}
		p.screen = screen
		if name != "" {
			if err := p.reserveName(name); err != nil {
				return err
			}
			if err := p.reserveItem(node.Authored["item"]); err != nil {
				return err
			}
			if !registry.Containers[authoredKind(node)] {
				return nil
			}
		}
	} else if ignoredNode(node) {
		return nil
	}
	for i := range node.Children {
		if err := p.reserve(&node.Children[i]); err != nil {
			return err
		}
	}
	return nil
}

func (p *outlinePlanner) reserveName(name string) error {
	if p.names[name] {
		return invalidOutline("Outline contains duplicate authored region names", nil)
	}
	p.names[name] = true
	return nil
}

// reserveItem reserves the names in a list's item template, if it has one.
// The registry lets the item itself go unnamed, but no region inside it.
func (p *outlinePlanner) reserveItem(raw json.RawMessage) error {
	if len(raw) == 0 {
		return nil
	}
	return p.reserveTemplate(raw, true)
}

// reserveTemplate walks retained source regions inside a list item. Those
// names share the registry's namespace with ordinary regions, even though
// the list's expanded native drawing is deliberately not traversed.
func (p *outlinePlanner) reserveTemplate(raw json.RawMessage, isItem bool) error {
	var source map[string]json.RawMessage
	if err := json.Unmarshal(raw, &source); err != nil {
		return invalidOutline("Outline contains an invalid authored item template", err)
	}
	// Null, or an object that draws nothing, is no region.
	if source["kind"] == nil && source["widget"] == nil {
		return invalidOutline("Outline authored item template requires a kind or a widget", nil)
	}
	if region, isNamed := source["region"]; isNamed || !isItem {
		var name string
		if err := json.Unmarshal(region, &name); err != nil || !registry.RegionPattern.MatchString(name) {
			return invalidOutline("Outline authored item template requires a valid region name", err)
		}
		if err := p.reserveName(name); err != nil {
			return err
		}
	}
	var children []json.RawMessage
	if raw, exists := source["children"]; exists {
		if err := json.Unmarshal(raw, &children); err != nil {
			return invalidOutline("Outline contains invalid authored item template children", err)
		}
	}
	for _, child := range children {
		if err := p.reserveTemplate(child, false); err != nil {
			return err
		}
	}
	return p.reserveItem(source["item"])
}

func authoredKind(node *OutlineNode) string {
	var kind string
	_ = json.Unmarshal(node.Authored["kind"], &kind)
	return kind
}

func (p *outlinePlanner) children(node *OutlineNode, kind string) []map[string]any {
	children := make([]map[string]any, 0, len(node.Children))
	for i := range node.Children {
		if child := p.region(&node.Children[i], node, kind); child != nil {
			children = append(children, child)
		}
	}
	return children
}

func (p *outlinePlanner) region(node, parent *OutlineNode, parentKind string) map[string]any {
	if len(node.Authored) != 0 {
		return p.authored(node, parent, parentKind)
	}
	if ignoredNode(node) {
		p.skip(node, "Hidden or unsupported native layer")
		return nil
	}
	var position map[string]int
	if parentKind == "freeform" {
		position = relativePosition(parent.Bounds, node.Bounds)
		if position == nil {
			p.skip(node, "Fixed position cannot be represented inside the freeform parent")
			return nil
		}
	}
	name := p.uniqueName(node.Name)
	kind := inferredKind(node)
	region := map[string]any{"region": name, "kind": kind, "status": "proposed"}
	p.finding(node, "guessed", "Inferred "+kind+" region from native layer")
	if position != nil {
		region["position"] = position
	}
	switch kind {
	case "text":
		region["label"] = node.Characters
		for i := range node.Children {
			p.skip(&node.Children[i], "Text region cannot contain nested native layers")
		}
	case "primary-action":
		region["label"] = node.Children[0].Characters
		p.skip(&node.Children[0], "Label retained in the proposed action")
	default:
		if node.Name != "" {
			region["label"] = node.Name
		}
		p.applyLayout(node, kind, region)
		if children := p.children(node, kind); len(children) > 0 {
			region["children"] = children
		}
	}
	if len(node.Reactions) > 0 || len(node.BoundVariables) > 0 {
		p.finding(node, "review", "Native reactions or variable bindings need authoring review")
	}
	if node.LayoutPositioning == "ABSOLUTE" && parentKind != "freeform" {
		p.finding(node, "review", "Absolute placement needs review in the inferred layout")
	}
	if node.LayoutSizingHorizontal != "" || node.LayoutSizingVertical != "" {
		p.finding(node, "review", "Native sizing intent needs authoring review")
	}
	return region
}

func (p *outlinePlanner) authored(node, parent *OutlineNode, parentKind string) map[string]any {
	region := make(map[string]any, len(node.Authored)+1)
	for key, value := range node.Authored {
		region[key] = value
	}
	kind := authoredKind(node)
	if parentKind == "freeform" {
		if _, exists := region["position"]; !exists {
			position := relativePosition(parent.Bounds, node.Bounds)
			if position != nil {
				region["position"] = position
				p.finding(node, "review", "Inferred a missing position in the freeform parent")
			}
		}
	}
	if registry.Containers[kind] {
		if children := p.children(node, kind); len(children) > 0 {
			region["children"] = children
		}
	} else {
		for i := range node.Children {
			p.skip(&node.Children[i], "Authored leaf or widget owns its static drawing")
		}
	}
	return region
}

func ignoredNode(node *OutlineNode) bool {
	if node.Visible != nil && !*node.Visible {
		return true
	}
	switch node.Type {
	case "TEXT", "FRAME", "COMPONENT", "INSTANCE", "GROUP":
		return false
	default:
		return true
	}
}

func inferredKind(node *OutlineNode) string {
	if node.Type == "TEXT" {
		return "text"
	}
	if len(node.Children) == 1 {
		child := &node.Children[0]
		fill := strings.ToLower(node.BoundVariables["fill"])
		if child.Type == "TEXT" && child.Reference == "" && !ignoredNode(child) && strings.TrimSpace(child.Characters) != "" &&
			(fill == "accent" || strings.HasSuffix(fill, "/accent") || strings.HasSuffix(fill, ".accent")) {
			return "primary-action"
		}
	}
	switch node.LayoutMode {
	case "HORIZONTAL":
		if node.LayoutWrap == "WRAP" {
			return "wrap"
		}
		return "row"
	case "VERTICAL":
		return "column"
	case "GRID":
		return "grid"
	default:
		if len(node.Children) > 0 && canPositionChildren(node) {
			return "freeform"
		}
		return "section"
	}
}

func canPositionChildren(node *OutlineNode) bool {
	for i := range node.Children {
		child := &node.Children[i]
		if (len(child.Authored) != 0 || !ignoredNode(child)) && relativePosition(node.Bounds, child.Bounds) == nil {
			return false
		}
	}
	return node.Bounds != nil
}

func relativePosition(parent, child *OutlineBounds) map[string]int {
	if parent == nil || child == nil {
		return nil
	}
	x, y := math.Round(child.X-parent.X), math.Round(child.Y-parent.Y)
	width, height := math.Round(child.Width), math.Round(child.Height)
	if x < 0 || x > registry.MaxPixels || y < 0 || y > registry.MaxPixels ||
		width < 1 || width > registry.MaxPixels || height < 1 || height > registry.MaxPixels {
		return nil
	}
	return map[string]int{"x": int(x), "y": int(y), "width": int(width), "height": int(height)}
}

func (p *outlinePlanner) applyLayout(node *OutlineNode, kind string, region map[string]any) {
	if kind == "freeform" {
		return
	}
	if kind == "section" && len(node.Children) > 0 && node.LayoutMode != "VERTICAL" {
		p.finding(node, "review", "Native geometry could not be represented as a freeform")
	}
	if kind == "grid" && node.GridColumnCount != nil {
		if *node.GridColumnCount <= registry.MaxColumns {
			region["columns"] = *node.GridColumnCount
		} else {
			p.finding(node, "review", "Grid column count exceeds the supported range")
		}
	}
	gap := node.ItemSpacing
	if kind == "grid" {
		gap = node.GridColumnGap
		p.noteUnequal(node, gap, node.GridRowGap)
	}
	if kind == "wrap" {
		p.noteUnequal(node, gap, node.CounterAxisSpacing)
	}
	p.pixel(node, region, "gap", gap)
	padding := node.PaddingTop
	for _, side := range []*float64{node.PaddingRight, node.PaddingBottom, node.PaddingLeft} {
		if !equalPixels(padding, side) {
			p.finding(node, "review", "Asymmetric padding requires review")
			padding = nil
			break
		}
	}
	p.pixel(node, region, "padding", padding)
	if !registry.Aligned[kind] {
		return
	}
	p.alignment(node, region, "align", node.CounterAxisAlignItems, map[string]string{
		"MIN": "start", "CENTER": "center", "MAX": "end",
	})
	p.alignment(node, region, "justify", node.PrimaryAxisAlignItems, map[string]string{
		"MIN": "start", "CENTER": "center", "MAX": "end", "SPACE_BETWEEN": "space-between",
	})
	if node.CounterAxisAlignContent == "SPACE_BETWEEN" {
		p.finding(node, "review", "Native line distribution needs authoring review")
	}
}

func equalPixels(left, right *float64) bool {
	if left == nil || right == nil {
		return left == right
	}
	return *left == *right
}

func (p *outlinePlanner) noteUnequal(node *OutlineNode, left, right *float64) {
	if !equalPixels(left, right) {
		p.finding(node, "review", "Different horizontal and vertical gaps require review")
	}
}

func (p *outlinePlanner) pixel(node *OutlineNode, region map[string]any, field string, value *float64) {
	if value == nil {
		return
	}
	if *value < 0 || *value > registry.MaxPixels {
		p.finding(node, "review", "Native "+field+" is outside the supported pixel range")
		return
	}
	if math.Round(*value) != *value {
		p.finding(node, "review", "Native "+field+" rounded to whole pixels")
	}
	region[field] = int(math.Round(*value))
}

func (p *outlinePlanner) alignment(node *OutlineNode, region map[string]any, field, native string, mappings map[string]string) {
	if native == "" {
		return
	}
	if value := mappings[native]; value != "" {
		region[field] = value
	} else {
		p.finding(node, "review", "Native "+field+" alignment needs authoring review")
	}
}

func (p *outlinePlanner) uniqueName(name string) string {
	var out strings.Builder
	separator := false
	for _, char := range strings.ToLower(name) {
		if char >= 'a' && char <= 'z' || char >= '0' && char <= '9' {
			if separator && out.Len() > 0 {
				out.WriteByte('-')
			}
			out.WriteRune(char)
			separator = false
		} else {
			separator = true
		}
	}
	base := out.String()
	if base == "" {
		base = "region"
	} else if base[0] >= '0' && base[0] <= '9' {
		base = "region-" + base
	}
	candidate := base
	if p.names[candidate] {
		index := max(2, p.nextSuffix[base])
		for {
			candidate = base + "-" + strconv.Itoa(index)
			index++
			if !p.names[candidate] {
				break
			}
		}
		p.nextSuffix[base] = index
	}
	p.names[candidate] = true
	return candidate
}

func (p *outlinePlanner) finding(node *OutlineNode, action, reason string) {
	p.plan.Findings = append(p.plan.Findings, OutlineFinding{NodeID: node.ID, Name: node.Name, Action: action, Reason: reason})
}

func (p *outlinePlanner) skip(node *OutlineNode, reason string) {
	p.finding(node, "skipped", reason)
	for i := range node.Children {
		p.skip(&node.Children[i], reason)
	}
}
