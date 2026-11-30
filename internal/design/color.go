// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package design

import (
	"fmt"
	"math"
	"strconv"
)

// ColorHex converts a colour to sRGB hex. space is "oklch" or "srgb"; any
// other is an error. Each channel is clipped to the gamut on its own, and an
// alpha below 1 adds a two-digit suffix (#RRGGBBAA).
func ColorHex(space string, components []float64, alpha float64) (string, error) {
	if len(components) != 3 {
		return "", fmt.Errorf("a %s colour needs 3 components, not %d", space, len(components))
	}
	if math.IsNaN(alpha) || alpha < 0 || alpha > 1 {
		return "", fmt.Errorf("alpha %v is outside 0 to 1", alpha)
	}
	var rgb [3]float64
	switch space {
	case "oklch":
		h := components[2] * math.Pi / 180
		rgb = oklabToLinear(components[0], components[1]*math.Cos(h), components[1]*math.Sin(h))
		for i, v := range rgb {
			rgb[i] = encode(v)
		}
	case "srgb":
		copy(rgb[:], components)
	default:
		return "", fmt.Errorf("colour space %s is not supported; use oklch or srgb", space)
	}
	return hex(rgb, alpha), nil
}

// Mix returns the colour t of the way from a to b, mixed in OKLab. a and b
// are #RRGGBB or #RRGGBBAA; alpha, when either has it, is mixed linearly.
func Mix(a, b string, t float64) (string, error) {
	ca, aa, err := parseHex(a)
	if err != nil {
		return "", err
	}
	cb, ab, err := parseHex(b)
	if err != nil {
		return "", err
	}
	la, lb := linearToOKLab(ca), linearToOKLab(cb)
	var mixed [3]float64
	for i := range mixed {
		mixed[i] = la[i] + (lb[i]-la[i])*t
	}
	lin := oklabToLinear(mixed[0], mixed[1], mixed[2])
	for i, v := range lin {
		lin[i] = encode(v)
	}
	return hex(lin, aa+(ab-aa)*t), nil
}

// Contrast is the WCAG 2 contrast ratio of colours a and b, 1 to 21, in
// either order. They are #RRGGBB or #RRGGBBAA; alpha is ignored, so a
// translucent colour is judged as if opaque.
func Contrast(a, b string) (float64, error) {
	ca, _, err := parseHex(a)
	if err != nil {
		return 0, err
	}
	cb, _, err := parseHex(b)
	if err != nil {
		return 0, err
	}
	la, lb := luminance(ca), luminance(cb)
	return (math.Max(la, lb) + 0.05) / (math.Min(la, lb) + 0.05), nil
}

// luminance is WCAG's relative luminance of linear sRGB channels.
func luminance(c [3]float64) float64 {
	return 0.2126*c[0] + 0.7152*c[1] + 0.0722*c[2]
}

// hex writes gamma-encoded channels, each clipped to 0..1, as #RRGGBB, with
// an alpha suffix when alpha is below 1.
func hex(rgb [3]float64, alpha float64) string {
	out := "#"
	for _, v := range rgb {
		out += fmt.Sprintf("%02x", byteOf(v))
	}
	if alpha < 1 {
		out += fmt.Sprintf("%02x", byteOf(alpha))
	}
	return out
}

func byteOf(v float64) int {
	return int(math.Round(math.Min(1, math.Max(0, v)) * 255))
}

func parseHex(s string) (rgb [3]float64, alpha float64, err error) {
	bad := fmt.Errorf("%q is not a #RRGGBB or #RRGGBBAA colour", s)
	if (len(s) != 7 && len(s) != 9) || s[0] != '#' {
		return rgb, 1, bad
	}
	for i := range rgb {
		n, perr := strconv.ParseUint(s[1+2*i:3+2*i], 16, 8)
		if perr != nil {
			return rgb, 1, bad
		}
		rgb[i] = decode(float64(n) / 255)
	}
	alpha = 1
	if len(s) == 9 {
		n, perr := strconv.ParseUint(s[7:9], 16, 8)
		if perr != nil {
			return rgb, 1, bad
		}
		alpha = float64(n) / 255
	}
	return rgb, alpha, nil
}

// encode is the sRGB transfer function, linear to gamma. Linear values are
// clipped first, so an out-of-gamut channel lands on 0 or 1.
func encode(x float64) float64 {
	x = math.Min(1, math.Max(0, x))
	if x <= 0.0031308 {
		return 12.92 * x
	}
	return 1.055*math.Pow(x, 1/2.4) - 0.055
}

func decode(x float64) float64 {
	if x <= 0.04045 {
		return x / 12.92
	}
	return math.Pow((x+0.055)/1.055, 2.4)
}

// oklabToLinear is Björn Ottosson's OKLab to linear sRGB.
func oklabToLinear(L, a, b float64) [3]float64 {
	l := cube(L + 0.3963377774*a + 0.2158037573*b)
	m := cube(L - 0.1055613458*a - 0.0638541728*b)
	s := cube(L - 0.0894841775*a - 1.2914855480*b)
	return [3]float64{
		4.0767416621*l - 3.3077115913*m + 0.2309699292*s,
		-1.2684380046*l + 2.6097574011*m - 0.3413193965*s,
		-0.0041960863*l - 0.7034186147*m + 1.7076147010*s,
	}
}

// linearToOKLab is Ottosson's linear sRGB to OKLab.
func linearToOKLab(c [3]float64) [3]float64 {
	l := math.Cbrt(0.4122214708*c[0] + 0.5363325363*c[1] + 0.0514459929*c[2])
	m := math.Cbrt(0.2119034982*c[0] + 0.6806995451*c[1] + 0.1073969566*c[2])
	s := math.Cbrt(0.0883024619*c[0] + 0.2817188376*c[1] + 0.6299787005*c[2])
	return [3]float64{
		0.2104542553*l + 0.7936177850*m - 0.0040720468*s,
		1.9779984951*l - 2.4285922050*m + 0.4505937099*s,
		0.0259040371*l + 0.7827717662*m - 0.8086757660*s,
	}
}

func cube(x float64) float64 { return x * x * x }
