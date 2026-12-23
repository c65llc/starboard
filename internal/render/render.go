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
	stripH    = 32 // a tab-group's tab, and an accordion's collapsed section
	dotsH     = 12 // a carousel's page dots, below its slides
	dividerT  = 9  // a divider's thickness, its line through the middle
	sidebarW  = 240
	popoverW  = 280 // the widest a popover is drawn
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

// heights are the fixed-height kinds. A card with children is not one:
// it is as tall as they need (natural).
var heights = map[string]float64{
	"bar": 48, "footer": 48, "tabs": 56, "header": 40, "text": 24, "field": 44,
	"action": 40, "primary-action": 48, "banner": 56, "media": 160,
	"map": 200, "card": 72, "menu": 40, "divider": dividerT,
}

// flex are the kinds that share a stack's remaining height equally.
var flex = map[string]bool{
	"list": true, "form": true, "section": true, "column": true, "row": true,
	"split": true, "sidebar": true, "scroll": true, "spacer": true, "freeform": true,
}

// captioned kinds put their label and name in a caption strip at the top,
// above their children or items; other kinds centre the label. A card is
// captioned when it has children (isCaptioned).
var captioned = map[string]bool{
	"column": true, "row": true, "section": true, "bar": true, "footer": true,
	"list": true, "tabs": true, "nav": true, "menu": true,
	"grid": true, "wrap": true, "split": true, "sidebar": true, "scroll": true,
	"carousel": true, "overlay": true, "tab-group": true, "accordion": true,
	"disclosure": true, "popover": true, "freeform": true,
}

// isCaptioned reports whether rg is drawn with a caption strip.
func isCaptioned(rg *registry.Region) bool {
	return captioned[rg.Kind] || (rg.Kind == "card" && len(rg.Children) > 0)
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

// ContentInsets describes a captioned region's content rectangle before any
// kind-specific strip or decoration; resolved boxes remain authoritative.
type ContentInsets struct {
	Top    float64 `json:"top"`
	Right  float64 `json:"right"`
	Bottom float64 `json:"bottom"`
	Left   float64 `json:"left"`
}

// ContentInsetsForRegion returns rg's own content insets in renderer units,
// including the caption strip and explicit zero padding. It does not mutate st.
// For example, NeutralStyle().ContentInsetsForRegion(registry.Region{Kind:"row"})
// describes the inset used to position that row's children.
func (st Style) ContentInsetsForRegion(rg registry.Region) ContentInsets {
	own := st.own(&rg)
	return ContentInsets{Top: own.Caption, Right: own.Pad, Bottom: own.Pad, Left: own.Pad}
}

// own is st as rg lays out its own children: its padding and gap in place
// of the style's, and its caption grown by its padding, which sits below
// the caption as well as beside and under the children. Its children are
// drawn in st, not own: a container's layout is its own.
func (st Style) own(rg *registry.Region) Style {
	if p := rg.Layout.Padding; p != nil {
		st.Pad = float64(*p)
		st.Caption += float64(*p)
	}
	if g := rg.Layout.Gap; g != nil {
		st.Gap = float64(*g)
	}
	return st
}

// flow is how a list of regions is spread over its box: the gap between
// them, how they sit across the axis (align) and along it (justify).
type flow struct {
	gap            float64
	align, justify string
}

// flowOf is rg's flow, drawn in st.
func (st Style) flowOf(rg *registry.Region) flow {
	return flow{gap: st.own(rg).Gap, align: rg.Layout.Align, justify: rg.Layout.Justify}
}

// hugs are the kinds that, when aligned or justified rather than
// stretched, are as wide as their label: the rest keep the width they get.
var hugs = map[string]bool{
	"header": true, "text": true, "action": true, "primary-action": true, "field": true,
	"card": true, "banner": true, "menu": true, "spacer": true,
}

// naturalWidth is rg's width when it hugs its content in a space w wide:
// its own width, its label's for a kind that hugs, else all of w.
func (st Style) naturalWidth(rg *registry.Region, w float64) float64 {
	if rg.Width.Px > 0 || rg.Width.Den > 0 || (hugs[rg.Kind] && len(rg.Children) == 0) {
		return math.Min(st.chipWidth(rg, w), w)
	}
	return w
}

// spread is where n regions start along an axis of length room, given
// what they take (used, without gaps) and justify: the first's offset and
// the gap between each. Overfull, they start at the start.
func spread(justify string, room, used, gap float64, n int) (start, step float64) {
	left := math.Max(room-used-gap*float64(n-1), 0)
	switch justify {
	case "center":
		return left / 2, gap
	case "end":
		return left, gap
	case "space-between":
		if n > 1 {
			return 0, gap + left/float64(n-1)
		}
	}
	return 0, gap
}

// place is where a region of size size sits across an axis of length room
// starting at start, given align: its start and size there.
func place(align string, start, room, size float64) (float64, float64) {
	size = math.Min(size, room)
	switch align {
	case "start":
		return start, size
	case "center":
		return start + (room-size)/2, size
	case "end":
		return start + room - size, size
	}
	return start, room // stretch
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

	roles   map[string]string // the style roles the regions being drawn are inside
	rects   map[string]rect   // each drawn region's box, by path
	screen  string            // the ID of the screen drawn, for the current tabs or nav entry
	root    rect              // the area top lays the layout out in
	repeat  int               // inside a list item's repeated copy; boxes not recorded
	clips   int               // the nested clip paths written, for their IDs
	cutting bool              // inside within: regions are drawn cut to the clip
}

// Box is one region's path and bounds in the SVG's own coordinates, as drawn.
// A region that is clipped away entirely has Shown false and a zero rect.
// Axis is the direction a container lays its children out in (axis): "column",
// "row" or "grid", and "" for a kind that holds no children.
type Box struct {
	Path  string  `json:"path"`
	X     float64 `json:"x"`
	Y     float64 `json:"y"`
	W     float64 `json:"w"`
	H     float64 `json:"h"`
	Axis  string  `json:"axis"`
	Shown bool    `json:"shown"`
}

// axis is the direction a kind lays its children out in: "column" top to
// bottom, "row" left to right, "grid" left to right in rows that wrap.
func axis(kind string) string {
	switch kind {
	case "column", "section", "card", "sidebar", "scroll", "overlay", "accordion", "disclosure", "popover", "freeform":
		return "column"
	case "row", "bar", "footer", "split", "carousel", "tab-group":
		return "row"
	case "grid", "wrap":
		return "grid"
	}
	return ""
}

// WireframeBoxes is Wireframe, which it returns byte for byte as svg, plus
// the boxes it drew, keyed by the paths of s itself, so a region its state
// hides has Shown false: root is the area the layout is laid out in, and regions
// has one Box per region in registry.WalkFrom order, with the paths
// WalkFrom gives under s.LayoutPath(ffName). A list item's box is its first
// drawn copy's. A box partly past the clip is cut to it.
func WireframeBoxes(s *registry.Screen, ffName string, ff config.FormFactor, st Style) (svg []byte, root Box, regions []Box) {
	return WireframeBoxesIn(s, "", ffName, ff, st)
}

// WireframeBoxesIn is WireframeBoxes with s drawn in state, as WireframeIn
// draws it: a region state hides has Shown false.
func WireframeBoxesIn(s *registry.Screen, state, ffName string, ff config.FormFactor, st Style) (svg []byte, root Box, regions []Box) {
	state = drawnState(s, state)
	r := draw(s, state, ffName, ff, "", 0, st)
	_, drawn := s.InState(state)
	regions = []Box{} // never nil: a screen with no regions marshals as [], not null
	base := s.LayoutPath(ffName)
	root = Box{Path: base, X: r.root.x, Y: r.root.y, W: r.root.w, H: r.root.h, Axis: "column", Shown: true}
	registry.WalkFrom(s.LayoutFor(ffName), base, func(rg *registry.Region, path string) {
		b := Box{Path: path, Axis: axis(rg.Kind)}
		at, shown := path, true
		if drawn != nil {
			at, shown = drawn[path]
		}
		if a, ok := r.rects[at]; ok && shown {
			b.X, b.Y, b.W, b.H, b.Shown = a.x, a.y, a.w, a.h, true
		}
		regions = append(regions, b)
	})
	return []byte(r.b.String()), root, regions
}

// Wireframe draws s's layout for the form factor ffName, of size ff, in the
// style st, as an SVG document. NeutralStyle is the grey-box wireframe. A
// screen with states is drawn in its first, the one it opens in;
// WireframeIn draws another.
func Wireframe(s *registry.Screen, ffName string, ff config.FormFactor, st Style) []byte {
	return WireframeIn(s, "", ffName, ff, "", 0, st)
}

// WireframeHighlighted is Wireframe with a 2 px outline around the region
// named region and a round badge showing badge, the step number, on its top
// left corner. The badge is drawn last, so nothing covers it. A name used
// more than once (a duplicate-region finding) outlines every region of that
// name and badges the first; a badge of 0 or less draws no badge. If that
// layout has no such region, or the region is clipped away, it equals
// Wireframe.
func WireframeHighlighted(s *registry.Screen, ffName string, ff config.FormFactor, region string, badge int, st Style) []byte {
	return WireframeIn(s, "", ffName, ff, region, badge, st)
}

// WireframeIn is WireframeHighlighted with s drawn in state: only the
// regions that show in it (registry.Region.ShowsIn). An empty state, or one
// s does not declare, is its first. When s is StateDependent, the title
// names the state drawn.
func WireframeIn(s *registry.Screen, state, ffName string, ff config.FormFactor, region string, badge int, st Style) []byte {
	return []byte(draw(s, drawnState(s, state), ffName, ff, region, badge, st).b.String())
}

// drawnState is the state of s that drawing it in state draws.
func drawnState(s *registry.Screen, state string) string {
	if slices.Contains(s.States, state) {
		return state
	}
	return s.InitialState()
}

func draw(s *registry.Screen, state, ffName string, ff config.FormFactor, highlight string, badge int, st Style) *renderer {
	title := s.Title
	if title == "" {
		title = s.ID
	}
	if s.StateDependent() {
		title += " (" + state + ")"
	}
	title += " — " + ffName
	s, _ = s.InState(state)
	r := &renderer{st: st, highlight: highlight, badge: badge, rects: map[string]rect{}, screen: s.ID}
	frame := rect{margin, margin, float64(ff.Width), float64(ff.Height)}
	width, height := frame.w+2*margin, frame.h+2*margin
	radius := frameRadius(ffName)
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
			w := 0.8 * frame.w
			h := math.Min(r.st.naturalStack(layout, w-2*r.st.inset(r.st.DialogR), r.st.Gap)+2*r.st.inset(r.st.DialogR), frame.h-2*margin)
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
// trailing tabs to the bottom, a footer that ends the layout or comes just
// before that tabs pins above it, and the rest stacks between them, clipped.
func (r *renderer) top(layout []*registry.Region, a rect, path string) {
	body := layout
	var first *registry.Region
	if len(body) > 0 && body[0].Kind == "bar" {
		first, body = body[0], body[1:]
	}
	// The pinned kinds at the end, bottom first: a tabs, then a footer above it.
	var pins []*registry.Region
	for _, kind := range []string{"tabs", "footer"} {
		if len(body) > 0 && body[len(body)-1].Kind == kind {
			pins = append(pins, body[len(body)-1])
			body = body[:len(body)-1]
		}
	}
	offset := 0
	if first != nil {
		offset = 1
	}
	b := a
	if first != nil {
		h, _ := r.st.fixedHeight(first)
		r.region(first, rect{a.x, a.y, a.w, h}, true, path+"[0]")
		b.y += h + r.st.Gap
		b.h -= h + r.st.Gap
	}
	for _, p := range pins {
		h, _ := r.st.fixedHeight(p)
		b.h -= h + r.st.Gap
	}
	b.h = math.Max(b.h, 0)

	r.b.WriteString(`<defs><clipPath id="sb-clip">`)
	r.open("rect", "x", num(b.x), "y", num(b.y), "width", num(b.w), "height", num(b.h))
	r.b.WriteString("/></clipPath></defs>\n<g clip-path=\"url(#sb-clip)\">\n")
	r.clipping, r.clip = true, b
	r.stack(body, b, path, offset, flow{gap: r.st.Gap})
	r.clipping = false
	r.b.WriteString("</g>\n")

	bottom := a.bottom()
	for i, p := range pins {
		h, _ := r.st.fixedHeight(p)
		bottom -= h
		r.region(p, rect{a.x, bottom, a.w, h}, true, fmt.Sprintf("%s[%d]", path, len(layout)-1-i))
		bottom -= r.st.Gap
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

// stack lays rs out top to bottom in a, f.gap apart: fixed kinds at their
// heights, and the fill-the-rest kinds sharing what remains equally. With
// none to fill it, what remains is spread by f.justify; across, each sits
// as f.align says, a kind that hugs as wide as its label.
func (r *renderer) stack(rs []*registry.Region, a rect, path string, offset int, f flow) {
	fixed, flexes := 0.0, 0
	for _, rg := range rs {
		if flex[rg.Kind] {
			flexes++
		} else {
			fixed += r.st.natural(rg, a.w)
		}
	}
	share := 0.0
	if flexes > 0 {
		share = math.Max((a.h-fixed-f.gap*float64(len(rs)-1))/float64(flexes), r.st.minHeight())
	}
	start, step := spread(f.justify, a.h, fixed, f.gap, len(rs))
	if flexes > 0 {
		start, step = 0, f.gap
	}
	y := a.y + start
	for i, rg := range rs {
		h := share
		if !flex[rg.Kind] {
			h = r.st.natural(rg, a.w)
		}
		x, w := a.x, a.w
		if f.align != "" && f.align != "stretch" {
			x, w = place(f.align, a.x, a.w, r.st.naturalWidth(rg, a.w))
		}
		r.region(rg, rect{x, y, w, h}, true, fmt.Sprintf("%s[%d]", path, i+offset))
		y += h + step
	}
}

// across lays rs out left to right in a: each by its Width, pixels or a
// fraction of the space, and those without one sharing the rest equally,
// except that a divider is a thin rule and a sidebar beside other regions
// takes a third of the space, at most sidebarW. In a bar or footer (inBar),
// a menu without a Width is a compact button as wide as its label needs
// (menuButtonWidth). It returns each region's box, in order.
func (r *renderer) across(rs []*registry.Region, a rect, inBar bool, path string, f flow) []rect {
	widths, used, free := r.st.acrossWidths(rs, a.w, inBar, f)
	start, step := 0.0, f.gap
	if free == 0 {
		start, step = spread(f.justify, a.w, used, f.gap, len(rs))
	}
	x := a.x + start
	boxes := make([]rect, len(rs))
	for i, rg := range rs {
		w := widths[i]
		y, h := a.y, a.h
		if f.align != "" && f.align != "stretch" {
			y, h = place(f.align, a.y, a.h, r.st.natural(rg, w))
		}
		boxes[i] = rect{x, y, w, h}
		r.regionIn(rg, boxes[i], true, inBar, fmt.Sprintf("%s[%d]", path, i))
		x += w + step
	}
	return boxes
}

// acrossWidths is the width of each of rs side by side in w, f.gap apart,
// as across draws them and natural measures them; it also returns the
// width they use and how many share the room left.
func (st Style) acrossWidths(rs []*registry.Region, w float64, inBar bool, f flow) ([]float64, float64, int) {
	avail := math.Max(w-f.gap*float64(len(rs)-1), 0)
	widths := make([]float64, len(rs))
	used, free := 0.0, 0
	var hugged []int // the regions as wide as their labels, by justify
	for i, rg := range rs {
		switch w := rg.Width; {
		case w.Px > 0:
			widths[i] = float64(w.Px)
		case w.Den > 0:
			widths[i] = avail * float64(w.Num) / float64(w.Den)
		case inBar && rg.Kind == "menu":
			widths[i] = math.Min(st.menuButtonWidth(rg), avail)
		case rg.Kind == "divider":
			widths[i] = dividerT
		case rg.Kind == "sidebar" && len(rs) > 1:
			widths[i] = math.Min(sidebarW, avail/3)
		case f.justify != "" && hugs[rg.Kind] && len(rg.Children) == 0:
			widths[i] = math.Min(st.chipWidth(rg, avail), avail)
			hugged = append(hugged, i)
		default:
			widths[i] = -1
			free++
			continue
		}
		used += widths[i]
	}
	if inBar {
		used = fitMenus(rs, widths, used, avail)
	}
	// Labels too wide for the row between them: shrink those regions alike,
	// so every box stays in the row.
	if hug := sumAt(widths, hugged); used > avail && hug > 0 {
		scale := math.Max(hug-(used-avail), 0) / hug
		for _, i := range hugged {
			widths[i] *= scale
		}
		used -= hug * (1 - scale)
	}
	if free > 0 {
		rest := math.Max(avail-used, 0) / float64(free)
		for i := range widths {
			if widths[i] < 0 {
				widths[i] = rest
			}
		}
	}
	return widths, used, free
}

// sumAt is the sum of widths at the indexes at.
func sumAt(widths []float64, at []int) float64 {
	sum := 0.0
	for _, i := range at {
		sum += widths[i]
	}
	return sum
}

// fitMenus shrinks the compact menus of a bar, whose widths come from their
// labels, so that widths fit avail, the room beside the bar's gaps, if the
// widths used overflow it; a width the screen gives is never changed. It
// returns the width used then. A theme's larger text and gaps can widen a
// menu past a bar the neutral wireframe fits, and a box must stay in its
// root. A neutral wireframe's long labels can overflow a narrow bar the same
// way (#46).
func fitMenus(rs []*registry.Region, widths []float64, used, avail float64) float64 {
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

// fixedHeight is the height of a region of fixed height, such as a bar,
// grown by what its own padding adds to the style's.
func (st Style) fixedHeight(rg *registry.Region) (float64, bool) {
	h, ok := st.height(rg.Kind)
	if ok && captioned[rg.Kind] {
		o := st.own(rg)
		h += math.Max(o.Caption-st.Caption+o.Pad-st.Pad, -h)
	}
	return h, ok
}

// natural is a region's height when nothing constrains it, drawn w wide.
// Only a wrap's height depends on its width; w reaches it through the
// containers around it. A container's own padding and gap (own) size it;
// its children are measured in st.
func (st Style) natural(rg *registry.Region, w float64) float64 {
	o := st.own(rg)
	if rg.Kind == "card" && len(rg.Children) > 0 {
		return o.Caption + st.naturalStack(rg.Children, o.innerW(w), o.Gap) + o.Pad
	}
	if h, ok := st.fixedHeight(rg); ok {
		return h
	}
	in := o.innerW(w)
	switch rg.Kind {
	case "list":
		item := float64(cardH)
		if rg.Item != nil {
			item = st.natural(rg.Item, in)
		}
		return o.Caption + 3*item + 2*o.Gap + o.Pad
	case "freeform":
		return o.Caption + st.freeformHeight(rg, in) + o.Pad
	case "column", "section", "sidebar", "scroll", "disclosure", "popover":
		if rg.Kind == "popover" {
			in = o.innerW(popoverWidth(w))
		}
		if len(rg.Children) == 0 {
			return st.minHeight()
		}
		return o.Caption + st.naturalStack(rg.Children, in, o.Gap) + o.Pad
	case "row", "split":
		tallest := 0.0
		widths, _, _ := st.acrossWidths(rg.Children, in, false, st.flowOf(rg))
		for i, c := range rg.Children {
			tallest = math.Max(tallest, st.natural(c, widths[i]))
		}
		return math.Max(o.Caption+tallest+o.Pad, st.minHeight())
	case "grid", "wrap":
		lines := st.gridLines(rg, in)
		if len(lines) == 0 {
			return st.minHeight()
		}
		h := 0.0
		for i, l := range lines {
			if i > 0 {
				h += o.Gap
			}
			h += l.h
		}
		return o.Caption + h + o.Pad
	case "carousel":
		tallest := 0.0
		for _, c := range rg.Children {
			tallest = math.Max(tallest, st.natural(c, slideWidth(c, in, len(rg.Children))))
		}
		if len(rg.Children) == 0 {
			tallest = cardH
		}
		return o.Caption + tallest + dotsH + o.Pad
	case "overlay":
		if len(rg.Children) == 0 {
			return st.minHeight()
		}
		base := st.natural(rg.Children[0], in)
		over := st.naturalStack(rg.Children[1:], in-2*o.Pad, o.Gap) + 2*o.Pad
		return o.Caption + math.Max(base, over) + o.Pad
	case "tab-group":
		if len(rg.Children) == 0 {
			return st.minHeight()
		}
		return o.Caption + stripH + o.Gap + st.natural(rg.Children[0], in) + o.Pad
	case "accordion":
		if len(rg.Children) == 0 {
			return st.minHeight()
		}
		n := float64(len(rg.Children) - 1)
		return o.Caption + st.natural(rg.Children[0], in) + n*(o.Gap+stripH) + o.Pad
	case "nav":
		n := float64(len(rg.Items))
		if n == 0 {
			return st.minHeight()
		}
		return o.Caption + n*navItemH + (n-1)*o.Gap + o.Pad
	case "form":
		return cardH
	case "spacer":
		return 0
	}
	return minFlex
}

// innerW is the width a captioned region w wide gives its children.
func (st Style) innerW(w float64) float64 { return math.Max(w-2*st.Pad, 0) }

// naturalStack is the natural height of rs stacked gap apart, w wide.
func (st Style) naturalStack(rs []*registry.Region, w, gap float64) float64 {
	h := 0.0
	for i, rg := range rs {
		if i > 0 {
			h += gap
		}
		h += st.natural(rg, w)
	}
	return h
}

// popoverWidth is how wide a popover is drawn in a space w wide: no wider
// than popoverW, so it reads as floating over the screen.
func popoverWidth(w float64) float64 { return math.Min(w, popoverW) }

// slideWidth is a carousel slide's width in a carousel whose inside is w
// wide: its own width, else the whole width for a lone slide and four
// fifths for more, so the next one peeks in.
func slideWidth(rg *registry.Region, w float64, n int) float64 {
	switch {
	case rg.Width.Px > 0:
		return float64(rg.Width.Px)
	case rg.Width.Den > 0:
		return w * float64(rg.Width.Num) / float64(rg.Width.Den)
	case n <= 1:
		return w
	}
	return 0.8 * w
}

// cell is one child's place in a grid or wrap line: its index, x offset
// from the line's start and width. A line's h is its tallest cell's.
type cell struct {
	i    int
	x, w float64
}

type gridLine struct {
	cells []cell
	h     float64
}

// gridLines lays rg's children out in lines w wide. A grid has Columns
// (DefaultColumns when unset) equal cells to a line; a wrap gives each
// child its width, or what its label needs (chipWidth), and starts a new
// line when the next does not fit.
func (st Style) gridLines(rg *registry.Region, w float64) []gridLine {
	var lines []gridLine
	gap := st.own(rg).Gap
	if rg.Kind == "grid" {
		cols := rg.Columns
		if cols <= 0 {
			cols = registry.DefaultColumns
		}
		cw := math.Max((w-gap*float64(cols-1))/float64(cols), 0)
		for i, c := range rg.Children {
			if i%cols == 0 {
				lines = append(lines, gridLine{})
			}
			l := &lines[len(lines)-1]
			l.cells = append(l.cells, cell{i, float64(i%cols) * (cw + gap), cw})
			l.h = math.Max(l.h, st.natural(c, cw))
		}
		return lines
	}
	x := 0.0
	for i, c := range rg.Children {
		cw := math.Min(st.chipWidth(c, w), w)
		if len(lines) == 0 || (x > 0 && x+cw > w+eps) {
			lines = append(lines, gridLine{})
			x = 0
		}
		l := &lines[len(lines)-1]
		l.cells = append(l.cells, cell{i, x, cw})
		l.h = math.Max(l.h, st.natural(c, cw))
		x += cw + gap
	}
	return lines
}

// chipWidth is a wrap child's width in a wrap w wide: its own width, else
// as wide as its label and name need.
func (st Style) chipWidth(rg *registry.Region, w float64) float64 {
	switch {
	case rg.Width.Px > 0:
		return float64(rg.Width.Px)
	case rg.Width.Den > 0:
		return w * float64(rg.Width.Num) / float64(rg.Width.Den)
	}
	label := rg.Label
	if label == "" {
		label = rg.Name
	}
	cw := textWidth(label, st.LabelSize) + 16
	if rg.Name != "" && rg.Label != "" {
		cw += textWidth(rg.Name, st.NameSize) + 12
	}
	return math.Max(cw, minFlex)
}

// region draws rg in a, then its children, item or items. showName is false
// for a list item's repeats, so a name appears once.
func (r *renderer) region(rg *registry.Region, a rect, showName bool, path string) {
	r.regionIn(rg, a, showName, false, path)
}

// regionIn is region, for a direct child of a bar when inBar is true.
func (r *renderer) regionIn(rg *registry.Region, a rect, showName, inBar bool, path string) {
	if rg.Kind == "popover" {
		a.w = popoverWidth(a.w)
	}
	cut, ok := r.shown(a)
	if !ok {
		return
	}
	if r.repeat == 0 {
		r.rects[path] = cut
	}
	lay := a // its children are laid out in its whole box, and clipped
	if r.cutting {
		a = cut // inside a scroll area, carousel or freeform: drawn as far as it shows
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
	proposed, requires := rg.Status == registry.Proposed, rg.Requires
	if compact {
		proposed, requires = menuProposed(rg), menuRequires(rg)
	}
	paint := r.st.PaintForRegion(rg.Kind, proposed)
	f, edge := paint.Fill, paint.Stroke
	ink := inks{label: paint.Label, name: paint.Name, centre: paint.Centered, weight: paint.Weight}
	if rg.Kind == "popover" {
		r.el("rect", "class", "shadow", "x", num(a.x+3), "y", num(a.y+3), "width", num(a.w), "height", num(a.h),
			"rx", num(r.st.Radius), "fill", r.st.Stroke, "fill-opacity", "0.25")
	}
	r.box("region", a, f, edge, proposed)
	switch rg.Kind {
	case "popover":
		x := a.x + 16
		r.el("path", "class", "pointer", "d", "M"+num(x)+" "+num(a.y)+" L"+num(x+6)+" "+num(a.y-6)+" L"+num(x+12)+" "+num(a.y),
			"fill", r.st.Surface, "stroke", r.st.Stroke, "stroke-width", "1")
	case "divider":
		d := "M" + num(a.x) + " " + num(a.y+a.h/2) + " H" + num(a.right())
		if a.w < a.h { // upright, between regions side by side
			d = "M" + num(a.x+a.w/2) + " " + num(a.y) + " V" + num(a.bottom())
		}
		r.el("path", "class", "rule", "d", d, "stroke", r.st.Stroke, "stroke-width", "1")
	}
	r.highlightAt(rg, a, showName)
	if rg.Kind == "media" || rg.Kind == "map" {
		r.el("path", "class", "placeholder", "d", "M"+num(a.x)+" "+num(a.y)+" L"+num(a.right())+" "+num(a.bottom())+
			" M"+num(a.right())+" "+num(a.y)+" L"+num(a.x)+" "+num(a.bottom()), "stroke", r.st.Stroke, "stroke-width", "1")
	}
	if rg.Kind == "divider" {
		return // a rule: too thin for a label or a name
	}
	name := ""
	if showName {
		name = rg.Name
	}
	label := rg.Label
	if label == "" {
		label = rg.Name
	}
	switch rg.Kind {
	case "spacer":
		label = "" // empty space: only its name shows
	case "disclosure":
		label = "▾ " + label
	}
	baseline := a.y + a.h/2 + r.st.LabelSize/3
	if isCaptioned(rg) && !compact {
		baseline = a.y + r.st.Caption - 3
	}
	if compact {
		label = menuLabel(rg)
	}
	r.labels(ink, a, label, baseline, name, requires)
	if compact {
		return // a closed menu: its items are behind the button
	}
	r.contents(rg, lay, path)
}

// highlightAt outlines a, rg's box, when rg is the region highlighted, and
// notes the first such box for the badge.
func (r *renderer) highlightAt(rg *registry.Region, a rect, showName bool) {
	if !showName || r.highlight == "" || rg.Name != r.highlight {
		return
	}
	if r.badgeAt == nil {
		r.badgeAt = &a
	}
	r.el("rect", "class", "highlight", "x", num(a.x), "y", num(a.y), "width", num(a.w), "height", num(a.h),
		"rx", num(r.st.Radius), "fill", "none", "stroke", r.st.Outline, "stroke-width", "2")
}

// contents draws what is inside rg, drawn in a: its children, item or items.
func (r *renderer) contents(rg *registry.Region, a rect, path string) {
	kids := path + ".children"
	o := r.st.own(rg)
	in := o.inner(a)
	f := r.st.flowOf(rg)
	switch rg.Kind {
	case "column", "section", "sidebar", "disclosure", "popover", "card":
		r.stack(rg.Children, in, kids, 0, f)
	case "row", "bar", "footer":
		r.across(rg.Children, in, rg.Kind != "row", kids, f)
	case "split":
		boxes := r.across(rg.Children, in, false, kids, f)
		for i := 1; i < len(boxes); i++ {
			x := (boxes[i-1].right() + boxes[i].x) / 2
			r.el("path", "class", "splitter", "d", "M"+num(x)+" "+num(in.y)+" V"+num(in.bottom()), "stroke", r.st.Stroke, "stroke-width", "1")
			r.el("rect", "class", "grip", "x", num(x-2), "y", num(in.y+in.h/2-8), "width", "4", "height", "16",
				"rx", "2", "fill", r.st.StrongFill, "stroke", r.st.Stroke, "stroke-width", "1")
		}
	case "grid", "wrap":
		y := in.y
		for _, l := range r.st.gridLines(rg, in.w) {
			// A wrap's lines are spread by justify; each cell sits in its line by align.
			shift, extra := 0.0, 0.0
			if last := l.cells[len(l.cells)-1]; rg.Kind == "wrap" {
				used := last.x + last.w - float64(len(l.cells)-1)*o.Gap
				start, step := spread(f.justify, in.w, used, o.Gap, len(l.cells))
				shift, extra = start, step-o.Gap
			}
			for j, c := range l.cells {
				cy, ch := y, l.h
				if rg.Kind == "wrap" && f.align != "" && f.align != "stretch" {
					cy, ch = place(f.align, y, l.h, r.st.natural(rg.Children[c.i], c.w))
				}
				r.region(rg.Children[c.i], rect{in.x + shift + c.x + float64(j)*extra, cy, c.w, ch}, true, fmt.Sprintf("%s[%d]", kids, c.i))
			}
			y += l.h + o.Gap
		}
	case "freeform":
		r.freeform(rg, in, kids)
	case "scroll":
		r.scroll(rg, in, kids, o.Gap)
	case "carousel":
		r.carousel(rg, in, kids, o.Gap)
	case "overlay":
		if len(rg.Children) == 0 {
			return
		}
		r.region(rg.Children[0], in, true, kids+"[0]")
		over := rect{in.x + o.Pad, 0, math.Max(in.w-2*o.Pad, 0), 0}
		y := in.bottom() - o.Pad - r.st.naturalStack(rg.Children[1:], over.w, o.Gap)
		for i, c := range rg.Children[1:] {
			h := r.st.natural(c, over.w)
			r.region(c, rect{over.x, y, over.w, h}, true, fmt.Sprintf("%s[%d]", kids, i+1))
			y += h + o.Gap
		}
	case "tab-group":
		r.tabGroup(rg, in, kids, o.Gap)
	case "accordion":
		if len(rg.Children) == 0 {
			return
		}
		h := r.st.natural(rg.Children[0], in.w)
		r.region(rg.Children[0], rect{in.x, in.y, in.w, h}, true, kids+"[0]")
		y := in.y + h + o.Gap
		for i, c := range rg.Children[1:] {
			r.collapsed(c, rect{in.x, y, in.w, stripH}, fmt.Sprintf("%s[%d]", kids, i+1), "▸ ")
			y += stripH + o.Gap
		}
	case "list":
		if rg.Item != nil {
			h := r.st.natural(rg.Item, in.w)
			for i := range 3 {
				if i == 1 {
					r.repeat++
				}
				r.region(rg.Item, rect{in.x, in.y + float64(i)*(h+r.st.Gap), in.w, h}, i == 0, path+".item")
			}
			r.repeat-- // the copies after the first
		}
	case "tabs", "menu":
		n := float64(len(rg.Items))
		w := math.Max((in.w-r.st.Gap*(n-1))/n, 0)
		for i, it := range rg.Items {
			r.item(it, rect{in.x + float64(i)*(w+r.st.Gap), in.y, w, in.h})
		}
	case "nav":
		for i, it := range rg.Items {
			r.item(it, rect{in.x, in.y + float64(i)*(navItemH+r.st.Gap), in.w, navItemH})
		}
	}
}

// freeformPlace is where a freeform's child c sits in a freeform whose
// inside starts at (x, y) and is w wide: at its position, as wide as its
// width or, without one, as its content (naturalWidth) in the room right of
// it, and as tall as its height or its natural height.
func (st Style) freeformPlace(c *registry.Region, x, y, w float64) rect {
	p := c.Position
	cw := float64(p.Width)
	if p.Width == 0 {
		cw = st.naturalWidth(c, math.Max(w-float64(p.X), 0))
	}
	ch := float64(p.Height)
	if p.Height == 0 {
		ch = st.natural(c, cw)
	}
	return rect{x + float64(p.X), y + float64(p.Y), cw, ch}
}

// freeformHeight is how tall a freeform's inside, w wide, must be to hold
// its children: its positioned ones where they say, and those without a
// position stacked at its top.
func (st Style) freeformHeight(rg *registry.Region, w float64) float64 {
	gap := st.own(rg).Gap
	h, y := 0.0, 0.0
	for _, c := range rg.Children {
		if c.Position != nil {
			h = math.Max(h, st.freeformPlace(c, 0, 0, w).bottom())
			continue
		}
		y += st.natural(c, w)
		h = math.Max(h, y)
		y += gap
	}
	if len(rg.Children) == 0 {
		return math.Max(st.minHeight()-st.Caption-st.Pad, 0)
	}
	return h
}

// freeform draws a freeform's children in a, clipped to it: each child with
// a position where it says, in the order written, so a later one is drawn
// over an earlier one; a child without one is stacked at the top, as in a
// column.
func (r *renderer) freeform(rg *registry.Region, a rect, path string) {
	gap := r.st.own(rg).Gap
	r.within(a, func() {
		y := a.y
		for i, c := range rg.Children {
			at := fmt.Sprintf("%s[%d]", path, i)
			if c.Position != nil {
				r.region(c, r.st.freeformPlace(c, a.x, a.y, a.w), true, at)
				continue
			}
			h := r.st.natural(c, a.w)
			r.region(c, rect{a.x, y, a.w, h}, true, at)
			y += h + gap
		}
	})
}

// scroll draws a scroll area's children in a at their natural heights,
// clipped to it, and a scroll bar whose thumb is the share of them shown.
func (r *renderer) scroll(rg *registry.Region, a rect, path string, gap float64) {
	content := r.st.naturalStack(rg.Children, a.w, gap)
	r.within(a, func() {
		y := a.y
		for i, c := range rg.Children {
			h := r.st.natural(c, a.w)
			r.region(c, rect{a.x, y, a.w, h}, true, fmt.Sprintf("%s[%d]", path, i))
			y += h + gap
		}
	})
	if a.h <= 0 {
		return
	}
	thumb := a.h
	if content > a.h {
		thumb = math.Max(a.h*a.h/content, 12)
	}
	x := a.right() - 4
	r.el("rect", "class", "scrollbar", "x", num(x), "y", num(a.y), "width", "3", "height", num(a.h), "rx", "1.5",
		"fill", r.st.Fill, "stroke", "none")
	r.el("rect", "class", "thumb", "x", num(x), "y", num(a.y), "width", "3", "height", num(thumb), "rx", "1.5",
		"fill", r.st.Stroke, "stroke", "none")
}

// carousel draws a carousel's children side by side in a as slides, the
// next one peeking in past the clipped edge, and a page dot per slide below
// them, the first filled.
func (r *renderer) carousel(rg *registry.Region, a rect, path string, gap float64) {
	n := len(rg.Children)
	slides := rect{a.x, a.y, a.w, math.Max(a.h-dotsH, 0)}
	r.within(slides, func() {
		x := a.x
		for i, c := range rg.Children {
			w := slideWidth(c, a.w, n)
			r.region(c, rect{x, slides.y, w, slides.h}, true, fmt.Sprintf("%s[%d]", path, i))
			x += w + gap
		}
	})
	cy := slides.bottom() + dotsH/2
	for i := range n {
		cx := a.x + a.w/2 + (float64(i)-float64(n-1)/2)*10
		fill := "none"
		if i == 0 {
			fill = r.st.Stroke
		}
		r.el("circle", "class", "dot", "cx", num(cx), "cy", num(cy), "r", "3", "fill", fill, "stroke", r.st.Stroke, "stroke-width", "1")
	}
}

// tabGroup draws a tab-group: a strip with a tab per child, the first
// selected, and the first child below it as the open panel. Each other
// child is drawn as its tab, which is its box.
func (r *renderer) tabGroup(rg *registry.Region, a rect, path string, gap float64) {
	n := len(rg.Children)
	if n == 0 {
		return
	}
	w := math.Min(math.Max((a.w-gap*float64(n-1))/float64(n), 0), 160)
	first := rg.Children[0]
	label := first.Label
	if label == "" {
		label = first.Name
	}
	tab := rect{a.x, a.y, w, stripH}
	if r.visible(tab) {
		f, edge, ink := r.st.Fill, r.st.Stroke, r.st.inks()
		if r.st.Finished {
			f, edge = r.st.CurrentFill, r.st.Outline
		}
		ink.weight = "600"
		r.box("tab", tab, f, edge, first.Status == registry.Proposed)
		r.labels(ink, tab, label, tab.y+tab.h/2+r.st.LabelSize/3, "", "")
	}
	for i, c := range rg.Children[1:] {
		r.collapsed(c, rect{a.x + float64(i+1)*(w+gap), a.y, w, stripH}, fmt.Sprintf("%s[%d]", path, i+1), "")
	}
	panel := rect{a.x, a.y + stripH + gap, a.w, math.Max(a.h-stripH-gap, 0)}
	r.region(first, panel, true, path+"[0]")
}

// collapsed draws rg closed, as one strip in a with marker before its label:
// an accordion's closed section or a tab-group's unselected tab. Its
// contents are not drawn; a is its box.
func (r *renderer) collapsed(rg *registry.Region, a rect, path, marker string) {
	cut, ok := r.shown(a)
	if !ok {
		return
	}
	if r.repeat == 0 {
		r.rects[path] = cut
	}
	label := rg.Label
	if label == "" {
		label = rg.Name
	}
	paint := r.st.PaintForCollapsedRegion()
	r.box("region", a, paint.Fill, paint.Stroke, rg.Status == registry.Proposed)
	r.highlightAt(rg, a, true)
	r.labels(inks{label: paint.Label, name: paint.Name}, a, marker+label, a.y+a.h/2+r.st.LabelSize/3, rg.Name, rg.Requires)
}

// within draws draw clipped to a, inside the clip already in force. What it
// clips is the region's own design, such as a scroll area's hidden rows,
// so it does not mark the frame as overflowing.
func (r *renderer) within(a rect, draw func()) {
	clip := a
	if r.clipping {
		right, bottom := math.Min(a.right(), r.clip.right()), math.Min(a.bottom(), r.clip.bottom())
		clip = rect{a.x, a.y, math.Max(right-a.x, 0), math.Max(bottom-a.y, 0)}
	}
	r.clips++
	id := "sb-clip-" + strconv.Itoa(r.clips)
	r.b.WriteString(`<defs><clipPath id="` + id + `">`)
	r.open("rect", "x", num(clip.x), "y", num(clip.y), "width", num(clip.w), "height", num(clip.h))
	r.b.WriteString("/></clipPath></defs>\n<g clip-path=\"url(#" + id + ")\">\n")
	wasClipping, was, overflow, cutting := r.clipping, r.clip, r.overflow, r.cutting
	r.clipping, r.clip, r.cutting = true, clip, true
	draw()
	r.clipping, r.clip, r.overflow, r.cutting = wasClipping, was, overflow, cutting
	r.b.WriteString("</g>\n")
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

// labels draws a box's label at baseline, in ink, truncated to the box, or
// to the room the region name and capability leave when it is level with
// them; those sit right-aligned along its top.
func (r *renderer) labels(ink inks, a rect, label string, baseline float64, name, requires string) {
	isLevel := baseline-r.st.LabelSize < a.y+r.st.NameSize+3
	name = r.nameShown(a, label, name, requires, isLevel)
	right := a.right() - 6
	capRight := right // the capability's right edge, left of the name
	if name != "" {
		capRight -= textWidth(name, r.st.NameSize) + 6
	}
	room := a.w - 14
	if isLevel {
		room -= right - capRight
		if requires != "" {
			room -= textWidth(requires, r.st.NameSize) + 18
		}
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

// nameShown is name, or "" when a's box is too narrow for it: a name wider
// than the box would run over its neighbours, and a name level with the label
// that leaves it no room would hide what the region is. A name is drawn whole
// or not at all, never truncated, so what shows can be searched for.
func (r *renderer) nameShown(a rect, label, name, requires string, isLevel bool) string {
	if name == "" {
		return ""
	}
	nameW := textWidth(name, r.st.NameSize) + 6
	if nameW > a.w-12 {
		return ""
	}
	if !isLevel {
		return name
	}
	room := a.w - 14
	if requires != "" {
		room -= textWidth(requires, r.st.NameSize) + 18
	}
	if truncate(label, room-nameW, r.st.LabelSize) == "" && truncate(label, room, r.st.LabelSize) != "" {
		return ""
	}
	return name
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
