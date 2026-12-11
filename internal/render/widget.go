// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package render

import (
	"math"

	"github.com/c65llc/starboard/internal/registry"
)

// WidgetWidth is the width a widget is drawn at on its own: a phone's
// content width, where most widgets are made to fit.
const WidgetWidth = 360

// widgetMargin is the space around a widget drawn on its own: less than a
// screen's margin, as there is no device frame to clear.
const widgetMargin = 8

// Widget draws widget w on its own, as an SVG document: its root region,
// laid out as a screen lays out the same tree, width wide and as tall as the
// root needs (natural), on the surface with no device frame, title bar or
// clip. A root that would be shorter than a fill-the-rest region's least
// height gets that height, so a spacer still shows. Its regions are named
// as the widget names them (not prefix/inner, as an instance's are), and
// their paths start at layout[0], the widget's own YAML path below its ID.
// A widget with no root draws the surface alone.
func Widget(w *registry.Widget, width float64, st Style) []byte {
	r, _ := drawWidget(w, width, st)
	return []byte(r.b.String())
}

// WidgetBoxes returns Widget's identical SVG and the layout's editing geometry.
// Root is the single-root area's bounds; regions follow canonical layout paths,
// with one box per region (including expanded instances and list templates).
// An empty widget has an empty, non-nil regions slice.
func WidgetBoxes(w *registry.Widget, width float64, st Style) (svg []byte, root Box, regions []Box) {
	r, root := drawWidget(w, width, st)
	regions = []Box{}
	registry.WalkFrom(w.Layout, "layout", func(rg *registry.Region, path string) {
		b := Box{Path: path, Axis: axis(rg.Kind)}
		if a, ok := r.rects[path]; ok {
			b.X, b.Y, b.W, b.H, b.Shown = a.x, a.y, a.w, a.h, true
		}
		regions = append(regions, b)
	})
	return []byte(r.b.String()), root, regions
}

func drawWidget(w *registry.Widget, width float64, st Style) (*renderer, Box) {
	r := &renderer{st: st, rects: map[string]rect{}}
	root := w.Root()
	h := st.minHeight()
	if root != nil {
		h = math.Max(st.natural(root, width), h)
	}
	fullW, fullH := width+2*widgetMargin, h+2*widgetMargin
	title := w.Title
	if title == "" {
		title = w.ID
	}
	title += " — widget"

	r.open("svg", "xmlns", "http://www.w3.org/2000/svg", "width", num(fullW), "height", num(fullH),
		"viewBox", "0 0 "+num(fullW)+" "+num(fullH), "role", "img", "aria-label", title)
	r.b.WriteString(">\n<title>")
	r.esc(title)
	r.b.WriteString("</title>\n")
	r.el("rect", "class", "card", "x", "0", "y", "0", "width", num(fullW), "height", num(fullH), "fill", r.st.Surface)
	if root != nil {
		r.region(root, rect{widgetMargin, widgetMargin, width, h}, true, "layout[0]")
	}
	r.b.WriteString("</svg>\n")
	return r, Box{Path: "layout", X: widgetMargin, Y: widgetMargin, W: width, H: h, Axis: "column", Shown: true}
}
