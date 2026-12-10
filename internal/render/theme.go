// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package render

import (
	"errors"
	"fmt"
	"maps"
	"math"
	"strconv"

	"github.com/c65llc/starboard/internal/config"
	"github.com/c65llc/starboard/internal/design"
)

// The reasons ForDesign gives for drawing neutral.
var (
	// ErrNoDesign: the project links no design system.
	ErrNoDesign = errors.New("no design system linked")
	// ErrNoContract: the linked design system has no usable token contract.
	ErrNoContract = errors.New("the design system has no usable token contract")
)

// ForDesign is the style for design system d, whose parsed token contract is
// c (nil when it cannot be used), in the chosen modes, with d's role tokens.
// It is the one place the CLI and core turn a design system into a style, so
// the two cannot drift; each applies its own policy to the error.
//
// It returns the neutral style and ErrNoDesign when d is nil, or ErrNoContract
// when c is nil. When a chosen mode is one c lacks, it returns a
// *design.ModeError with the style that mode's base gives, which is what an
// app's stale choice draws; a caller that must refuse it, as the CLI's --mode
// does, uses only the error.
func ForDesign(d *config.Design, c *design.Contract, modes map[string]string) (Style, error) {
	if d == nil {
		return NeutralStyle(), ErrNoDesign
	}
	if c == nil {
		return NeutralStyle(), ErrNoContract
	}
	th, _ := design.Resolve(c, d.Tokens, modes) // a role it cannot give stays neutral; lint says why
	st := FromTheme(th)
	st.Scoped = &Scoper{tokens: maps.Clone(d.Tokens), contract: c, modes: maps.Clone(modes)}
	return st, design.CheckModes(c, modes)
}

// Scoper restyles a region that has a style: it resolves the project's role
// tokens with the region's (and its ancestors') style laid over them, in
// the same contract and modes as the style it belongs to. A style with no
// Scoper (the neutral style, or one made by FromTheme alone) ignores
// region styles.
type Scoper struct {
	tokens   map[string]string
	contract *design.Contract
	modes    map[string]string
}

// For returns the style the roles over give, painted as Restyle paints:
// over maps a style role to a token name and wins over the project's own
// role tokens. A token the contract lacks leaves that role as the project
// has it; lint's style-token-missing says why.
func (s *Scoper) For(over map[string]string) Style {
	roles := maps.Clone(s.tokens)
	if roles == nil {
		roles = map[string]string{}
	}
	for role, name := range over {
		if _, ok := s.contract.Tokens[name]; ok {
			roles[role] = name
		}
	}
	th, _ := design.Resolve(s.contract, roles, s.modes)
	return FromTheme(th)
}

// Restyle is base painted in paint: the colours, fonts and region radius
// come from paint, and every size that lays a wireframe out (gaps, padding,
// the caption strip, font sizes, the dialog radius) stays base's, so a
// styled region takes exactly the room an unstyled one does.
func Restyle(base, paint Style) Style {
	out := paint
	out.Gap, out.Pad, out.Caption = base.Gap, base.Pad, base.Caption
	out.LabelSize, out.NameSize, out.DialogR = base.LabelSize, base.NameSize, base.DialogR
	out.Scoped = base.Scoped
	return out
}

// The shares a theme derives its other colours and sizes from.
const (
	fillShare       = 0.08 // a region's fill: the surface this far toward the text
	strongShare     = 0.22 // a window button's fill, and a primary action's without an accent
	chromeShare     = 0.12 // a bar's, tabs' and nav's fill: the surface this far toward the accent
	actionNameAlpha = 0.8  // a primary action's name is its label colour at this opacity
	currentShare    = 0.2  // the current tabs or nav entry: the surface this far toward the accent
	mediaShare      = 0.35 // a media's or map's fill: the surface this far toward the border
	nameOpacity     = 0.7  // a name is the text colour at this opacity
	nameToLabel     = 0.75 // a name's font size, as a share of a label's
	captionExtra    = 4    // the caption strip is the label size plus this
	dialogRadiusMul = 3    // a dialog's corner radius, in region radii
	dialogRadiusMax = 32   // a dialog's corner radius never exceeds this
	minNameSize     = 6    // a name is never smaller than this
)

// FromTheme is the style for a design system's theme t. A field of t left at
// its zero value keeps the neutral value, and so does whatever is derived
// from it alone; a spacing or radius token that is 0 is applied as 0
// (t.ZeroSpacing, t.ZeroRadius).
//
// What the roles do not cover is derived from them: a region's fill is the
// surface mixed 8% toward the text, a window button's 22%, a name is the text
// at 0.7 opacity, and the highlight and badge are the accent. The accent also
// fills a primary action (its label in whichever of the surface, the text,
// black and white clears 4.5:1 on it, its name that at 0.8 opacity), outlines
// an action (whose label is the accent too when that clears 4.5:1 on the
// surface), tints the chrome (bars, tabs and navs) 12% from the surface, and
// the current tabs or nav entry 20%, outlined in the accent; without an
// accent those are drawn as in the neutral style. A theme with any colour
// also draws the finishes (Style.Finished): cards and fields on the
// surface, media and maps 35% toward the border, text and headers with no
// box, centred action labels. The gap is the
// spacing and the padding half of it, rounded; the caption strip is the text
// size plus 4, a name 0.75 of it, rounded, and a dialog's corner radius three
// region radii. The scrim, the badge's size and the monospace font of names
// stay neutral.
//
// Lengths are clamped as design.Resolve clamps them (spacing 0 to 48, radius 0
// to 24, text size 8 to 32), and the derived sizes are kept sane: a name is at
// least 6 px and a dialog's corner radius at most 32. The caption strip is
// always the label size plus 4, so it holds a label and a name.
func FromTheme(t design.Theme) Style {
	st := NeutralStyle()
	if t.Surface != "" {
		st.Surface = t.Surface
	}
	if t.Text != "" {
		st.LabelFill = t.Text
		st.NameFill = withOpacity(t.Text, nameOpacity)
	}
	if t.Border != "" {
		st.Stroke = t.Border
	}
	if t.Accent != "" {
		st.Outline = t.Accent
	}
	if t.Surface != "" || t.Text != "" {
		st.Fill = mixed(st.Surface, st.LabelFill, fillShare, st.Fill)
		st.StrongFill = mixed(st.Surface, st.LabelFill, strongShare, st.StrongFill)
	}
	// Without an accent, a primary action, an action and the chrome are
	// drawn as the neutral style draws them, in the theme's other colours.
	st.ActionFill, st.ActionStroke, st.ActionEdge, st.ChromeFill = st.StrongFill, st.Stroke, st.Stroke, st.Fill
	st.ActionInk, st.ActionName = st.LabelFill, st.NameFill
	st.ActionText, st.CardFill, st.MediaFill, st.CurrentFill = st.LabelFill, st.Fill, st.Fill, st.Fill
	if t.Surface != "" || t.Text != "" || t.Border != "" || t.Accent != "" {
		st.Finished = true
		st.CardFill = st.Surface
		st.MediaFill = mixed(st.Surface, st.Stroke, mediaShare, st.Fill)
		st.CurrentFill = st.Surface
	}
	if t.Accent != "" {
		st.ActionFill, st.ActionStroke, st.ActionEdge = t.Accent, t.Accent, t.Accent
		st.ActionInk = inkOn(st, t.Accent)
		st.ActionName = withOpacity(st.ActionInk, actionNameAlpha)
		st.ChromeFill = mixed(st.Surface, t.Accent, chromeShare, st.Fill)
		st.CurrentFill = mixed(st.Surface, t.Accent, currentShare, st.Fill)
		if c, err := design.Contrast(t.Accent, st.Surface); err == nil && c >= minBadgeContrast {
			st.ActionText = t.Accent
		}
	}
	if t.Spacing > 0 || t.ZeroSpacing {
		st.Gap = math.Min(math.Max(t.Spacing, 0), 48)
		st.Pad = math.Round(st.Gap / 2)
	}
	if t.Radius > 0 || t.ZeroRadius {
		st.Radius = math.Min(math.Max(t.Radius, 0), 24)
		st.DialogR = math.Min(dialogRadiusMul*st.Radius, dialogRadiusMax)
	}
	if t.TextSize > 0 {
		st.LabelSize = math.Min(math.Max(t.TextSize, 8), 32)
		st.NameSize = math.Max(math.Round(nameToLabel*st.LabelSize), minNameSize)
		st.Caption = st.LabelSize + captionExtra
	}
	if t.Font != "" {
		st.LabelFont = t.Font
	}
	return st
}

// mixed is a mixed t of the way toward b, or keep when the mix fails.
func mixed(a, b string, t float64, keep string) string {
	if m, err := design.Mix(a, b, t); err == nil {
		return m
	}
	return keep
}

// withOpacity is the colour hex with its opacity multiplied by f.
func withOpacity(hex string, f float64) string {
	alpha := 255.0
	if len(hex) == 9 {
		n, err := strconv.ParseUint(hex[7:], 16, 8)
		if err != nil {
			return hex
		}
		alpha = float64(n)
	}
	if len(hex) < 7 {
		return hex
	}
	return fmt.Sprintf("%s%02x", hex[:7], int(math.Round(alpha*f)))
}

// minBadgeContrast is the contrast the badge's number needs on the badge:
// WCAG's 4.5:1 for normal text, since the number is 11 px.
const minBadgeContrast = 4.5

// badgeInk is the colour of the badge's number on the badge, which is filled
// with the accent (st.Outline): the surface, as the neutral style draws it,
// when it clears minBadgeContrast, else the text colour, else whichever of
// black and white contrasts more (one always clears 4.5:1). A colour that
// cannot be read keeps the surface.
func badgeInk(st Style) string { return inkOn(st, st.Outline) }

// inkOn is the colour text on bg is drawn in: st's surface when it clears
// minBadgeContrast on bg, else its text colour, else whichever of black and
// white contrasts more (one always clears 4.5:1). A bg that cannot be read
// keeps the surface.
func inkOn(st Style, bg string) string {
	for _, ink := range []string{st.Surface, st.LabelFill} {
		if c, err := design.Contrast(ink, bg); err == nil && c >= minBadgeContrast {
			return ink
		}
	}
	white, err := design.Contrast("#FFFFFF", bg)
	if err != nil {
		return st.Surface
	}
	black, _ := design.Contrast("#000000", bg) // bg parsed above
	if black > white {
		return "#000000"
	}
	return "#FFFFFF"
}
