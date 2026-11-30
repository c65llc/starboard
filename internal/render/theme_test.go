// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package render

import (
	"os"
	"path"
	"regexp"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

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

// TestNeutralStyleIsToday: with NeutralStyle every existing golden is
// unchanged. It compares and never rewrites, so -update cannot hide a change.
func TestNeutralStyleIsToday(t *testing.T) {
	for _, f := range fixtures {
		want, err := os.ReadFile(path.Join("testdata", f.name+".svg"))
		require.NoError(t, err)
		assert.Equal(t, string(want), string(Wireframe(f.screen, f.ff, formFactor(t, f.ff), NeutralStyle)), f.name)
	}
	want, err := os.ReadFile("testdata/tab-phone-highlight-add-activity.svg")
	require.NoError(t, err)
	got := WireframeHighlighted(timeline("tab"), "phone", formFactor(t, "phone"), "add-activity", 3, NeutralStyle)
	assert.Equal(t, string(want), string(got))
}

// neutralColours are every colour NeutralStyle draws with, in lower case.
func neutralColours() []string {
	st := NeutralStyle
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
			neutral := Wireframe(s, "phone", ff, NeutralStyle)
			assert.Equal(t, classes(neutral), classes(got))
			_, _, nb := WireframeBoxes(s, "phone", ff, NeutralStyle)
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
	assert.Contains(t, d, `fill="`+NeutralStyle.ScrimFill+`" fill-opacity="0.4"`)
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
	assert.Equal(t, NeutralStyle, FromTheme(design.Theme{}))

	// A colour alone changes its own role and what derives from it.
	st := FromTheme(design.Theme{Accent: "#112233"})
	want := NeutralStyle
	want.Outline = "#112233"
	assert.Equal(t, want, st)

	st = FromTheme(design.Theme{Border: "#445566"})
	want = NeutralStyle
	want.Stroke = "#445566"
	assert.Equal(t, want, st)

	st = FromTheme(design.Theme{Font: "Inter, sans-serif"})
	want = NeutralStyle
	want.LabelFont = "Inter, sans-serif"
	assert.Equal(t, want, st)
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
	assert.Equal(t, NeutralStyle.NameFont, st.NameFont)
	assert.Equal(t, NeutralStyle.ScrimFill, st.ScrimFill)

	// Neutral is what those derivations give at the neutral inputs.
	n := FromTheme(design.Theme{Spacing: 8, Radius: 4, TextSize: 12})
	assert.Equal(t, NeutralStyle, n)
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
