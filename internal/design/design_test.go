// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package design

import (
	"encoding/json"
	"io/fs"
	"os"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/c65llc/starboard/internal/config"
)

// project is a project folder with the fixture design system under brand/.
// A non-empty airframe replaces the fixture's airframe.yaml.
func project(t *testing.T, airframe string) fs.FS {
	t.Helper()
	read := func(name string) []byte {
		data, err := os.ReadFile(name) //nolint:gosec // G304: a fixture in this package
		require.NoError(t, err)
		return data
	}
	if airframe == "" {
		airframe = string(read("testdata/airframe.yaml"))
	}
	return fstest.MapFS{
		"brand/airframe.yaml":                            {Data: []byte(airframe)},
		"brand/design-system/generated/json/tokens.json": {Data: read("testdata/design-system/generated/json/tokens.json")},
	}
}

func fixture(t *testing.T) *Contract {
	t.Helper()
	data, err := fs.ReadFile(project(t, ""), "brand/design-system/generated/json/tokens.json")
	require.NoError(t, err)
	c, err := Parse(data)
	require.NoError(t, err)
	return c
}

func TestLocateDefault(t *testing.T) {
	got, err := Locate(project(t, ""), config.Design{Path: "brand"})
	require.NoError(t, err)
	assert.Equal(t, "brand/design-system/generated/json/tokens.json", got)
}

func TestLocateFirstJSONPlatformInFileOrder(t *testing.T) {
	af := "version: 1\ncontent: ds\nplatforms:\n  web: {emit: css}\n  b: {emit: [css, json]}\n  a: {emit: [json], out: {json: other.json}}\n"
	got, err := Locate(project(t, af), config.Design{Path: "brand"})
	require.NoError(t, err)
	assert.Equal(t, "brand/ds/generated/json/tokens.json", got, "b comes before a in the file")
}

func TestLocateOut(t *testing.T) {
	af := "version: 1\ncontent: design-system\nplatforms:\n  json: {emit: [json], out: {json: build/t.json}}\n"
	got, err := Locate(project(t, af), config.Design{Path: "brand"})
	require.NoError(t, err)
	assert.Equal(t, "brand/build/t.json", got)
}

func TestLocateScalarOutOnSingleFormatPlatform(t *testing.T) {
	for _, emit := range []string{"json", "[json]"} {
		af := "version: 1\ncontent: ds\nplatforms:\n  json: {emit: " + emit + ", out: build/t.json}\n"
		got, err := Locate(project(t, af), config.Design{Path: "brand"})
		require.NoError(t, err)
		assert.Equal(t, "brand/build/t.json", got, emit)
	}
}

func TestLocateScalarOutOnMultiFormatPlatformIsNoOverride(t *testing.T) {
	af := "version: 1\ncontent: ds\nplatforms:\n  all: {emit: [css, json], out: build}\n"
	got, err := Locate(project(t, af), config.Design{Path: "brand"})
	require.NoError(t, err)
	assert.Equal(t, "brand/ds/generated/json/tokens.json", got)
}

func TestLocateScalarOutEscapeRefused(t *testing.T) {
	af := "version: 1\ncontent: ds\nplatforms:\n  json: {emit: json, out: ../../x.json}\n"
	_, err := Locate(project(t, af), config.Design{Path: "brand"})
	assert.Error(t, err)
}

func TestLocateNoJSON(t *testing.T) {
	af := "version: 1\ncontent: design-system\nplatforms:\n  web: {emit: css}\n"
	_, err := Locate(project(t, af), config.Design{Path: "brand"})
	require.Error(t, err)
	assert.Contains(t, err.Error(), "no platform emits json")
}

func TestLocateContractKey(t *testing.T) {
	// No airframe.yaml exists at all: the key skips it.
	got, err := Locate(fstest.MapFS{}, config.Design{Path: "brand", Contract: "out/t.json"})
	require.NoError(t, err)
	assert.Equal(t, "brand/out/t.json", got)
}

func TestLocateMissingAirframeYAML(t *testing.T) {
	_, err := Locate(fstest.MapFS{}, config.Design{Path: "brand"})
	require.Error(t, err)
	assert.Contains(t, err.Error(), "airframe.yaml")
}

func TestLocateRefusesEscape(t *testing.T) {
	af := "version: 1\ncontent: ds\nplatforms:\n  json: {emit: [json], out: {json: ../../x.json}}\n"
	_, err := Locate(project(t, af), config.Design{Path: "brand"})
	require.Error(t, err)
	assert.Contains(t, err.Error(), "outside")
}

func TestParseVersion(t *testing.T) {
	_, err := Parse([]byte(`{"version": 2, "modes": {}, "tokens": {}}`))
	require.Error(t, err)
	assert.Contains(t, err.Error(), "version 2")
	_, err = Parse([]byte(`{"modes": {}, "tokens": {}}`))
	require.Error(t, err)
	_, err = Parse([]byte(`not json`))
	require.Error(t, err)
}

func TestParseAxesKeepFileOrder(t *testing.T) {
	c := fixture(t)
	assert.Equal(t, []Axis{
		{Name: "appearance", Values: []string{"light", "dark"}, Base: "light"},
		{Name: "density", Values: []string{"compact", "standard", "relaxed"}, Base: "standard"},
	}, c.Axes)
	c, err := Parse([]byte(`{"version":1,"modes":{"z":{"values":["a"],"base":"a"},"a":{"values":["b"],"base":"b"}},"tokens":{}}`))
	require.NoError(t, err)
	assert.Equal(t, []string{"z", "a"}, []string{c.Axes[0].Name, c.Axes[1].Name})
}

func TestAxisJSONTags(t *testing.T) {
	data, err := json.Marshal(Axis{Name: "appearance", Values: []string{"light"}, Base: "light"})
	require.NoError(t, err)
	assert.JSONEq(t, `{"name":"appearance","values":["light"],"base":"light"}`, string(data))
}

func TestRolesCoverEveryDefault(t *testing.T) {
	c := fixture(t)
	require.Len(t, Roles, 8)
	for _, r := range Roles {
		assert.Contains(t, c.Tokens, r.Default, "the fixture holds the default token of role %s", r.Name)
	}
}

func TestResolveBase(t *testing.T) {
	th, ps := Resolve(fixture(t), nil, nil)
	assert.Empty(t, ps)
	assert.Equal(t, Theme{
		Surface: "#fcfcfc", Text: "#161616", Border: "#cecece", Accent: "#b67c0d",
		Spacing: 8, Radius: 4, TextSize: 14, Font: "Inter, 'Helvetica Neue', sans-serif",
	}, th)
}

func TestResolveModes(t *testing.T) {
	th, ps := Resolve(fixture(t), nil, map[string]string{"appearance": "dark"})
	assert.Empty(t, ps)
	assert.Equal(t, "#121212", th.Surface)
	assert.Equal(t, "#eeeeee", th.Text)
	assert.Equal(t, "#3a3a3a", th.Border)
	assert.Equal(t, "#e4ac59", th.Accent)
	assert.EqualValues(t, 8, th.Spacing, "density stays at its base")

	th, _ = Resolve(fixture(t), nil, map[string]string{"density": "relaxed"})
	assert.EqualValues(t, 12, th.Spacing)
	assert.EqualValues(t, 15, th.TextSize)
	assert.Equal(t, "#fcfcfc", th.Surface, "appearance stays at its base")
}

func TestResolveMostPairsWins(t *testing.T) {
	th, _ := Resolve(fixture(t), nil, map[string]string{"appearance": "dark", "density": "compact"})
	assert.Equal(t, "#d48e00", th.Accent, "appearance:dark+density:compact beats appearance:dark")
	th, _ = Resolve(fixture(t), nil, map[string]string{"appearance": "light", "density": "compact"})
	assert.Equal(t, "#b07100", th.Accent, "density:compact alone")
	th, _ = Resolve(fixture(t), nil, map[string]string{"appearance": "dark", "density": "standard"})
	assert.Equal(t, "#e4ac59", th.Accent, "appearance:dark alone")
}

func TestResolveUnknownModeFallsToBase(t *testing.T) {
	th, ps := Resolve(fixture(t), nil, map[string]string{"appearance": "sepia", "contrast": "high"})
	assert.Empty(t, ps)
	assert.Equal(t, "#fcfcfc", th.Surface)
}

func TestResolveExplicitTokens(t *testing.T) {
	th, ps := Resolve(fixture(t), map[string]string{"accent": "brand-red", "spacing": "gap-md"}, nil)
	assert.Empty(t, ps)
	assert.Equal(t, "#ff0000", th.Accent)
	assert.EqualValues(t, 16, th.Spacing)
}

func TestResolveAlphaColor(t *testing.T) {
	th, ps := Resolve(fixture(t), map[string]string{"accent": "accent-glow"}, nil)
	assert.Empty(t, ps)
	assert.Equal(t, "#b67c0d80", th.Accent)
}

func TestResolveFallback(t *testing.T) {
	c := fixture(t)
	delete(c.Tokens, "ink")
	delete(c.Tokens, "text-sm")
	th, ps := Resolve(c, nil, nil)
	assert.Empty(t, ps, "a missing default token keeps neutral silently")
	assert.Empty(t, th.Text)
	assert.Zero(t, th.TextSize)
	assert.Equal(t, "#fcfcfc", th.Surface, "the other roles still resolve")

	th, ps = Resolve(c, map[string]string{"text": "ink-nope"}, nil)
	require.Len(t, ps, 1)
	assert.Equal(t, Problem{Role: "text", Token: "ink-nope", Kind: "missing", Explicit: true, Message: ps[0].Message}, ps[0])
	assert.Contains(t, ps[0].Message, "ink-nope")
	assert.Empty(t, th.Text)

	th, ps = Resolve(fixture(t), map[string]string{"spacing": "accent"}, nil)
	require.Len(t, ps, 1)
	assert.Equal(t, "spacing", ps[0].Role)
	assert.Equal(t, "accent", ps[0].Token)
	assert.Equal(t, "invalid", ps[0].Kind)
	assert.True(t, ps[0].Explicit)
	assert.Zero(t, th.Spacing)
}

func TestResolveWrongTypeAtDefaultIsInvalidNotExplicit(t *testing.T) {
	c := fixture(t)
	c.Tokens["gap-sm"] = c.Tokens["accent"]
	_, ps := Resolve(c, nil, nil)
	require.Len(t, ps, 1)
	assert.Equal(t, "invalid", ps[0].Kind)
	assert.False(t, ps[0].Explicit)
}

// resolveOne resolves a one-token contract as the given role.
func resolveOne(t *testing.T, role, typ, value string) (Theme, []Problem) {
	t.Helper()
	c, err := Parse([]byte(`{"version":1,"modes":{},"tokens":{"x":{"type":"` + typ + `","value":` + value + `}}}`))
	require.NoError(t, err)
	return Resolve(c, map[string]string{role: "x"}, nil)
}

func TestResolveUnits(t *testing.T) {
	th, ps := resolveOne(t, "spacing", "dimension", `{"value": 0.5, "unit": "rem"}`)
	assert.Empty(t, ps)
	assert.EqualValues(t, 8, th.Spacing, "rem is 16px")

	th, ps = resolveOne(t, "spacing", "dimension", `{"value": 10, "unit": "vh"}`)
	require.Len(t, ps, 1)
	assert.Equal(t, "invalid", ps[0].Kind)
	assert.Contains(t, ps[0].Message, "vh")
	assert.Zero(t, th.Spacing)

	_, ps = resolveOne(t, "radius", "dimension", `{"value": 2, "unit": "em"}`)
	require.Len(t, ps, 1)
	assert.Equal(t, "invalid", ps[0].Kind)
}

func TestResolveClamps(t *testing.T) {
	for _, tc := range []struct {
		role   string
		value  string
		pick   func(Theme) float64
		expect float64
	}{
		{"spacing", `{"value": 100, "unit": "px"}`, func(t Theme) float64 { return t.Spacing }, 48},
		{"spacing", `{"value": -4, "unit": "px"}`, func(t Theme) float64 { return t.Spacing }, 0},
		{"radius", `{"value": 99, "unit": "px"}`, func(t Theme) float64 { return t.Radius }, 24},
		{"text-size", `{"value": 4, "unit": "px"}`, func(t Theme) float64 { return t.TextSize }, 8},
		{"text-size", `{"value": 3, "unit": "rem"}`, func(t Theme) float64 { return t.TextSize }, 32},
	} {
		th, ps := resolveOne(t, tc.role, "dimension", tc.value)
		assert.Empty(t, ps, "%s %s", tc.role, tc.value)
		assert.Equal(t, tc.expect, tc.pick(th), "%s %s", tc.role, tc.value)
	}
}

func TestResolveUnsupportedColorSpace(t *testing.T) {
	th, ps := resolveOne(t, "accent", "color", `{"colorSpace": "display-p3", "components": [1, 0, 0]}`)
	require.Len(t, ps, 1)
	assert.Equal(t, "invalid", ps[0].Kind)
	assert.Contains(t, ps[0].Message, "display-p3")
	assert.Empty(t, th.Accent)
}

func TestResolveFontFamily(t *testing.T) {
	for name, tc := range map[string]struct{ value, want string }{
		"plain":      {`["Inter", "sans-serif"]`, "Inter, sans-serif"},
		"spaces":     {`["Helvetica Neue", "system-ui"]`, "'Helvetica Neue', system-ui"},
		"single str": {`"Inter"`, "Inter"},
	} {
		t.Run(name, func(t *testing.T) {
			th, ps := resolveOne(t, "font", "fontFamily", tc.value)
			assert.Empty(t, ps)
			assert.Equal(t, tc.want, th.Font)
		})
	}
	for _, bad := range []string{`[]`, `[1]`, `["a'b"]`, `["a;b"]`, `{}`} {
		th, ps := resolveOne(t, "font", "fontFamily", bad)
		require.Len(t, ps, 1, bad)
		assert.Equal(t, "invalid", ps[0].Kind)
		assert.Empty(t, th.Font)
	}
}

func TestResolveNilContract(t *testing.T) {
	th, ps := Resolve(nil, map[string]string{"accent": "x"}, nil)
	assert.Equal(t, Theme{}, th)
	assert.Empty(t, ps)
}

func TestProblemMessagesNameTheRole(t *testing.T) {
	_, ps := Resolve(fixture(t), map[string]string{"border": "nope"}, nil)
	require.Len(t, ps, 1)
	assert.True(t, strings.Contains(ps[0].Message, "border"), ps[0].Message)
}

func TestLocateDefaultContentAndEmitShapes(t *testing.T) {
	af := "version: 1\nplatforms:\n  a: {emit: {json: x}}\n  b: {}\n  c: {emit: [json]}\n"
	got, err := Locate(project(t, af), config.Design{Path: "brand"})
	require.NoError(t, err)
	assert.Equal(t, "brand/design-system/generated/json/tokens.json", got, "content defaults to design-system")
}

func TestLocateBadYAML(t *testing.T) {
	_, err := Locate(project(t, "platforms: [unclosed\n"), config.Design{Path: "brand"})
	require.Error(t, err)
	assert.Contains(t, err.Error(), "not valid YAML")
}

func TestLocateRefusesAbsoluteContract(t *testing.T) {
	_, err := Locate(fstest.MapFS{}, config.Design{Path: "brand", Contract: "/etc/t.json"})
	assert.Error(t, err)
}

func TestParseAxesErrors(t *testing.T) {
	for name, modes := range map[string]string{
		"not an object": `[]`,
		"bad axis":      `{"a": 3}`,
		"truncated":     `{"a": {"values": ["x"], "base": "x"}, `,
	} {
		_, err := Parse([]byte(`{"version":1,"modes":` + modes + `,"tokens":{}}`))
		assert.Error(t, err, name)
	}
	c, err := Parse([]byte(`{"version":1,"tokens":{}}`))
	require.NoError(t, err)
	assert.Empty(t, c.Axes, "modes may be absent")
	c, err = Parse([]byte(`{"version":1,"modes":null,"tokens":{}}`))
	require.NoError(t, err)
	assert.Empty(t, c.Axes)
}

func TestResolveMalformedValues(t *testing.T) {
	for _, tc := range []struct{ role, typ, value string }{
		{"accent", "color", `"red"`},
		{"accent", "color", `{"colorSpace": "oklch", "components": [1, 0]}`},
		{"accent", "color", `{"colorSpace": "srgb", "components": [1, 0, 0], "alpha": 3}`},
		{"spacing", "dimension", `"8px"`},
		{"spacing", "dimension", `{"value": 8}`},
		{"font", "fontFamily", `[""]`},
		{"font", "fontFamily", `["a\nb"]`},
		{"font", "fontFamily", `3`},
	} {
		th, ps := resolveOne(t, tc.role, tc.typ, tc.value)
		require.Len(t, ps, 1, "%s %s", tc.role, tc.value)
		assert.Equal(t, "invalid", ps[0].Kind)
		assert.Equal(t, Theme{}, th)
	}
}

func TestResolveFontNeedingQuotes(t *testing.T) {
	th, ps := resolveOne(t, "font", "fontFamily", `["3270 Nerd", "Fira-Code"]`)
	assert.Empty(t, ps)
	assert.Equal(t, "'3270 Nerd', Fira-Code", th.Font)
}

func TestResolveTypelessToken(t *testing.T) {
	c, err := Parse([]byte(`{"version":1,"modes":{},"tokens":{"x":{"value":1}}}`))
	require.NoError(t, err)
	_, ps := Resolve(c, map[string]string{"spacing": "x"}, nil)
	require.Len(t, ps, 1)
	assert.Contains(t, ps[0].Message, "typeless")
}

func TestOpenReadsAsFarAsItCan(t *testing.T) {
	o := Open(project(t, ""), config.Design{Path: "brand"})
	assert.Equal(t, "brand/design-system/generated/json/tokens.json", o.File)
	assert.NotEmpty(t, o.Data)
	require.NotNil(t, o.Contract)
	assert.Len(t, o.Contract.Axes, 2)

	// Each failure stops at its step, keeping what came before.
	assert.Equal(t, Opened{}, Open(project(t, ""), config.Design{Path: "nowhere"}))
	assert.Equal(t, Opened{}, Open(project(t, ""), config.Design{Path: "../brand"}))
	assert.Equal(t, Opened{}, Open(project(t, ""), config.Design{Path: `brand\x`}))
	assert.Equal(t, Opened{}, Open(project(t, ""), config.Design{Path: "brand/airframe.yaml"}), "a file is not a folder")
	assert.Equal(t, Opened{}, Open(project(t, "version: 1\nplatforms:\n  web: {emit: css}\n"), config.Design{Path: "brand"}))

	fsys := project(t, "").(fstest.MapFS)
	delete(fsys, "brand/design-system/generated/json/tokens.json")
	o = Open(fsys, config.Design{Path: "brand"})
	assert.Equal(t, "brand/design-system/generated/json/tokens.json", o.File)
	assert.Nil(t, o.Data)
	assert.Nil(t, o.Contract)

	fsys["brand/design-system/generated/json/tokens.json"] = &fstest.MapFile{Data: []byte("{nope")}
	o = Open(fsys, config.Design{Path: "brand"})
	assert.Equal(t, []byte("{nope"), o.Data)
	assert.Nil(t, o.Contract)

	fsys["brand/design-system/generated/json/tokens.json"] = &fstest.MapFile{}
	o = Open(fsys, config.Design{Path: "brand"})
	assert.NotNil(t, o.Data, "an empty file was read")
	assert.Nil(t, o.Contract)
}

// A 0 token is set to 0, which is not the same as no token: the flags tell
// them apart, because Spacing and Radius are 0 in both.
func TestResolveZeroIsNotUnset(t *testing.T) {
	th, ps := resolveOne(t, "spacing", "dimension", `{"value": 0, "unit": "px"}`)
	assert.Empty(t, ps)
	assert.True(t, th.ZeroSpacing)
	assert.False(t, th.ZeroRadius)
	th, _ = resolveOne(t, "spacing", "dimension", `{"value": -4, "unit": "px"}`)
	assert.True(t, th.ZeroSpacing, "clamped to 0")
	th, _ = resolveOne(t, "spacing", "dimension", `{"value": 4, "unit": "px"}`)
	assert.False(t, th.ZeroSpacing)

	th, ps = resolveOne(t, "radius", "dimension", `{"value": 0, "unit": "rem"}`)
	assert.Empty(t, ps)
	assert.True(t, th.ZeroRadius)
	assert.False(t, th.ZeroSpacing)

	// No token for either: neither flag.
	th, _ = resolveOne(t, "accent", "color", `{"colorSpace":"srgb","components":[0,0,0]}`)
	assert.False(t, th.ZeroSpacing || th.ZeroRadius)
}

func TestCheckModes(t *testing.T) {
	c := fixture(t)
	require.NoError(t, CheckModes(c, nil))
	require.NoError(t, CheckModes(c, map[string]string{"appearance": "dark", "density": "compact"}))

	var me *ModeError
	err := CheckModes(c, map[string]string{"contrast": "high", "appearance": "sepia"})
	require.ErrorAs(t, err, &me)
	// Axes are checked in sorted order, so the answer never depends on map order.
	assert.Equal(t, &ModeError{Axis: "appearance", Value: "sepia", Choices: []string{"light", "dark"}}, me)
	assert.EqualError(t, err, "unknown value sepia for mode axis appearance")

	err = CheckModes(c, map[string]string{"contrast": "high"})
	require.ErrorAs(t, err, &me)
	assert.Equal(t, &ModeError{Axis: "contrast", Value: "high", UnknownAxis: true, Choices: []string{"appearance", "density"}}, me)
	assert.EqualError(t, err, "unknown mode axis contrast")

	err = CheckModes(&Contract{}, map[string]string{"appearance": "dark"})
	require.ErrorAs(t, err, &me)
	assert.True(t, me.UnknownAxis)
	assert.Empty(t, me.Choices)

	require.NoError(t, CheckModes(nil, nil))
}

func TestResolveModesReportsTheActualFallbackSelection(t *testing.T) {
	c := fixture(t)
	requested := map[string]string{"appearance": "dark", "density": "obsolete", "unknown": "other"}
	got := ResolveModes(c, requested)
	assert.Equal(t, map[string]string{"appearance": "dark", "density": "standard"}, got)
	got["appearance"] = "light"
	assert.Equal(t, "dark", requested["appearance"], "the result must not alias the request")
	assert.Empty(t, ResolveModes(nil, requested))
}
