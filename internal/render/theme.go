// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package render

import (
	"fmt"
	"math"
	"strconv"

	"github.com/c65llc/starboard/internal/design"
)

// The shares a theme derives its other colours and sizes from.
const (
	fillShare       = 0.08 // a region's fill: the surface this far toward the text
	strongShare     = 0.22 // a primary action's fill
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
// surface mixed 8% toward the text, a primary action's 22%, a name is the text
// at 0.7 opacity, and the highlight and badge are the accent. The gap is the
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
