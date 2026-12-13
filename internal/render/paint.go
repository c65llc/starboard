// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package render

// RegionPaint is a region's resolved box and text paint. Centered and Weight
// describe its label; Name is also the capability and padlock ink. "none" is
// an absent fill or stroke, and an empty Weight keeps the default font weight.
type RegionPaint struct {
	Fill, Stroke, Label, Name string
	Centered                  bool
	Weight                    string
}

// PaintForRegion returns the resolved paint for kind in st. proposed preserves
// the dashed outline even for a finish with no outline. Compact menus pass their
// aggregate proposed status. Layout, clipping and regional style resolution
// remain the caller's; the SVG and design scene share this paint decision.
func (st Style) PaintForRegion(kind string, proposed bool) RegionPaint {
	p := RegionPaint{Fill: st.Fill, Stroke: st.Stroke, Label: st.LabelFill, Name: st.NameFill}
	switch kind {
	case "primary-action":
		p.Fill, p.Stroke, p.Label, p.Name = st.ActionFill, st.ActionStroke, st.ActionInk, st.ActionName
		p.Centered = st.Finished
	case "action":
		p.Stroke = st.ActionEdge
		if st.Finished {
			p.Fill, p.Label, p.Centered = st.Surface, st.ActionText, true
		}
	case "bar", "footer", "tabs", "nav", "sidebar":
		p.Fill = st.ChromeFill
	case "popover":
		p.Fill = st.Surface
	case "spacer", "divider":
		p.Fill, p.Stroke = "none", "none"
	}
	if st.Finished {
		switch kind {
		case "card", "field":
			p.Fill = st.CardFill
		case "media", "map":
			p.Fill = st.MediaFill
		case "text":
			p.Fill, p.Stroke = "none", "none"
		case "header":
			p.Fill, p.Stroke, p.Weight = "none", "none", "600"
		}
	}
	if proposed && p.Stroke == "none" {
		p.Stroke = st.Stroke
	}
	return p
}

// PaintForCollapsedRegion returns the parent style's strip paint for an
// accordion's closed section or an inactive tab. The renderer does not enter
// the child's regional style or kind-specific finish for these previews.
func (st Style) PaintForCollapsedRegion() RegionPaint {
	return RegionPaint{Fill: st.Fill, Stroke: st.Stroke, Label: st.LabelFill, Name: st.NameFill}
}
