// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package design

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestColorHexOKLCH(t *testing.T) {
	for name, tc := range map[string]struct {
		comps []float64
		want  string
	}{
		"white":      {[]float64{1, 0, 0}, "#ffffff"},
		"black":      {[]float64{0, 0, 0}, "#000000"},
		"grey":       {[]float64{0.99, 0, 0}, "#fcfcfc"},
		"amber":      {[]float64{0.63, 0.13, 75}, "#b67c0d"},
		"amber dark": {[]float64{0.78, 0.12, 75}, "#e4ac59"},
	} {
		t.Run(name, func(t *testing.T) {
			got, err := ColorHex("oklch", tc.comps, 1)
			require.NoError(t, err)
			assert.Equal(t, tc.want, got)
		})
	}
}

func TestColorHexRedWithinOne(t *testing.T) {
	got, err := ColorHex("oklch", []float64{0.628, 0.258, 29.23}, 1)
	require.NoError(t, err)
	r, g, b := channels(t, got)
	assert.InDelta(t, 255, r, 1)
	assert.InDelta(t, 0, g, 1)
	assert.InDelta(t, 0, b, 1)
}

func TestColorHexClipsOutOfGamut(t *testing.T) {
	got, err := ColorHex("oklch", []float64{0.7, 0.4, 150}, 1)
	require.NoError(t, err)
	assert.Equal(t, "#00d600", got, "each channel clips on its own")
	got, err = ColorHex("srgb", []float64{1.5, -0.2, 0.5}, 1)
	require.NoError(t, err)
	assert.Equal(t, "#ff0080", got)
}

func TestColorHexSRGB(t *testing.T) {
	got, err := ColorHex("srgb", []float64{1, 0, 0}, 1)
	require.NoError(t, err)
	assert.Equal(t, "#ff0000", got)
}

func TestColorHexAlpha(t *testing.T) {
	got, err := ColorHex("srgb", []float64{1, 0, 0}, 0.5)
	require.NoError(t, err)
	assert.Equal(t, "#ff000080", got)
	got, err = ColorHex("srgb", []float64{1, 0, 0}, 0)
	require.NoError(t, err)
	assert.Equal(t, "#ff000000", got)
	got, err = ColorHex("srgb", []float64{1, 0, 0}, 1)
	require.NoError(t, err)
	assert.Equal(t, "#ff0000", got, "opaque has no alpha suffix")
}

func TestColorHexErrors(t *testing.T) {
	_, err := ColorHex("display-p3", []float64{1, 0, 0}, 1)
	require.Error(t, err)
	assert.Contains(t, err.Error(), "display-p3")
	_, err = ColorHex("oklch", []float64{1, 0}, 1)
	assert.Error(t, err, "three components are required")
	_, err = ColorHex("srgb", []float64{1, 0, 0}, 2)
	assert.Error(t, err, "alpha is 0 to 1")
}

func TestMix(t *testing.T) {
	got, err := Mix("#ffffff", "#000000", 0)
	require.NoError(t, err)
	assert.Equal(t, "#ffffff", got)
	got, err = Mix("#ffffff", "#000000", 1)
	require.NoError(t, err)
	assert.Equal(t, "#000000", got)
	// Halfway in OKLab is darker than the sRGB midpoint #808080: it is
	// perceptual, not a straight average of the bytes.
	got, err = Mix("#ffffff", "#000000", 0.5)
	require.NoError(t, err)
	assert.Equal(t, "#636363", got)
	_, err = Mix("white", "#000000", 0.5)
	assert.Error(t, err)
}

func channels(t *testing.T, hex string) (r, g, b float64) {
	t.Helper()
	require.Len(t, hex, 7)
	var v [3]int
	for i := range v {
		for _, c := range hex[1+2*i : 3+2*i] {
			v[i] = v[i]*16 + hexVal(c)
		}
	}
	return float64(v[0]), float64(v[1]), float64(v[2])
}

func hexVal(c rune) int {
	if c >= 'a' {
		return int(c-'a') + 10
	}
	return int(c - '0')
}

func TestMixRejectsBadHex(t *testing.T) {
	for _, bad := range []string{"#fff", "000000", "#gg0000", "#ffffffzz", "#ffffff8"} {
		_, err := Mix("#ffffff", bad, 0.5)
		assert.Error(t, err, bad)
		_, err = Mix(bad, "#ffffff", 0.5)
		assert.Error(t, err, bad)
	}
}

func TestMixAlpha(t *testing.T) {
	got, err := Mix("#ffffff80", "#000000", 0)
	require.NoError(t, err)
	assert.Equal(t, "#ffffff80", got, "an 8-digit colour keeps its alpha")
	got, err = Mix("#ffffff80", "#000000", 1)
	require.NoError(t, err)
	assert.Equal(t, "#000000", got)
	got, err = Mix("#ffffff00", "#000000", 0.5)
	require.NoError(t, err)
	assert.Equal(t, "#63636380", got, "alpha is interpolated linearly, the colour in OKLab")
}

func TestContrast(t *testing.T) {
	for name, tc := range map[string]struct {
		a, b string
		want float64
	}{
		"black on white":   {"#000000", "#ffffff", 21},
		"same":             {"#777777", "#777777", 1},
		"order is ignored": {"#ffffff", "#000000", 21},
		"neutral badge":    {"#FFFFFF", "#0B6B4E", 6.51},
		"alpha is ignored": {"#00000080", "#ffffff", 21},
	} {
		got, err := Contrast(tc.a, tc.b)
		require.NoError(t, err, name)
		assert.InDelta(t, tc.want, got, 0.01, name)
	}
	_, err := Contrast("red", "#ffffff")
	require.Error(t, err)
	_, err = Contrast("#ffffff", "#fff")
	require.Error(t, err)
}
