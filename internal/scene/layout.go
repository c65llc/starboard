// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Package scene describes a renderer-resolved layout for design-tool adapters.
// Adapters preserve the supplied geometry when an interactive layout is only a
// static preview; Notes explain those fallbacks instead of inventing behavior.
package scene

import (
	"fmt"

	"github.com/c65llc/starboard/internal/registry"
	"github.com/c65llc/starboard/internal/render"
)

// WidthIntent retains explicit sizing: fixed pixels, a parent-relative fraction, or auto
// when the parent and renderer choose the width. Auto must not be interpreted
// as hug: some containers stretch, and resolved bounds remain authoritative.
type WidthIntent struct {
	Mode  string  `json:"mode"`
	Value float64 `json:"value"`
}

// LayoutIntent describes authored layout in design-tool terms. Mode is vertical,
// horizontal, grid or none; none preserves resolved positions. Columns is zero
// outside grids. Align and Justify use Starboard's documented layout values.
// Insets include the caption strip before kind-specific decorations; bounds remain
// authoritative when a static preview cannot map directly to auto layout.
// Justify retains an empty string when omitted: horizontal leaf widths then share
// remaining space instead of hugging content as explicit justification requests.
// Note names static preview behavior that auto layout cannot reproduce alone.
type LayoutIntent struct {
	Insets  render.ContentInsets `json:"insets"`
	Mode    string               `json:"mode"`
	Wrap    bool                 `json:"wrap"`
	Clip    bool                 `json:"clip"`
	Columns int                  `json:"columns"`
	Padding float64              `json:"padding"`
	Gap     float64              `json:"gap"`
	Align   string               `json:"align"`
	Justify string               `json:"justify"`
	Width   WidthIntent          `json:"width"`
	Note    string               `json:"note"`
}

// LayoutFor translates validated region r in renderer style st. Explicit zero
// padding/gap override theme defaults. Width fractions retain parent-relative
// intent, not normalized grow weights or pixel widths. Unknown kinds keep absolute bounds with a note so
// a later adapter can preserve a document it does not yet understand.
func LayoutFor(r registry.Region, st render.Style) LayoutIntent {
	out := LayoutIntent{Insets: st.ContentInsetsForRegion(r), Mode: "none", Padding: st.Pad, Gap: st.Gap, Align: r.Layout.Align, Justify: r.Layout.Justify, Width: WidthIntent{Mode: "auto"}}
	if out.Align == "" {
		out.Align = "stretch"
	}
	if r.Layout.Padding != nil {
		out.Padding = float64(*r.Layout.Padding)
	}
	if r.Layout.Gap != nil {
		out.Gap = float64(*r.Layout.Gap)
	}
	if r.Width.Px > 0 {
		out.Width = WidthIntent{Mode: "fixed", Value: float64(r.Width.Px)}
	} else if r.Width.Den > 0 {
		out.Width = WidthIntent{Mode: "fraction", Value: float64(r.Width.Num) / float64(r.Width.Den)}
	}
	switch r.Kind {
	case "column", "section", "card", "sidebar":
		out.Mode = "vertical"
	case "row", "bar", "footer":
		out.Mode = "horizontal"
	case "grid":
		out.Mode = "grid"
		out.Columns = r.Columns
		if out.Columns == 0 {
			out.Columns = registry.DefaultColumns
		}
	case "wrap":
		out.Mode = "horizontal"
		out.Wrap = true
	case "split":
		out.Mode = "horizontal"
		out.Note = "Static split preview; preserve the divider and resolved pane bounds."
	case "scroll":
		out.Mode = "vertical"
		out.Clip = true
		out.Note = "Clipped vertical viewport; content outside the resolved preview is not expanded."
	case "carousel":
		out.Mode = "horizontal"
		out.Clip = true
		out.Note = "Static clipped slide preview with page dots; no scrolling interaction is inferred."
	case "overlay":
		out.Note = "Absolute overlay placement; preserve resolved stacking and bounds."
	case "tab-group":
		out.Mode = "horizontal"
		out.Note = "Static tab strip and active content preview; inactive content retains its hidden state."
	case "accordion":
		out.Mode = "vertical"
		out.Note = "Static accordion preview; collapsed content retains its hidden state."
	case "disclosure":
		out.Mode = "vertical"
		out.Note = "Static expanded disclosure preview; no toggle interaction is inferred."
	case "popover":
		out.Mode = "vertical"
		out.Note = "Static popover panel; preserve resolved placement without inventing a trigger."
	case "list":
		out.Note = "Repeated item-template preview; the template bounds describe its first drawn copy."
	case "form":
		out.Note = "Static form preview; preserve resolved field positions and authored children."
	case "tabs", "nav", "menu":
		out.Note = "Static navigation preview; retain item labels, targets and resolved presentation."
	case "freeform":
		out.Clip = true
		out.Note = "Absolute placement within a clipped interior; preserve resolved positions and bounds."
	case "spacer", "divider", "header", "text", "media", "map", "banner", "field", "action", "primary-action":
	default:
		out.Note = fmt.Sprintf("Unknown region kind %q; preserve absolute bounds and metadata.", r.Kind)
	}
	return out
}
