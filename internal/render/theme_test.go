// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package render

import (
	"bytes"
	"encoding/xml"
	"fmt"
	"io"
	"os"
	"path"
	"regexp"
	"strconv"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/c65llc/starboard/internal/config"
	"github.com/c65llc/starboard/internal/design"
	"github.com/c65llc/starboard/internal/registry"
)

// fixtureTheme is the design package's fixture contract resolved at modes.
func fixtureTheme(t testing.TB, modes map[string]string) design.Theme {
	t.Helper()
	data, err := os.ReadFile("../design/testdata/design-system/generated/json/tokens.json")
	require.NoError(t, err)
	c, err := design.Parse(data)
	require.NoError(t, err)
	th, problems := design.Resolve(c, nil, modes)
	require.Empty(t, problems)
	return th
}

// TestNeutralStyleIsToday: with NeutralStyle() every existing golden is
// unchanged. It compares and never rewrites, so -update cannot hide a change.
func TestNeutralStyleIsToday(t *testing.T) {
	for _, f := range fixtures {
		want, err := os.ReadFile(path.Join("testdata", f.name+".svg"))
		require.NoError(t, err)
		assert.Equal(t, string(want), string(Wireframe(f.screen, f.ff, formFactor(t, f.ff), NeutralStyle())), f.name)
	}
	want, err := os.ReadFile("testdata/tab-phone-highlight-add-activity.svg")
	require.NoError(t, err)
	got := WireframeHighlighted(timeline("tab"), "phone", formFactor(t, "phone"), "add-activity", 3, NeutralStyle())
	assert.Equal(t, string(want), string(got))
}

// neutralColours are every colour NeutralStyle() draws with, in lower case.
func neutralColours() []string {
	st := NeutralStyle()
	var out []string
	for _, c := range []string{st.Surface, st.Fill, st.StrongFill, st.Stroke, st.NameFill, st.LabelFill, st.ScrimFill, st.Outline} {
		out = append(out, strings.ToLower(c))
	}
	return out
}

var classRe = regexp.MustCompile(`class="([^"]*)"`)

func classes(svg []byte) []string {
	var out []string
	for _, m := range classRe.FindAllStringSubmatch(string(svg), -1) {
		out = append(out, m[1])
	}
	return out
}

func TestThemedGolden(t *testing.T) {
	ff := formFactor(t, "phone")
	for _, c := range []struct {
		name  string
		modes map[string]string
	}{
		{"themed-tab-phone-light", nil},
		{"themed-tab-phone-dark-compact", map[string]string{"appearance": "dark", "density": "compact"}},
	} {
		t.Run(c.name, func(t *testing.T) {
			th := fixtureTheme(t, c.modes)
			s := timeline("tab")
			got := Wireframe(s, "phone", ff, FromTheme(th))
			assertWellFormed(t, got)
			svg := string(got)

			// The page and the frame's panel are the surface.
			assert.Contains(t, svg, `<rect class="card" x="0" y="0" width="`+num(float64(ff.Width+2*margin))+`" height="`+num(float64(ff.Height+2*margin))+`" fill="`+th.Surface+`"/>`)
			// Nothing of the neutral palette is left.
			lower := strings.ToLower(svg)
			for _, n := range neutralColours() {
				assert.NotContains(t, lower, n, "neutral colour %s", n)
			}
			assert.Contains(t, svg, `stroke="`+th.Border+`"`)
			assert.Contains(t, svg, `fill="`+th.Text+`"`)
			assert.Contains(t, svg, `font-family="Inter, &#39;Helvetica Neue&#39;, sans-serif"`)

			// The shapes are the neutral render's: the same elements in the
			// same order, and every region at the same path.
			neutral := Wireframe(s, "phone", ff, NeutralStyle())
			assert.Equal(t, classes(neutral), classes(got))
			_, _, nb := WireframeBoxes(s, "phone", ff, NeutralStyle())
			_, _, tb := WireframeBoxes(s, "phone", ff, FromTheme(th))
			require.Len(t, tb, len(nb))
			for i := range nb {
				assert.Equal(t, nb[i].Path, tb[i].Path)
				assert.Equal(t, nb[i].Axis, tb[i].Axis)
				assert.Equal(t, nb[i].Shown, tb[i].Shown, nb[i].Path)
			}
			// A name and a label are drawn for every region, as in the neutral one.
			assert.Equal(t, nameTexts(t, neutral), nameTexts(t, got))
			golden(t, c.name, got) // last: a golden is written only for a render that passed
		})
	}
}

func TestThemedFramesAndHighlight(t *testing.T) {
	th := fixtureTheme(t, nil)
	st := FromTheme(th)
	ff := formFactor(t, "phone")
	got := string(WireframeHighlighted(timeline("tab"), "phone", ff, "add-activity", 3, st))
	assert.Contains(t, got, `stroke="`+th.Accent+`" stroke-width="2"`)
	assert.Contains(t, got, `fill="`+th.Accent+`"/>`) // the badge
	assert.NotContains(t, strings.ToLower(got), "#0b6b4e")
	// Stroke widths, the frame's outline and the scrim's opacity stay.
	frame := `<rect class="frame" x="24" y="24" width="390" height="844" rx="28" fill="none" stroke="` + th.Border + `" stroke-width="2"/>`
	assert.Contains(t, got, frame)
	d := string(Wireframe(dialogScreen(), "phone", ff, st))
	assert.Contains(t, d, `fill="`+NeutralStyle().ScrimFill+`" fill-opacity="0.4"`)
	assert.Contains(t, d, `class="panel"`)
	assert.Contains(t, d, `stroke="`+th.Border+`" stroke-width="2"`)
}

func TestThemeKeepsBoxesInRoot(t *testing.T) {
	st := FromTheme(design.Theme{TextSize: 20, Spacing: 16}) // 1.25rem and 1rem
	assert.InDelta(t, 20, st.LabelSize, 0)
	assert.InDelta(t, 16, st.Gap, 0)
	const e = 0.01
	for _, f := range fixtures {
		_, root, got := WireframeBoxes(f.screen, f.ff, formFactor(t, f.ff), st)
		assert.True(t, root.Shown, f.name)
		for _, b := range got {
			if !b.Shown {
				continue
			}
			assert.GreaterOrEqual(t, b.X, root.X-e, f.name+" "+b.Path)
			assert.GreaterOrEqual(t, b.Y, root.Y-e, f.name+" "+b.Path)
			assert.LessOrEqual(t, b.X+b.W, root.X+root.W+e, f.name+" "+b.Path)
			assert.LessOrEqual(t, b.Y+b.H, root.Y+root.H+e, f.name+" "+b.Path)
		}
		svg, _, _ := WireframeBoxes(f.screen, f.ff, formFactor(t, f.ff), st)
		assertWellFormed(t, svg)
	}
}

func TestFromThemeKeepsWhatIsEmpty(t *testing.T) {
	assert.Equal(t, NeutralStyle(), FromTheme(design.Theme{}))

	// A colour alone changes its own role, what derives from it, and turns
	// the finishes on.
	st := FromTheme(design.Theme{Accent: "#112233"})
	want := NeutralStyle()
	want.Outline = "#112233"
	want.ActionFill, want.ActionStroke, want.ActionEdge, want.ActionText = "#112233", "#112233", "#112233", "#112233"
	want.ActionInk, want.ActionName = "#FFFFFF", "#FFFFFFcc" // the surface clears 4.5:1 on it
	want.ChromeFill = mixed("#FFFFFF", "#112233", chromeShare, "")
	want.CurrentFill = mixed("#FFFFFF", "#112233", currentShare, "")
	want.CardFill = "#FFFFFF"
	want.MediaFill = mixed("#FFFFFF", want.Stroke, mediaShare, "")
	want.Finished = true
	assert.Equal(t, want, st)

	st = FromTheme(design.Theme{Border: "#445566"})
	want = NeutralStyle()
	want.Stroke, want.ActionStroke, want.ActionEdge = "#445566", "#445566", "#445566"
	want.CardFill = "#FFFFFF"
	want.MediaFill = mixed("#FFFFFF", "#445566", mediaShare, "")
	want.CurrentFill = "#FFFFFF"
	want.Finished = true
	assert.Equal(t, want, st)

	// A font alone is no colour: no finishes.
	st = FromTheme(design.Theme{Font: "Inter, sans-serif"})
	want = NeutralStyle()
	want.LabelFont = "Inter, sans-serif"
	assert.Equal(t, want, st)
}

// TestThemedFinishes: a theme draws what the grey box leaves out, without
// adding, dropping or moving an element (TestThemedGolden checks that).
func TestThemedFinishes(t *testing.T) {
	th := fixtureTheme(t, nil) // its sizes; these colours
	th.Surface, th.Text, th.Border, th.Accent = "#fffaf0", "#102030", "#88bbcc", "#0b4f8a"
	st := FromTheme(th)
	svg := string(Wireframe(timeline("tab"), "phone", formFactor(t, "phone"), st))
	rectOf := func(x, y string) string {
		m := regexp.MustCompile(`<rect class="[a-z]+" x="` + x + `" y="` + y + `"[^>]*>`).FindString(svg)
		require.NotEmpty(t, m, "no rect at %s,%s", x, y)
		return m
	}
	textAfter := func(rect string) string {
		i := strings.Index(svg, rect) + len(rect)
		return svg[i : i+strings.Index(svg[i:], "</text>")]
	}

	// The primary action is the accent, its label the surface, centred when it fits.
	add := rectOf(`38`, `740`)
	assert.Contains(t, add, `fill="#0b4f8a" stroke="#0b4f8a"`)
	assert.Contains(t, textAfter(add), `fill="#fffaf0">Add activity`)
	// An action is outlined in the accent, on the surface, its label the accent (it clears 4.5:1).
	info := rectOf(`223`, `56`)
	assert.Contains(t, info, `fill="#fffaf0" stroke="#0b4f8a"`)
	assert.Contains(t, textAfter(info), `text-anchor="middle"`)
	assert.Contains(t, textAfter(info), `fill="#0b4f8a">Info`)
	// The chrome is tinted toward the accent.
	assert.Contains(t, rectOf(`38`, `38`), `fill="`+st.ChromeFill+`"`)
	assert.NotEqual(t, st.Fill, st.ChromeFill)
	// Text and a header have no box; the header is semibold.
	assert.Contains(t, rectOf(`42`, `56`), `fill="none" stroke="none"`)
	day := rectOf(`38`, `96`)
	assert.Contains(t, day, `fill="none" stroke="none"`)
	assert.Contains(t, textAfter(day), `font-weight="600"`)
	// A card is on the surface.
	assert.Contains(t, rectOf(`42`, `162`), `fill="#fffaf0"`)
	// The tab that leads here is the current one; the others are not.
	assert.Contains(t, rectOf(`42`, `814`), `fill="`+st.CurrentFill+`" stroke="#0b4f8a"`)
	assert.Contains(t, rectOf(`162.5`, `814`), `fill="`+st.Fill+`" stroke="#88bbcc"`)
	// A proposed tab keeps its dashes.
	assert.Contains(t, rectOf(`283.5`, `814`), `stroke-dasharray`)
}

// A proposed text region keeps a dashed outline, though text has no box.
func TestFinishedProposedTextKeepsOutline(t *testing.T) {
	note := leaf("note", "text", "Coming soon")
	note.Status = registry.Proposed
	s := &registry.Screen{ID: "x.y", Title: "Y", Layout: []*registry.Region{note}}
	svg := string(Wireframe(s, "phone", formFactor(t, "phone"), FromTheme(design.Theme{Border: "#445566"})))
	assert.Contains(t, svg, `fill="none" stroke="#445566" stroke-width="1" stroke-dasharray`)
}

// The action's label keeps the text colour when the accent is too light for the surface.
func TestActionTextNeedsContrast(t *testing.T) {
	st := FromTheme(design.Theme{Surface: "#ffffff", Text: "#111111", Accent: "#f2c14e"})
	assert.Equal(t, "#111111", st.ActionText)
	assert.Equal(t, "#111111", st.ActionInk) // dark text on the light accent
}

func TestFromThemeDerivations(t *testing.T) {
	st := FromTheme(design.Theme{
		Surface: "#ffffff", Text: "#000000", Border: "#cccccc", Accent: "#336699",
		Spacing: 10, Radius: 6, TextSize: 15, Font: "Inter",
	})
	assert.Equal(t, "#ffffff", st.Surface)
	assert.Equal(t, "#000000", st.LabelFill)
	assert.Equal(t, "#000000b2", st.NameFill[:7]+"b2", "text at 0.7 opacity")
	assert.Equal(t, "#000000", st.NameFill[:7])
	assert.Len(t, st.NameFill, 9)
	assert.Equal(t, "#cccccc", st.Stroke)
	assert.Equal(t, "#336699", st.Outline)
	mix8, err := design.Mix("#ffffff", "#000000", 0.08)
	require.NoError(t, err)
	mix22, err := design.Mix("#ffffff", "#000000", 0.22)
	require.NoError(t, err)
	assert.Equal(t, mix8, st.Fill)
	assert.Equal(t, mix22, st.StrongFill)
	assert.InDelta(t, 10, st.Gap, 0)
	assert.InDelta(t, 5, st.Pad, 0)
	assert.InDelta(t, 6, st.Radius, 0)
	assert.InDelta(t, 18, st.DialogR, 0)
	assert.InDelta(t, 15, st.LabelSize, 0)
	assert.InDelta(t, 11, st.NameSize, 0) // round(0.75 * 15) = round(11.25)
	assert.InDelta(t, 19, st.Caption, 0)
	assert.Equal(t, "Inter", st.LabelFont)
	assert.Equal(t, NeutralStyle().NameFont, st.NameFont)
	assert.Equal(t, NeutralStyle().ScrimFill, st.ScrimFill)

	// Neutral is what those derivations give at the neutral inputs.
	n := FromTheme(design.Theme{Spacing: 8, Radius: 4, TextSize: 12})
	assert.Equal(t, NeutralStyle(), n)
}

func TestFromThemeClamps(t *testing.T) {
	st := FromTheme(design.Theme{Spacing: 200, Radius: 99, TextSize: 99})
	assert.InDelta(t, 48, st.Gap, 0)
	assert.InDelta(t, 24, st.Radius, 0)
	assert.InDelta(t, 32, st.LabelSize, 0)
	assert.InDelta(t, 32, st.DialogR, 0, "three radii, capped")
	assert.GreaterOrEqual(t, st.Caption, st.LabelSize)
	st = FromTheme(design.Theme{TextSize: 1})
	assert.InDelta(t, 8, st.LabelSize, 0)
	assert.GreaterOrEqual(t, st.NameSize, float64(minNameSize))
	assert.GreaterOrEqual(t, st.Caption, st.LabelSize)
}

func TestThemedFontIsEscaped(t *testing.T) {
	st := FromTheme(design.Theme{Font: `Inter" onload="x, <b>`})
	got := string(Wireframe(timeline("tab"), "phone", formFactor(t, "phone"), st))
	assertWellFormed(t, []byte(got))
	assert.NotContains(t, got, `onload="x`)
	assert.Contains(t, got, "&#34; onload=&#34;x, &lt;b&gt;")
}

func dialogScreen() *registry.Screen {
	for _, f := range fixtures {
		if f.name == "dialog-phone" {
			return f.screen
		}
	}
	panic("no dialog fixture")
}

// numericAttrs are the attributes that must never be negative.
var numericAttrs = map[string]bool{"width": true, "height": true, "r": true, "rx": true, "ry": true}

func assertNoNegativeSizes(t *testing.T, svg []byte, label string) {
	t.Helper()
	d := xml.NewDecoder(bytes.NewReader(svg))
	for {
		tok, err := d.Token()
		if err == io.EOF {
			return
		}
		require.NoError(t, err, label)
		e, ok := tok.(xml.StartElement)
		if !ok {
			continue
		}
		for _, a := range e.Attr {
			if !numericAttrs[a.Name.Local] {
				continue
			}
			v, err := strconv.ParseFloat(a.Value, 64)
			require.NoError(t, err, "%s <%s %s=%q>", label, e.Name.Local, a.Name.Local, a.Value)
			assert.GreaterOrEqual(t, v, 0.0, "%s <%s %s=%q>", label, e.Name.Local, a.Name.Local, a.Value)
		}
	}
}

// Themed text and spacing anywhere in the clamp ranges give a valid SVG: no
// negative width, height or radius, and every box inside the root.
func TestThemeExtremesStayValid(t *testing.T) {
	const e = 0.01
	for _, size := range []float64{8, 32} {
		for _, spacing := range []float64{0, 48} {
			for _, radius := range []float64{0, 24} {
				st := FromTheme(design.Theme{
					TextSize: size, Spacing: spacing, Radius: radius,
					ZeroSpacing: spacing == 0, ZeroRadius: radius == 0,
				})
				for _, f := range fixtures {
					label := fmt.Sprintf("%s text %v spacing %v radius %v", f.name, size, spacing, radius)
					ff := formFactor(t, f.ff)
					svg, root, boxes := WireframeBoxes(f.screen, f.ff, ff, st)
					assertWellFormed(t, svg)
					assertNoNegativeSizes(t, svg, label)
					for _, b := range boxes {
						assert.GreaterOrEqual(t, b.W, 0.0, label+" "+b.Path)
						assert.GreaterOrEqual(t, b.H, 0.0, label+" "+b.Path)
						if !b.Shown {
							continue
						}
						assert.GreaterOrEqual(t, b.X, root.X-e, label+" "+b.Path)
						assert.GreaterOrEqual(t, b.Y, root.Y-e, label+" "+b.Path)
						assert.LessOrEqual(t, b.X+b.W, root.X+root.W+e, label+" "+b.Path)
						assert.LessOrEqual(t, b.Y+b.H, root.Y+root.H+e, label+" "+b.Path)
					}
				}
			}
		}
	}
}

// A theme that only recolours changes no size: every box is the neutral one.
func TestColourOnlyThemeKeepsEveryBox(t *testing.T) {
	st := FromTheme(design.Theme{Surface: "#101820", Text: "#f0f0f0", Border: "#445566", Accent: "#33aa88", Font: "Inter"})
	for _, f := range fixtures {
		ff := formFactor(t, f.ff)
		_, nr, nb := WireframeBoxes(f.screen, f.ff, ff, NeutralStyle())
		_, tr, tb := WireframeBoxes(f.screen, f.ff, ff, st)
		assert.Equal(t, nr, tr, f.name)
		assert.Equal(t, nb, tb, f.name)
	}
}

func TestNeutralStyleIsACopy(t *testing.T) {
	s := NeutralStyle()
	s.Gap, s.Surface = 99, "#000000"
	assert.Equal(t, NeutralStyle(), NeutralStyle())
	assert.InDelta(t, 8, NeutralStyle().Gap, 0)
	assert.Equal(t, "#FFFFFF", NeutralStyle().Surface)
}

func TestZeroSpacingAndRadiusApply(t *testing.T) {
	st := FromTheme(design.Theme{Spacing: 0, ZeroSpacing: true, Radius: 0, ZeroRadius: true})
	assert.Zero(t, st.Gap)
	assert.Zero(t, st.Pad)
	assert.Zero(t, st.Radius)
	assert.Zero(t, st.DialogR)
	// Unset stays neutral.
	assert.Equal(t, NeutralStyle(), FromTheme(design.Theme{}))

	svg := string(Wireframe(timeline("tab"), "phone", formFactor(t, "phone"), st))
	assert.NotContains(t, svg, `rx="4"`)
	assert.Contains(t, svg, `class="region" x="`)
	assert.Contains(t, svg, `rx="0"`)
	_, _, boxes := WireframeBoxes(timeline("tab"), "phone", formFactor(t, "phone"), st)
	// Siblings touch: nothing separates the pinned bar from the next region.
	byPath := map[string]Box{}
	for _, b := range boxes {
		byPath[b.Path] = b
	}
	bar, next := byPath["layout[0]"], byPath["layout[1]"]
	assert.InDelta(t, bar.Y+bar.H, next.Y, 0.01)
}

// fixtureContract is the design package's fixture contract.
func fixtureContract(t testing.TB) *design.Contract {
	t.Helper()
	data, err := os.ReadFile("../design/testdata/design-system/generated/json/tokens.json")
	require.NoError(t, err)
	c, err := design.Parse(data)
	require.NoError(t, err)
	return c
}

// ForDesign is the one place the CLI and core turn a linked design system
// and chosen modes into a style (#48): what it cannot use it reports, and
// it still answers what a lenient caller draws.
func TestForDesign(t *testing.T) {
	c := fixtureContract(t)
	d := &config.Design{Path: "brand"}

	st, err := ForDesign(nil, c, nil)
	require.ErrorIs(t, err, ErrNoDesign)
	assert.Equal(t, NeutralStyle(), st)

	st, err = ForDesign(d, nil, map[string]string{"appearance": "dark"})
	require.ErrorIs(t, err, ErrNoContract)
	assert.Equal(t, NeutralStyle(), st)

	dark := map[string]string{"appearance": "dark"}
	st, err = ForDesign(d, c, dark)
	require.NoError(t, err)
	require.NotNil(t, st.Scoped, "a style for a design restyles regions with a style")
	st.Scoped = nil
	assert.Equal(t, FromTheme(fixtureTheme(t, dark)), st)

	// A mode the contract lacks is reported, and the style takes its base.
	var me *design.ModeError
	st, err = ForDesign(d, c, map[string]string{"appearance": "sepia"})
	require.ErrorAs(t, err, &me)
	assert.Equal(t, "appearance", me.Axis)
	st.Scoped = nil
	assert.Equal(t, FromTheme(fixtureTheme(t, nil)), st)

	// The project's own role tokens are read.
	d.Tokens = map[string]string{"accent": "ink"}
	st, err = ForDesign(d, c, nil)
	require.NoError(t, err)
	th := fixtureTheme(t, nil)
	assert.Equal(t, th.Text, st.Outline)
}

// badgeNumberFill is the fill of the badge's number in svg.
func badgeNumberFill(t *testing.T, svg string) string {
	t.Helper()
	m := regexp.MustCompile(`<text class="badge" [^>]*fill="([^"]+)"`).FindStringSubmatch(svg)
	require.NotNil(t, m, "a badge number")
	return m[1]
}

// The badge's number clears 4.5:1 on the accent fill whatever the theme
// (#43): the surface when it contrasts enough, else the text colour, else
// black or white.
func TestBadgeNumberContrast(t *testing.T) {
	ff := formFactor(t, "phone")
	for name, c := range map[string]struct {
		theme design.Theme
		want  string
	}{
		"neutral keeps the surface":       {design.Theme{}, "#FFFFFF"},
		"a dark accent keeps the surface": {design.Theme{Surface: "#fcfcfc", Text: "#1a1a1a", Accent: "#0b4f8a"}, "#fcfcfc"},
		"a light accent takes the text":   {design.Theme{Surface: "#fcfcfc", Text: "#1a1a1a", Accent: "#f2c14e"}, "#1a1a1a"},
		"neither: black":                  {design.Theme{Surface: "#ffffff", Text: "#eeeeee", Accent: "#f2c14e"}, "#000000"},
		"neither: white":                  {design.Theme{Surface: "#202020", Text: "#303030", Accent: "#3050c0"}, "#FFFFFF"},
	} {
		st := FromTheme(c.theme)
		svg := string(WireframeHighlighted(timeline("tab"), "phone", ff, "add-activity", 3, st))
		got := badgeNumberFill(t, svg)
		assert.Equal(t, c.want, got, name)
		ratio, err := design.Contrast(got, st.Outline)
		require.NoError(t, err, name)
		assert.GreaterOrEqual(t, ratio, 4.5, name)
	}
	// The fixture's light theme has an amber accent the light surface cannot sit on.
	for _, modes := range []map[string]string{nil, {"appearance": "dark"}} {
		st := FromTheme(fixtureTheme(t, modes))
		got := badgeNumberFill(t, string(WireframeHighlighted(timeline("tab"), "phone", ff, "add-activity", 3, st)))
		ratio, err := design.Contrast(got, st.Outline)
		require.NoError(t, err)
		assert.GreaterOrEqual(t, ratio, 4.5, modes)
	}
	// A colour that cannot be read keeps the surface, as before.
	st := NeutralStyle()
	st.Outline = "accent"
	assert.Equal(t, st.Surface, badgeInk(st))
}

// A region's style restyles it and what it holds, in the design's modes,
// and changes no size: the boxes are where the unstyled wireframe has them.
func TestRegionStyle(t *testing.T) {
	reg, ds := registry.Parse([]byte(`screens:
  a.b:
    title: A
    area: a
    presentation: root
    layout:
      - region: plan
        kind: section
        style: {surface: ink, text: surface, border: accent, radius: gap-md, font: font-sans}
        children:
          - {region: name, kind: card, label: Plan, style: {surface: brand-red}}
          - {region: missing, kind: card, label: Other, style: {surface: no-such-token}}
      - {region: after, kind: card, label: After}
`))
	require.Empty(t, ds)
	s := reg.Screens["a.b"]
	ff := config.FormFactor{Width: 390, Height: 844}
	c := fixtureContract(t)
	st, err := ForDesign(&config.Design{Path: "brand"}, c, nil)
	require.NoError(t, err)
	th := fixtureTheme(t, nil)

	svg, _, styled := WireframeBoxes(s, "phone", ff, st)
	plain := st
	plain.Scoped = nil
	plainSVG, _, unstyled := WireframeBoxes(s, "phone", ff, plain)
	assert.Equal(t, unstyled, styled, "a style moves nothing")
	assert.NotEqual(t, string(plainSVG), string(svg))

	scoped := st.Scoped.For(map[string]string{"surface": "ink", "text": "surface"})
	assert.Equal(t, th.Text, scoped.Surface)
	assert.Equal(t, th.Surface, scoped.LabelFill)
	red := st.Scoped.For(map[string]string{"surface": "brand-red"})
	assert.Contains(t, string(svg), `fill="`+red.CardFill+`"`, "the inner card is on its own surface")
	assert.Contains(t, string(svg), `fill="`+scoped.LabelFill+`"`, "the section's text is its own")
	after := strings.Count(string(svg), `fill="`+st.CardFill+`"`)
	assert.GreaterOrEqual(t, after, 1, "a region after the styled one is back in the project's style")

	// A token the contract lacks keeps the project's role.
	assert.Equal(t, st.Surface, st.Scoped.For(map[string]string{"surface": "no-such-token"}).Surface)

	// Restyle keeps the base's sizes and its Scoper.
	big := st
	big.Gap, big.Pad, big.Caption, big.LabelSize, big.NameSize, big.DialogR = 20, 10, 30, 20, 15, 40
	r := Restyle(big, red)
	assert.Equal(t, []float64{20, 10, 30, 20, 15, 40}, []float64{r.Gap, r.Pad, r.Caption, r.LabelSize, r.NameSize, r.DialogR})
	assert.Equal(t, red.CardFill, r.CardFill)
	assert.Same(t, big.Scoped, r.Scoped)

	// The neutral style ignores styles.
	neutralSVG := Wireframe(s, "phone", ff, NeutralStyle())
	assert.NotContains(t, string(neutralSVG), red.CardFill)
}

// A project with no role tokens of its own still restyles.
func TestScoperWithoutProjectTokens(t *testing.T) {
	st, err := ForDesign(&config.Design{Path: "brand"}, fixtureContract(t), nil)
	require.NoError(t, err)
	assert.NotEqual(t, st.Surface, st.Scoped.For(map[string]string{"surface": "ink"}).Surface)
}

// The layout containers draw in a theme's colours, light and dark, with the
// neutral render's shapes and boxes: nothing of the grey box is left.
func TestThemedContainers(t *testing.T) {
	for _, appearance := range []string{"light", "dark"} {
		th := fixtureTheme(t, map[string]string{"appearance": appearance})
		for part, ffName := range []string{"desktop", "tablet", "phone", "phone"} {
			name := "themed-containers-" + strconv.Itoa(part) + "-" + appearance
			t.Run(name, func(t *testing.T) {
				s, ff := containers(part), formFactor(t, ffName)
				got := Wireframe(s, ffName, ff, FromTheme(th))
				assertWellFormed(t, got)
				assertNoNegativeSizes(t, got, name)
				lower := strings.ToLower(string(got))
				for _, n := range neutralColours() {
					assert.NotContains(t, lower, n, "neutral colour %s", n)
				}
				neutral := Wireframe(s, ffName, ff, NeutralStyle())
				assert.Equal(t, classes(neutral), classes(got))
				_, _, nb := WireframeBoxes(s, ffName, ff, NeutralStyle())
				_, _, tb := WireframeBoxes(s, ffName, ff, FromTheme(th))
				require.Len(t, tb, len(nb))
				for i := range nb {
					assert.Equal(t, nb[i].Path, tb[i].Path)
					assert.Equal(t, nb[i].Axis, tb[i].Axis)
				}
				golden(t, name, got)
			})
		}
	}
}
