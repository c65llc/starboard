// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Package render draws a screen's layout region tree as a grey-box SVG
// wireframe. It is a simple box layout, not a layout engine: geometry is
// fixed, colours and fonts come from a Style (NeutralStyle, or a design
// system's through FromTheme), and the output is byte-stable for a given
// screen, form factor and style.
package render

import (
	"encoding/xml"
	"fmt"
	"maps"
	"math"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/c65llc/starboard/internal/config"
	"github.com/c65llc/starboard/internal/registry"
)

// Geometry, in pixels.
const (
	margin    = 24 // around the frame
	navItemH  = 36 // one nav item
	titleBarH = 28 // a window's title bar
	minFlex   = 40 // the least a fill-the-rest region gets, and an unknown kind's height
	cardH     = 72 // a list item's height when the list has no item, and a form's natural height
	badgeR    = 9  // a highlight's step badge radius
	eps       = 0.01
)

// Fixed style: the parts a theme never changes.
const (
	badgeSize   = 11
	charWidth   = 0.6 // a rune's estimated width, as a share of the font size
	dashPattern = "6 4"
)

// Style is what a wireframe is drawn with where a design system may change
// it: colours, fonts, font sizes, gaps, padding and region radii. Stroke
// widths, the scrim's opacity and the frame's outline never change. Colours
// are #RRGGBB, or #RRGGBBAA below full opacity; lengths are pixels.
type Style struct {
	Surface    string // the card, a panel and the overflow mark's fill, and the badge's number when it shows (badgeInk)
	Fill       string // a region's fill
	StrongFill string // a primary action's fill, and a window's buttons
	Stroke     string // every outline
	NameFill   string // a region name, a capability and the padlock
	LabelFill  string // a label
	ScrimFill  string // the scrim over a sheet's or dialog's parent
	Outline    string // the highlight's outline and the badge
	// What a design's accent reaches besides the highlight. Neutral, each is
	// the grey-box colour the same element had before themes drew actions.
	ActionFill   string // a primary action's fill
	ActionStroke string // a primary action's outline
	ActionInk    string // a primary action's label
	ActionName   string // a primary action's name, capability and padlock
	ActionEdge   string // an action's (a secondary button's) outline
	ChromeFill   string // a bar's, a tabs' and a nav's fill: the app's chrome
	ActionText   string // an action's label, when Finished
	CardFill     string // a card's and a field's fill, when Finished
	MediaFill    string // a media's and a map's fill, when Finished
	CurrentFill  string // the fill of the tabs or nav entry for the screen drawn, when Finished
	// Finished draws a design's finishes, which the grey box leaves out: a
	// card and a field on the surface, text and a header with no box (a header
	// in semibold), an action's and a primary action's label centred, and the
	// tabs or nav entry that leads to the screen drawn marked as the current
	// one. A theme with any colour sets it; the neutral style never does.
	Finished  bool
	LabelFont string  // a font-family list
	NameFont  string  // a font-family list
	LabelSize float64 // a label's font size
	NameSize  float64 // a name's and a capability's font size
	Gap       float64 // between siblings
	Pad       float64 // inside a container, beside and below its children
	Caption   float64 // the strip at the top of a container for its label and name
	DialogR   float64 // a dialog panel's corner radius
	Radius    float64 // a region's corner radius
	// Scoped restyles a region that has a style, and everything inside it;
	// nil draws every region in this style, as the neutral wireframe does.
	Scoped *Scoper
}

// neutral is the grey-box style a wireframe has without a theme.
var neutral = Style{
	Surface:      "#FFFFFF",
	Fill:         "#ECECE6",
	StrongFill:   "#C9C9C1",
	Stroke:       "#9A9A92",
	NameFill:     "#5B5F66",
	LabelFill:    "#2E3135",
	ScrimFill:    "#808080",
	Outline:      "#0B6B4E",
	ActionFill:   "#C9C9C1",
	ActionStroke: "#9A9A92",
	ActionInk:    "#2E3135",
	ActionName:   "#5B5F66",
	ActionEdge:   "#9A9A92",
	ChromeFill:   "#ECECE6",
	ActionText:   "#2E3135",
	CardFill:     "#ECECE6",
	MediaFill:    "#ECECE6",
	CurrentFill:  "#ECECE6",
	LabelFont:    "system-ui, -apple-system, Segoe UI, sans-serif",
	NameFont:     "ui-monospace, Menlo, Consolas, monospace",
	LabelSize:    12,
	NameSize:     9,
	Gap:          8,
	Pad:          4,
	Caption:      16,
	DialogR:      12,
	Radius:       4,
}

// NeutralStyle returns the grey-box style a wireframe has without a theme. It
// is a copy, so a caller can change it without changing the next caller's.
func NeutralStyle() Style { return neutral }

// extra is how much taller than the neutral wireframe a captioned region of
// fixed height must be to hold its caption and padding: what st's caption
// and padding add to the neutral ones, never less than 0.
func (st Style) extra() float64 {
	return math.Max((st.Caption-neutral.Caption)+(st.Pad-neutral.Pad), 0)
}

// height is the fixed height of kind, which grows by extra for a captioned
// one, whose caption and padding come out of it.
func (st Style) height(kind string) (float64, bool) {
	h, ok := heights[kind]
	if ok && captioned[kind] {
		h += st.extra()
	}
	return h, ok
}

// minHeight is the least a fill-the-rest region gets, and an unknown kind's
// height: minFlex, plus extra, since the caption comes out of it.
func (st Style) minHeight() float64 { return minFlex + st.extra() }

// heights are the fixed-height kinds.
var heights = map[string]float64{
	"bar": 48, "tabs": 56, "header": 40, "text": 24, "field": 44,
	"action": 40, "primary-action": 48, "banner": 56, "media": 160,
	"map": 200, "card": 72, "menu": 40,
}

// flex are the kinds that share a stack's remaining height equally.
var flex = map[string]bool{"list": true, "form": true, "section": true, "column": true, "row": true}

// captioned kinds put their label and name in a caption strip at the top,
// above their children or items; other kinds centre the label.
var captioned = map[string]bool{
	"column": true, "row": true, "section": true, "bar": true,
	"list": true, "tabs": true, "nav": true, "menu": true,
}

// Margin is the space around the frame, in the SVG's own units: an SVG is
// its form factor's size plus Margin on every side.
const Margin = margin

type rect struct{ x, y, w, h float64 }

func (a rect) bottom() float64 { return a.y + a.h }
func (a rect) right() float64  { return a.x + a.w }

// shrink returns a inset by d on every side.
func (a rect) shrink(d float64) rect { return rect{a.x + d, a.y + d, a.w - 2*d, a.h - 2*d} }

// inner is the area a captioned region a gives its children or items,
// never of negative width or height.
func (st Style) inner(a rect) rect {
	return rect{a.x + st.Pad, a.y + st.Caption, math.Max(a.w-2*st.Pad, 0), math.Max(a.h-st.Caption-st.Pad, 0)}
}

type renderer struct {
	st        Style
	b         strings.Builder
	highlight string
	badge     int
	badgeAt   *rect // the highlighted region's box, once drawn
	clipping  bool  // drawing inside clip, the clipped body
	clip      rect
	overflow  bool // something was clipped

	roles  map[string]string // the style roles the regions being drawn are inside
	rects  map[string]rect   // each drawn region's box, by path
	screen string            // the ID of the screen drawn, for the current tabs or nav entry
	root   rect              // the area top lays the layout out in
	repeat int               // inside a list item's repeated copy; boxes not recorded
}

// Box is one region's path and bounds in the SVG's own coordinates, as drawn.
// A region that is clipped away entirely has Shown false and a zero rect.
// Axis is "column" for column and section, "row" for row and bar, and ""
// for every other kind.
type Box struct {
	Path  string  `json:"path"`
	X     float64 `json:"x"`
	Y     float64 `json:"y"`
	W     float64 `json:"w"`
	H     float64 `json:"h"`
	Axis  string  `json:"axis"`
	Shown bool    `json:"shown"`
}

// axis is the direction a kind lays its children out in.
func axis(kind string) string {
	switch kind {
	case "column", "section":
		return "column"
	case "row", "bar":
		return "row"
	}
	return ""
}

// WireframeBoxes is Wireframe, which it returns byte for byte as svg, plus
// the boxes it drew: root is the area the layout is laid out in, and regions
// has one Box per region in registry.WalkFrom order, with the paths
// WalkFrom gives under s.LayoutPath(ffName). A list item's box is its first
// drawn copy's. A box partly past the clip is cut to it.
func WireframeBoxes(s *registry.Screen, ffName string, ff config.FormFactor, st Style) (svg []byte, root Box, regions []Box) {
	r := draw(s, ffName, ff, "", 0, st)
	regions = []Box{} // never nil: a screen with no regions marshals as [], not null
	base := s.LayoutPath(ffName)
	root = Box{Path: base, X: r.root.x, Y: r.root.y, W: r.root.w, H: r.root.h, Axis: "column", Shown: true}
	registry.WalkFrom(s.LayoutFor(ffName), base, func(rg *registry.Region, path string) {
		b := Box{Path: path, Axis: axis(rg.Kind)}
		if a, ok := r.rects[path]; ok {
			b.X, b.Y, b.W, b.H, b.Shown = a.x, a.y, a.w, a.h, true
		}
		regions = append(regions, b)
	})
	return []byte(r.b.String()), root, regions
}

// Wireframe draws s's layout for the form factor ffName, of size ff, in the
// style st, as an SVG document. NeutralStyle is the grey-box wireframe.
func Wireframe(s *registry.Screen, ffName string, ff config.FormFactor, st Style) []byte {
	return render(s, ffName, ff, "", 0, st)
}

// WireframeHighlighted is Wireframe with a 2 px outline around the region
// named region and a round badge showing badge, the step number, on its top
// left corner. The badge is drawn last, so nothing covers it. A name used
// more than once (a duplicate-region finding) outlines every region of that
// name and badges the first; a badge of 0 or less draws no badge. If that
// layout has no such region, or the region is clipped away, it equals
// Wireframe.
func WireframeHighlighted(s *registry.Screen, ffName string, ff config.FormFactor, region string, badge int, st Style) []byte {
	return render(s, ffName, ff, region, badge, st)
}

func render(s *registry.Screen, ffName string, ff config.FormFactor, highlight string, badge int, st Style) []byte {
	return []byte(draw(s, ffName, ff, highlight, badge, st).b.String())
}

func draw(s *registry.Screen, ffName string, ff config.FormFactor, highlight string, badge int, st Style) *renderer {
	r := &renderer{st: st, highlight: highlight, badge: badge, rects: map[string]rect{}, screen: s.ID}
	frame := rect{margin, margin, float64(ff.Width), float64(ff.Height)}
	width, height := frame.w+2*margin, frame.h+2*margin
	radius := frameRadius(ffName)
	title := s.Title
	if title == "" {
		title = s.ID
	}
	title += " — " + ffName
	layout := s.LayoutFor(ffName)

	r.open("svg", "xmlns", "http://www.w3.org/2000/svg", "width", num(width), "height", num(height),
		"viewBox", "0 0 "+num(width)+" "+num(height), "role", "img", "aria-label", title)
	r.b.WriteString(">\n<title>")
	r.esc(title)
	r.b.WriteString("</title>\n")
	r.el("rect", "class", "card", "x", "0", "y", "0", "width", num(width), "height", num(height), "fill", r.st.Surface)

	panel, panelRadius, content := frame, radius, frame
	switch s.Presentation {
	case "window":
		r.titleBar(frame, radius)
		content = rect{frame.x, frame.y + titleBarH, frame.w, frame.h - titleBarH}
	case "sheet", "dialog":
		r.parent(frame, radius)
		r.el("rect", "class", "scrim", "x", num(frame.x), "y", num(frame.y), "width", num(frame.w),
			"height", num(frame.h), "rx", num(radius), "fill", r.st.ScrimFill, "fill-opacity", "0.4")
		if s.Presentation == "sheet" {
			panel = rect{frame.x, frame.y + 0.15*frame.h, frame.w, 0.85 * frame.h}
		} else {
			panelRadius = r.st.DialogR
			h := math.Min(r.st.naturalStack(layout)+2*r.st.inset(r.st.DialogR), frame.h-2*margin)
			w := 0.8 * frame.w
			panel = rect{frame.x + (frame.w-w)/2, frame.y + (frame.h-h)/2, w, h}
		}
		r.el("rect", "class", "panel", "x", num(panel.x), "y", num(panel.y), "width", num(panel.w),
			"height", num(panel.h), "rx", num(panelRadius), "fill", r.st.Surface, "stroke", r.st.Stroke, "stroke-width", "2")
		content = panel
	}

	r.root = content.shrink(r.st.inset(panelRadius))
	r.top(layout, r.root, s.LayoutPath(ffName))

	r.el("rect", "class", "frame", "x", num(frame.x), "y", num(frame.y), "width", num(frame.w),
		"height", num(frame.h), "rx", num(radius), "fill", "none", "stroke", r.st.Stroke, "stroke-width", "2")
	if r.overflow {
		cx, by := panel.x+panel.w/2, panel.bottom()
		r.el("rect", "class", "overflow", "x", num(cx-14), "y", num(by-7), "width", "28", "height", "14",
			"rx", "7", "fill", r.st.Surface, "stroke", r.st.Stroke, "stroke-width", "1")
		r.text("…", "class", "overflow", "x", num(cx), "y", num(by+r.st.LabelSize/3), "text-anchor", "middle",
			"font-size", fnum(r.st.LabelSize), "font-family", r.st.LabelFont, "fill", r.st.LabelFill)
	}
	if a := r.badgeAt; a != nil && r.badge > 0 {
		r.el("circle", "class", "badge", "cx", num(a.x), "cy", num(a.y), "r", strconv.Itoa(badgeR), "fill", r.st.Outline)
		r.text(strconv.Itoa(r.badge), "class", "badge", "x", num(a.x), "y", num(a.y+4), "text-anchor", "middle",
			"font-size", strconv.Itoa(badgeSize), "font-weight", "600", "font-family", r.st.LabelFont, "fill", badgeInk(r.st))
	}
	r.b.WriteString("</svg>\n")
	return r
}

// frameRadius is the frame's corner radius for a form factor.
func frameRadius(ffName string) float64 {
	switch ffName {
	case "phone":
		return 28
	case "tablet":
		return 20
	}
	return 8
}

// inset is the space between a frame or panel of corner radius radius and
// its content, so that content clears the rounded corners.
func (st Style) inset(radius float64) float64 { return math.Max(st.Gap, radius/2) }

// titleBar draws a window's title bar with its three buttons.
func (r *renderer) titleBar(frame rect, radius float64) {
	c := math.Min(radius, titleBarH)
	d := "M" + num(frame.x) + " " + num(frame.y+c) +
		" A" + num(c) + " " + num(c) + " 0 0 1 " + num(frame.x+c) + " " + num(frame.y) +
		" H" + num(frame.right()-c) +
		" A" + num(c) + " " + num(c) + " 0 0 1 " + num(frame.right()) + " " + num(frame.y+c) +
		" V" + num(frame.y+titleBarH) + " H" + num(frame.x) + " Z"
	r.el("path", "class", "titlebar", "d", d, "fill", r.st.Fill)
	r.el("line", "x1", num(frame.x), "y1", num(frame.y+titleBarH), "x2", num(frame.right()),
		"y2", num(frame.y+titleBarH), "stroke", r.st.Stroke, "stroke-width", "1")
	for i := range 3 {
		r.el("circle", "cx", num(frame.x+14+float64(i)*16), "cy", num(frame.y+titleBarH/2), "r", "5",
			"fill", r.st.StrongFill, "stroke", r.st.Stroke, "stroke-width", "1")
	}
}

// parent draws the generic screen a sheet or dialog covers: a bar and as
// many cards as fit.
func (r *renderer) parent(frame rect, radius float64) {
	a := frame.shrink(r.st.inset(radius))
	h, _ := r.st.height("bar") // grown like the screen's own bars
	y := a.y
	for y+h <= a.bottom() {
		r.el("rect", "class", "parent", "x", num(a.x), "y", num(y), "width", num(a.w), "height", num(h),
			"rx", num(r.st.Radius), "fill", r.st.Fill, "stroke", r.st.Stroke, "stroke-width", "1")
		y += h + r.st.Gap
		h = cardH
	}
}

// top lays out a whole layout in a: a leading bar pins to the top, a
// trailing tabs to the bottom, and the rest stacks between them, clipped.
func (r *renderer) top(layout []*registry.Region, a rect, path string) {
	body := layout
	var first, last *registry.Region
	if len(body) > 0 && body[0].Kind == "bar" {
		first, body = body[0], body[1:]
	}
	if len(body) > 0 && body[len(body)-1].Kind == "tabs" {
		last, body = body[len(body)-1], body[:len(body)-1]
	}
	offset := 0
	if first != nil {
		offset = 1
	}
	b := a
	if first != nil {
		h, _ := r.st.height("bar")
		r.region(first, rect{a.x, a.y, a.w, h}, true, path+"[0]")
		b.y += h + r.st.Gap
		b.h -= h + r.st.Gap
	}
	if last != nil {
		tabsH, _ := r.st.height("tabs")
		b.h -= tabsH + r.st.Gap
	}
	b.h = math.Max(b.h, 0)

	r.b.WriteString(`<defs><clipPath id="sb-clip">`)
	r.open("rect", "x", num(b.x), "y", num(b.y), "width", num(b.w), "height", num(b.h))
	r.b.WriteString("/></clipPath></defs>\n<g clip-path=\"url(#sb-clip)\">\n")
	r.clipping, r.clip = true, b
	r.stack(body, b, path, offset)
	r.clipping = false
	r.b.WriteString("</g>\n")

	if last != nil {
		h, _ := r.st.height("tabs")
		r.region(last, rect{a.x, a.bottom() - h, a.w, h}, true, fmt.Sprintf("%s[%d]", path, len(layout)-1))
	}
}

// visible reports whether a is drawn at all, and notes an overflow if any
// of it lies past the clipped body.
func (r *renderer) visible(a rect) bool {
	_, ok := r.shown(a)
	return ok
}

// shown is visible, and the part of a that is drawn: a cut to the clip.
func (r *renderer) shown(a rect) (rect, bool) {
	if !r.clipping {
		return a, true
	}
	if a.y >= r.clip.bottom()-eps || a.x >= r.clip.right()-eps {
		r.overflow = true
		return rect{}, false
	}
	if a.bottom() > r.clip.bottom()+eps || a.right() > r.clip.right()+eps {
		r.overflow = true
		right, bottom := math.Min(a.right(), r.clip.right()), math.Min(a.bottom(), r.clip.bottom())
		a = rect{a.x, a.y, right - a.x, bottom - a.y}
	}
	return a, true
}

// stack lays rs out top to bottom in a: fixed kinds at their heights, and
// the fill-the-rest kinds sharing what remains equally.
func (r *renderer) stack(rs []*registry.Region, a rect, path string, offset int) {
	fixed, flexes := 0.0, 0
	for _, rg := range rs {
		if flex[rg.Kind] {
			flexes++
		} else {
			fixed += r.st.natural(rg)
		}
	}
	share := 0.0
	if flexes > 0 {
		share = math.Max((a.h-fixed-r.st.Gap*float64(len(rs)-1))/float64(flexes), r.st.minHeight())
	}
	y := a.y
	for i, rg := range rs {
		h := share
		if !flex[rg.Kind] {
			h = r.st.natural(rg)
		}
		r.region(rg, rect{a.x, y, a.w, h}, true, fmt.Sprintf("%s[%d]", path, i+offset))
		y += h + r.st.Gap
	}
}

// across lays rs out left to right in a: each by its Width, pixels or a
// fraction of the space, and those without one sharing the rest equally.
// In a bar (inBar), a menu without a Width is a compact button as wide as
// its label needs (menuButtonWidth).
func (r *renderer) across(rs []*registry.Region, a rect, inBar bool, path string) {
	avail := math.Max(a.w-r.st.Gap*float64(len(rs)-1), 0)
	widths := make([]float64, len(rs))
	used, free := 0.0, 0
	for i, rg := range rs {
		switch w := rg.Width; {
		case w.Px > 0:
			widths[i] = float64(w.Px)
		case w.Den > 0:
			widths[i] = avail * float64(w.Num) / float64(w.Den)
		case inBar && rg.Kind == "menu":
			widths[i] = math.Min(r.st.menuButtonWidth(rg), avail)
		default:
			widths[i] = -1
			free++
			continue
		}
		used += widths[i]
	}
	if inBar {
		used = r.fitMenus(rs, widths, used, avail)
	}
	rest := 0.0
	if free > 0 {
		rest = math.Max(avail-used, 0) / float64(free)
	}
	x := a.x
	for i, rg := range rs {
		w := widths[i]
		if w < 0 {
			w = rest
		}
		r.regionIn(rg, rect{x, a.y, w, a.h}, true, inBar, fmt.Sprintf("%s[%d]", path, i))
		x += w + r.st.Gap
	}
}

// fitMenus shrinks the compact menus of a bar, whose widths come from their
// labels, so that widths fit avail, the room beside the bar's gaps, if the
// widths used overflow it; a width the screen gives is never changed. It
// returns the width used then. A theme's larger text and gaps can widen a
// menu past a bar the neutral wireframe fits, and a box must stay in its
// root. A neutral wireframe's long labels can overflow a narrow bar the same
// way (#46).
func (r *renderer) fitMenus(rs []*registry.Region, widths []float64, used, avail float64) float64 {
	if used <= avail {
		return used
	}
	menus := 0.0
	for i, rg := range rs {
		if widths[i] >= 0 && rg.Kind == "menu" && rg.Width.Px <= 0 && rg.Width.Den <= 0 {
			menus += widths[i]
		}
	}
	if menus == 0 {
		return used
	}
	scale := math.Max(menus-(used-avail), 0) / menus
	for i, rg := range rs {
		if widths[i] >= 0 && rg.Kind == "menu" && rg.Width.Px <= 0 && rg.Width.Den <= 0 {
			widths[i] *= scale
		}
	}
	return used - menus + menus*scale
}

// menuLabel is a compact menu's label: its label, or its name when it has
// none, and a disclosure mark. A menu directly inside a bar is drawn
// compact, as an app bar shows a closed menu: one button with this label,
// its items behind it. The button is dashed when the menu or any item is
// proposed (menuProposed), and carries the lock and the capabilities its
// items require (menuRequires), so it keeps what the items say. It is as
// wide as menuButtonWidth, or its own Width when it declares one.
func menuLabel(rg *registry.Region) string {
	label := rg.Label
	if label == "" {
		label = rg.Name
	}
	return label + " ▾"
}

// menuRequires is the capabilities a compact menu shows: its own, then each
// item's, each once, in order.
func menuRequires(rg *registry.Region) string {
	var caps []string
	for _, c := range append([]string{rg.Requires}, itemRequires(rg.Items)...) {
		if c != "" && !slices.Contains(caps, c) {
			caps = append(caps, c)
		}
	}
	return strings.Join(caps, ", ")
}

func itemRequires(items []registry.NavItem) []string {
	out := make([]string, len(items))
	for i, it := range items {
		out[i] = it.Requires
	}
	return out
}

// menuProposed reports whether a compact menu is drawn dashed: it, or any
// of its items, is proposed.
func menuProposed(rg *registry.Region) bool {
	return rg.Status == registry.Proposed || slices.ContainsFunc(rg.Items, func(it registry.NavItem) bool {
		return it.Status == registry.Proposed
	})
}

// menuButtonWidth is the width a compact menu needs: its label, then its
// name and capability tag as labels draws them.
func (st Style) menuButtonWidth(rg *registry.Region) float64 {
	w := textWidth(menuLabel(rg), st.LabelSize) + 16
	if rg.Name != "" {
		w += textWidth(rg.Name, st.NameSize) + 12
	}
	if c := menuRequires(rg); c != "" {
		w += textWidth(c, st.NameSize) + 18
	}
	return math.Max(w, minFlex)
}

// natural is a region's height when nothing constrains it.
func (st Style) natural(rg *registry.Region) float64 {
	if h, ok := st.height(rg.Kind); ok {
		return h
	}
	switch rg.Kind {
	case "list":
		item := float64(cardH)
		if rg.Item != nil {
			item = st.natural(rg.Item)
		}
		return st.Caption + 3*item + 2*st.Gap + st.Pad
	case "column", "section":
		if len(rg.Children) == 0 {
			return st.minHeight()
		}
		return st.Caption + st.naturalStack(rg.Children) + st.Pad
	case "row":
		tallest := 0.0
		for _, c := range rg.Children {
			tallest = math.Max(tallest, st.natural(c))
		}
		return math.Max(st.Caption+tallest+st.Pad, st.minHeight())
	case "nav":
		n := float64(len(rg.Items))
		if n == 0 {
			return st.minHeight()
		}
		return st.Caption + n*navItemH + (n-1)*st.Gap + st.Pad
	case "form":
		return cardH
	}
	return minFlex
}

// naturalStack is the natural height of rs stacked with gaps.
func (st Style) naturalStack(rs []*registry.Region) float64 {
	h := 0.0
	for i, rg := range rs {
		if i > 0 {
			h += st.Gap
		}
		h += st.natural(rg)
	}
	return h
}

// region draws rg in a, then its children, item or items. showName is false
// for a list item's repeats, so a name appears once.
func (r *renderer) region(rg *registry.Region, a rect, showName bool, path string) {
	r.regionIn(rg, a, showName, false, path)
}

// regionIn is region, for a direct child of a bar when inBar is true.
func (r *renderer) regionIn(rg *registry.Region, a rect, showName, inBar bool, path string) {
	cut, ok := r.shown(a)
	if !ok {
		return
	}
	if r.repeat == 0 {
		r.rects[path] = cut
	}
	if len(rg.Style) > 0 && r.st.Scoped != nil {
		base, roles := r.st, r.roles
		r.roles = maps.Clone(roles)
		if r.roles == nil {
			r.roles = map[string]string{}
		}
		maps.Copy(r.roles, rg.Style)
		r.st = Restyle(base, base.Scoped.For(r.roles))
		defer func() { r.st, r.roles = base, roles }()
	}
	compact := inBar && rg.Kind == "menu"
	f, edge, ink := r.st.Fill, r.st.Stroke, r.st.inks()
	switch rg.Kind {
	case "primary-action":
		f, edge, ink = r.st.ActionFill, r.st.ActionStroke, inks{label: r.st.ActionInk, name: r.st.ActionName}
		ink.centre = r.st.Finished
	case "action":
		edge = r.st.ActionEdge
		if r.st.Finished {
			f, ink.label, ink.centre = r.st.Surface, r.st.ActionText, true
		}
	case "bar", "tabs", "nav":
		f = r.st.ChromeFill
	}
	if r.st.Finished {
		switch rg.Kind {
		case "card", "field":
			f = r.st.CardFill
		case "media", "map":
			f = r.st.MediaFill
		case "text":
			f, edge = "none", "none"
		case "header":
			f, edge, ink.weight = "none", "none", "600"
		}
	}
	proposed, requires := rg.Status == registry.Proposed, rg.Requires
	if compact {
		proposed, requires = menuProposed(rg), menuRequires(rg)
	}
	if proposed && edge == "none" {
		edge = r.st.Stroke // a proposed region keeps its dashed outline
	}
	r.box("region", a, f, edge, proposed)
	if showName && r.highlight != "" && rg.Name == r.highlight {
		if r.badgeAt == nil {
			r.badgeAt = &a
		}
		r.el("rect", "class", "highlight", "x", num(a.x), "y", num(a.y), "width", num(a.w), "height", num(a.h),
			"rx", num(r.st.Radius), "fill", "none", "stroke", r.st.Outline, "stroke-width", "2")
	}
	if rg.Kind == "media" || rg.Kind == "map" {
		r.el("path", "class", "placeholder", "d", "M"+num(a.x)+" "+num(a.y)+" L"+num(a.right())+" "+num(a.bottom())+
			" M"+num(a.right())+" "+num(a.y)+" L"+num(a.x)+" "+num(a.bottom()), "stroke", r.st.Stroke, "stroke-width", "1")
	}
	name := ""
	if showName {
		name = rg.Name
	}
	label := rg.Label
	if label == "" {
		label = rg.Name
	}
	baseline := a.y + a.h/2 + r.st.LabelSize/3
	if captioned[rg.Kind] && !compact {
		baseline = a.y + r.st.Caption - 3
	}
	if compact {
		label = menuLabel(rg)
	}
	r.labels(ink, a, label, baseline, name, requires)
	if compact {
		return // a closed menu: its items are behind the button
	}

	switch rg.Kind {
	case "column", "section":
		r.stack(rg.Children, r.st.inner(a), path+".children", 0)
	case "row", "bar":
		r.across(rg.Children, r.st.inner(a), rg.Kind == "bar", path+".children")
	case "list":
		if rg.Item != nil {
			in, h := r.st.inner(a), r.st.natural(rg.Item)
			for i := range 3 {
				if i == 1 {
					r.repeat++
				}
				r.region(rg.Item, rect{in.x, in.y + float64(i)*(h+r.st.Gap), in.w, h}, i == 0, path+".item")
			}
			r.repeat-- // the copies after the first
		}
	case "tabs", "menu":
		in := r.st.inner(a)
		n := float64(len(rg.Items))
		w := math.Max((in.w-r.st.Gap*(n-1))/n, 0)
		for i, it := range rg.Items {
			r.item(it, rect{in.x + float64(i)*(w+r.st.Gap), in.y, w, in.h})
		}
	case "nav":
		in := r.st.inner(a)
		for i, it := range rg.Items {
			r.item(it, rect{in.x, in.y + float64(i)*(navItemH+r.st.Gap), in.w, navItemH})
		}
	}
}

// item draws one tabs, nav or menu entry.
func (r *renderer) item(it registry.NavItem, a rect) {
	if !r.visible(a) {
		return
	}
	f, edge, ink := r.st.Fill, r.st.Stroke, r.st.inks()
	if r.st.Finished && it.To != "" && it.To == r.screen {
		f, edge, ink.weight = r.st.CurrentFill, r.st.Outline, "600"
	}
	r.box("item", a, f, edge, it.Status == registry.Proposed)
	r.labels(ink, a, it.Label, a.y+a.h/2+r.st.LabelSize/3, "", it.Requires)
}

// box draws a box filled with f and outlined in edge.
func (r *renderer) box(class string, a rect, f, edge string, proposed bool) {
	attrs := []string{"class", class, "x", num(a.x), "y", num(a.y), "width", num(a.w), "height", num(a.h),
		"rx", num(r.st.Radius), "fill", f, "stroke", edge, "stroke-width", "1"}
	if proposed {
		attrs = append(attrs, "stroke-dasharray", dashPattern)
	}
	r.el("rect", attrs...)
}

// inks are how a box's text is drawn: the colour of its label, and of its
// name, capability and padlock; whether the label is centred; and the
// label's font weight ("" for the default).
type inks struct {
	label, name string
	centre      bool
	weight      string
}

// inks are the text colours of a box with the region fill.
func (st Style) inks() inks { return inks{label: st.LabelFill, name: st.NameFill} }

// labels draws a box's label at baseline, in ink, truncated to the room the
// region name and capability leave; those sit right-aligned along its top.
func (r *renderer) labels(ink inks, a rect, label string, baseline float64, name, requires string) {
	right := a.right() - 6
	capRight := right // the capability's right edge, left of the name
	if name != "" {
		capRight -= textWidth(name, r.st.NameSize) + 6
	}
	room := a.w - 14 - (right - capRight)
	if requires != "" {
		room -= textWidth(requires, r.st.NameSize) + 18
	}
	if t := truncate(label, room, r.st.LabelSize); t != "" {
		attrs := []string{"class", "label", "x", num(a.x + 8), "y", num(baseline)}
		if ink.centre {
			// Centred in the box, unless the name and capability leave too
			// little room: then it starts where it always does.
			if mid := a.x + a.w/2; mid-textWidth(t, r.st.LabelSize)/2 >= a.x+8 && mid+textWidth(t, r.st.LabelSize)/2 <= a.x+8+room {
				attrs = []string{"class", "label", "x", num(mid), "y", num(baseline), "text-anchor", "middle"}
			}
		}
		attrs = append(attrs, "font-size", fnum(r.st.LabelSize), "font-family", r.st.LabelFont, "fill", ink.label)
		if ink.weight != "" {
			attrs = append(attrs, "font-weight", ink.weight)
		}
		r.text(t, attrs...)
	}
	if name != "" {
		r.text(name, "class", "name", "x", num(right), "y", num(a.y+r.st.NameSize+1), "text-anchor", "end",
			"font-size", fnum(r.st.NameSize), "font-family", r.st.NameFont, "fill", ink.name)
	}
	if requires != "" {
		r.lock(capRight-textWidth(requires, r.st.NameSize)-12, a.y+r.st.NameSize-8, ink.name)
		r.text(requires, "class", "cap", "x", num(capRight), "y", num(a.y+r.st.NameSize+1), "text-anchor", "end",
			"font-size", fnum(r.st.NameSize), "font-family", r.st.NameFont, "fill", ink.name)
	}
}

// lock draws a 10 px padlock with its top left at x, y, in ink.
func (r *renderer) lock(x, y float64, ink string) {
	r.b.WriteString(`<g class="lock" fill="none" stroke="` + ink + `" stroke-width="1">`)
	r.open("path", "d", "M"+num(x+2)+" "+num(y+5)+" V"+num(y+3)+" A3 3 0 0 1 "+num(x+8)+" "+num(y+3)+" V"+num(y+5))
	r.b.WriteString("/>")
	r.open("rect", "x", num(x+1), "y", num(y+5), "width", "8", "height", "5", "rx", "1", "fill", ink)
	r.b.WriteString("/></g>\n")
}

// textWidth estimates s's width at font size size, with no font metrics.
func textWidth(s string, size float64) float64 {
	return float64(utf8.RuneCountInString(s)) * charWidth * size
}

// truncate shortens s with an ellipsis to fit width at font size size. It
// is empty if not even one rune and the ellipsis fit.
func truncate(s string, width, size float64) string {
	if textWidth(s, size) <= width {
		return s
	}
	n := int(math.Floor(width/(charWidth*size))) - 1
	if n < 1 {
		return ""
	}
	return string([]rune(s)[:n]) + "…"
}

// fnum formats a font size: whole when it is, else as short as it can be.
func fnum(v float64) string { return strconv.FormatFloat(v, 'f', -1, 64) }

// num formats v, rounded to the nearest half pixel.
func num(v float64) string {
	v = math.Round(v*2) / 2
	if v == 0 {
		v = 0 // no "-0"
	}
	return strconv.FormatFloat(v, 'f', -1, 64)
}

// open writes a start tag's name and attributes, given as name, value
// pairs, without closing it.
func (r *renderer) open(name string, attrs ...string) {
	r.b.WriteString("<" + name)
	for i := 0; i+1 < len(attrs); i += 2 {
		r.b.WriteString(" " + attrs[i] + `="`)
		r.esc(attrs[i+1])
		r.b.WriteString(`"`)
	}
}

// el writes an empty element on its own line.
func (r *renderer) el(name string, attrs ...string) {
	r.open(name, attrs...)
	r.b.WriteString("/>\n")
}

// text writes a text element on its own line.
func (r *renderer) text(content string, attrs ...string) {
	r.open("text", attrs...)
	r.b.WriteString(">")
	r.esc(content)
	r.b.WriteString("</text>\n")
}

// esc writes s XML-escaped. Writing to a strings.Builder cannot fail.
func (r *renderer) esc(s string) {
	_ = xml.EscapeText(&r.b, []byte(s))
}
