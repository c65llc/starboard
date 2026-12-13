// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Package design reads an Airframe design system's built token contract and
// resolves it to the values a wireframe is drawn with. Starboard never runs
// Airframe: it reads the JSON file Airframe wrote.
package design

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"maps"
	"math"
	"path"
	"slices"
	"strings"

	"go.yaml.in/yaml/v3"

	"github.com/c65llc/starboard/internal/config"
)

// Role is one thing a wireframe takes from the design system: the type of
// token that may fill it, and the token name it reads unless a project says
// otherwise.
type Role struct{ Name, Type, Default string }

// Roles are the wireframe roles, in the order they are documented.
var Roles = []Role{
	{"surface", "color", "surface"},
	{"text", "color", "ink"},
	{"border", "color", "border"},
	{"accent", "color", "accent"},
	{"spacing", "dimension", "gap-sm"},
	{"radius", "dimension", "radius-sm"},
	{"font", "fontFamily", "font-sans"},
	{"text-size", "dimension", "text-sm"},
}

// Axis is one mode axis of the contract, such as appearance.
type Axis struct {
	Name   string   `json:"name"`
	Values []string `json:"values"`
	Base   string   `json:"base"`
}

// Token is one token of the contract. Value is its all-bases value and Modes
// maps a mode key ("axis:value" pairs joined by "+") to a value; both are kept
// raw until a role asks for them.
type Token struct {
	Type  string
	Value json.RawMessage
	Modes map[string]json.RawMessage
	// Widget is the Starboard widget the design system declared the token
	// for (airframe widget declare), or "".
	Widget string
}

// Contract is a parsed tokens.json.
type Contract struct {
	Version int
	Axes    []Axis // in the file's key order
	Tokens  map[string]Token
}

// Theme is the values a wireframe is drawn with. A zero field keeps the
// neutral value. Colours are #RRGGBB, or #RRGGBBAA below full opacity;
// lengths are px; Font is a CSS font-family list.
type Theme struct {
	Surface, Text, Border, Accent string
	Spacing, Radius, TextSize     float64
	Font                          string

	// ZeroSpacing and ZeroRadius tell a token that is 0 from one that is not
	// there: Spacing and Radius are 0 in both, and only a 0 token sets these.
	ZeroSpacing, ZeroRadius bool
}

// Problem is a role that could not be resolved, so it stays neutral. Kind is
// "missing" (the token is not in the contract) or "invalid" (it has the wrong
// type, or a unit or colour space that is not supported). Explicit is true
// when the project named the token.
type Problem struct {
	Role, Token, Kind string
	Explicit          bool
	Message           string
}

// defaultContent is airframe.yaml's content folder when it names none.
const defaultContent = "design-system"

// airframeFile is the Airframe project file, in the design folder.
const airframeFile = "airframe.yaml"

// Locate returns the contract file of design system d, as a path relative to
// the project root. With d.Contract set it is that file under d.Path, and
// airframe.yaml is not read. Otherwise airframe.yaml is read, and the first
// platform in file order whose emit list holds json gives its out.json (or its
// scalar out, when json is its only format), or
// <content>/generated/json/tokens.json. The file's existence is not checked.
func Locate(fsys fs.FS, d config.Design) (string, error) {
	if d.Contract != "" {
		return within(d.Path, d.Contract)
	}
	data, err := fs.ReadFile(fsys, path.Join(d.Path, airframeFile))
	if err != nil {
		return "", fmt.Errorf("cannot read %s: %w", path.Join(d.Path, airframeFile), err)
	}
	var af struct {
		Content   string
		Platforms yaml.Node
	}
	if err := yaml.Unmarshal(data, &af); err != nil {
		return "", fmt.Errorf("%s is not valid YAML: %w", airframeFile, err)
	}
	content := cmpOr(af.Content, defaultContent)
	p := &af.Platforms
	for i := 0; p.Kind == yaml.MappingNode && i+1 < len(p.Content); i += 2 {
		var plat struct {
			Emit yaml.Node
			Out  yaml.Node
		}
		if err := p.Content[i+1].Decode(&plat); err != nil {
			continue
		}
		emit := emitList(&plat.Emit)
		if !slices.Contains(emit, "json") {
			continue
		}
		switch out := plat.Out; out.Kind {
		case yaml.MappingNode:
			var m map[string]string
			if err := out.Decode(&m); err == nil && m["json"] != "" {
				return within(d.Path, m["json"])
			}
		case yaml.ScalarNode:
			// Airframe reads a scalar out only for a platform with one format.
			if len(emit) == 1 && out.Value != "" {
				return within(d.Path, out.Value)
			}
		}
		return within(d.Path, path.Join(content, "generated", "json", "tokens.json"))
	}
	return "", fmt.Errorf("%s: no platform emits json", path.Join(d.Path, airframeFile))
}

// Opened is design system d as far as it could be read: File is the located
// contract (the project path), Data its bytes and Contract the parsed file. A
// field is set only when every step before it worked.
type Opened struct {
	File     string
	Data     []byte
	Contract *Contract
}

// Open locates, reads and parses design system d in fsys. A path that is not
// a folder inside the project, or one that escapes it, is read as nothing, and
// so is a contract that cannot be located, read or parsed; Open reports no
// error because every caller falls back to what it has, and lint says why.
// An explicit design.contract inside the folder keeps its File even when the
// folder is missing (Data and Contract stay unset).
func Open(fsys fs.FS, d config.Design) Opened {
	o := Read(fsys, d)
	if o.Data != nil {
		if c, err := Parse(o.Data); err == nil {
			o.Contract = c
		}
	}
	return o
}

// Read is Open without the parse: it sets File and Data, never Contract, for
// a caller that parses the bytes itself, as one that caches contracts by
// their bytes does.
func Read(fsys fs.FS, d config.Design) Opened {
	var o Opened
	if !fs.ValidPath(d.Path) || strings.Contains(d.Path, `\`) {
		return o
	}
	if dir, err := fs.Stat(fsys, d.Path); err != nil || !dir.IsDir() {
		// An explicit contract is known before its folder exists (before the
		// first token build): its path is kept, though nothing is read.
		if d.Contract != "" {
			if file, err := within(d.Path, d.Contract); err == nil {
				o.File = file
			}
		}
		return o
	}
	file, err := Locate(fsys, d)
	if err != nil {
		return o
	}
	o.File = file
	data, err := fs.ReadFile(fsys, file)
	if err != nil {
		return o
	}
	if data == nil {
		data = []byte{} // read, though empty
	}
	o.Data = data
	return o
}

// emitList is a platform's emit value as a list; it may be one scalar.
func emitList(n *yaml.Node) []string {
	switch n.Kind {
	case yaml.ScalarNode:
		return []string{n.Value}
	case yaml.SequenceNode:
		var out []string
		for _, c := range n.Content {
			if c.Kind == yaml.ScalarNode {
				out = append(out, c.Value)
			}
		}
		return out
	}
	return nil
}

func cmpOr(s, def string) string {
	if s == "" {
		return def
	}
	return s
}

// within joins rel to dir and refuses a result that leaves dir.
func within(dir, rel string) (string, error) {
	p := path.Join(dir, rel)
	if path.IsAbs(rel) || !fs.ValidPath(p) || (dir != "." && p != dir && !strings.HasPrefix(p, dir+"/")) {
		return "", fmt.Errorf("%s is outside the design folder %s", rel, dir)
	}
	return p, nil
}

// Parse reads a tokens.json. It accepts version 1 only.
func Parse(data []byte) (*Contract, error) {
	var raw struct {
		Version int
		Modes   json.RawMessage
		Tokens  map[string]struct {
			Type   string
			Value  json.RawMessage
			Modes  map[string]json.RawMessage
			Widget string
		}
	}
	if err := json.Unmarshal(data, &raw); err != nil {
		return nil, fmt.Errorf("the token contract is not valid JSON: %w", err)
	}
	if raw.Version != 1 {
		return nil, fmt.Errorf("the token contract is version %d; Starboard reads version 1", raw.Version)
	}
	axes, err := parseAxes(raw.Modes)
	if err != nil {
		return nil, err
	}
	c := &Contract{Version: raw.Version, Axes: axes, Tokens: make(map[string]Token, len(raw.Tokens))}
	for name, t := range raw.Tokens {
		c.Tokens[name] = Token{Type: t.Type, Value: t.Value, Modes: t.Modes, Widget: t.Widget}
	}
	return c, nil
}

// parseAxes reads the modes object, keeping its key order.
func parseAxes(raw json.RawMessage) ([]Axis, error) {
	if len(raw) == 0 || string(raw) == "null" {
		return nil, nil
	}
	dec := json.NewDecoder(bytes.NewReader(raw))
	if t, err := dec.Token(); err != nil || t != json.Delim('{') {
		return nil, errors.New("the token contract's modes must be an object")
	}
	var axes []Axis
	for dec.More() {
		key, err := dec.Token()
		if err != nil {
			return nil, fmt.Errorf("the token contract's modes: %w", err)
		}
		var a Axis
		if err := dec.Decode(&a); err != nil {
			return nil, fmt.Errorf("the token contract's mode %v: %w", key, err)
		}
		a.Name = key.(string)
		if a.Values == nil {
			a.Values = []string{} // an axis with no values is an empty axis, never null
		}
		axes = append(axes, a)
	}
	return axes, nil
}

// Resolve gives the theme for the chosen modes. tokens maps a role to a token
// name; a role it omits reads its default token. modes maps an axis to a
// value; an axis it omits, or gives a value the axis lacks, takes its base.
// A role that cannot be resolved stays neutral and, unless its default token
// is simply absent, is reported.
func Resolve(c *Contract, tokens map[string]string, modes map[string]string) (Theme, []Problem) {
	var th Theme
	if c == nil {
		return th, nil
	}
	active := ResolveModes(c, modes)
	var problems []Problem
	for _, r := range Roles {
		name, explicit := tokens[r.Name]
		if !explicit {
			name = r.Default
		}
		tok, ok := c.Tokens[name]
		if !ok {
			if explicit {
				problems = append(problems, Problem{r.Name, name, "missing", true,
					fmt.Sprintf("the %s role reads token %s, which the contract does not have", r.Name, name)})
			}
			continue
		}
		var err error
		if tok.Type != r.Type {
			err = fmt.Errorf("it is a %s token and the role needs a %s", cmpOr(tok.Type, "typeless"), r.Type)
		} else {
			err = th.set(r.Name, pick(tok, active))
		}
		if err != nil {
			problems = append(problems, Problem{r.Name, name, "invalid", explicit,
				fmt.Sprintf("the %s role reads token %s, which cannot be used: %v", r.Name, name, err)})
		}
	}
	return th, problems
}

// ModeError is a chosen mode the contract does not have: an axis it lacks
// (UnknownAxis, with Choices its axes in file order) or a value its axis
// lacks (Choices that axis's values). Resolve takes the base for either; a
// caller that must refuse one, as the CLI's --mode does, says why from it.
type ModeError struct {
	Axis, Value string
	UnknownAxis bool
	Choices     []string
}

func (e *ModeError) Error() string {
	if e.UnknownAxis {
		return "unknown mode axis " + e.Axis
	}
	return fmt.Sprintf("unknown value %s for mode axis %s", e.Value, e.Axis)
}

// CheckModes returns a *ModeError for the first chosen mode, in axis name
// order, that c does not have, or nil when c has them all. A nil c has no
// axes.
func CheckModes(c *Contract, modes map[string]string) error {
	var axes []Axis
	if c != nil {
		axes = c.Axes
	}
	for _, name := range slices.Sorted(maps.Keys(modes)) {
		i := slices.IndexFunc(axes, func(a Axis) bool { return a.Name == name })
		if i < 0 {
			names := make([]string, len(axes))
			for j, a := range axes {
				names[j] = a.Name
			}
			return &ModeError{Axis: name, Value: modes[name], UnknownAxis: true, Choices: names}
		}
		if !slices.Contains(axes[i].Values, modes[name]) {
			return &ModeError{Axis: name, Value: modes[name], Choices: slices.Clone(axes[i].Values)}
		}
	}
	return nil
}

// ResolveModes returns each contract axis's actual selected value: a valid
// requested value, otherwise its base. Unknown axes are omitted. A nil contract
// returns an empty map; the returned map never aliases modes.
func ResolveModes(c *Contract, modes map[string]string) map[string]string {
	if c == nil {
		return map[string]string{}
	}
	out := make(map[string]string, len(c.Axes))
	for _, a := range c.Axes {
		v := a.Base
		if want, ok := modes[a.Name]; ok && slices.Contains(a.Values, want) {
			v = want
		}
		out[a.Name] = v
	}
	return out
}

// pick returns the token's value for the active modes: the mode key with the
// most pairs that all match, else the all-bases value. A tie takes the
// earlier key, so the answer never depends on map order.
func pick(t Token, active map[string]string) json.RawMessage {
	best, bestPairs := t.Value, 0
	keys := make([]string, 0, len(t.Modes))
	for k := range t.Modes {
		keys = append(keys, k)
	}
	slices.Sort(keys)
	for _, k := range keys {
		pairs := strings.Split(k, "+")
		if len(pairs) <= bestPairs || !matches(pairs, active) {
			continue
		}
		best, bestPairs = t.Modes[k], len(pairs)
	}
	return best
}

func matches(pairs []string, active map[string]string) bool {
	for _, p := range pairs {
		axis, val, ok := strings.Cut(p, ":")
		if !ok || active[axis] != val {
			return false
		}
	}
	return true
}

// set parses raw as the value of role and stores it in th.
func (th *Theme) set(role string, raw json.RawMessage) error {
	switch role {
	case "surface", "text", "border", "accent":
		hex, err := colorValue(raw)
		if err != nil {
			return err
		}
		switch role {
		case "surface":
			th.Surface = hex
		case "text":
			th.Text = hex
		case "border":
			th.Border = hex
		default:
			th.Accent = hex
		}
	case "spacing", "radius", "text-size":
		px, err := dimensionValue(raw)
		if err != nil {
			return err
		}
		switch role {
		case "spacing":
			th.Spacing = clamp(px, 0, 48)
			th.ZeroSpacing = th.Spacing == 0
		case "radius":
			th.Radius = clamp(px, 0, 24)
			th.ZeroRadius = th.Radius == 0
		default:
			th.TextSize = clamp(px, 8, 32)
		}
	case "font":
		f, err := fontValue(raw)
		if err != nil {
			return err
		}
		th.Font = f
	}
	return nil
}

func colorValue(raw json.RawMessage) (string, error) {
	var v struct {
		ColorSpace string
		Components []float64
		Alpha      *float64
	}
	if err := json.Unmarshal(raw, &v); err != nil {
		return "", errors.New("the value is not a colour")
	}
	alpha := 1.0
	if v.Alpha != nil {
		alpha = *v.Alpha
	}
	return ColorHex(v.ColorSpace, v.Components, alpha)
}

func dimensionValue(raw json.RawMessage) (float64, error) {
	var v struct {
		Value float64
		Unit  string
	}
	if err := json.Unmarshal(raw, &v); err != nil || v.Unit == "" {
		return 0, errors.New("the value is not a dimension")
	}
	switch v.Unit {
	case "px":
		return v.Value, nil
	case "rem":
		return v.Value * 16, nil
	}
	return 0, fmt.Errorf("the unit %s is not supported; use px or rem", v.Unit)
}

// genericFamilies are written without quotes in a font-family list.
var genericFamilies = map[string]bool{
	"serif": true, "sans-serif": true, "monospace": true, "cursive": true, "fantasy": true,
	"system-ui": true, "ui-serif": true, "ui-sans-serif": true, "ui-monospace": true, "ui-rounded": true,
}

func fontValue(raw json.RawMessage) (string, error) {
	var names []string
	if err := json.Unmarshal(raw, &names); err != nil {
		var one string
		if err := json.Unmarshal(raw, &one); err != nil {
			return "", errors.New("the value is not a font family list")
		}
		names = []string{one}
	}
	if len(names) == 0 {
		return "", errors.New("the font family list is empty")
	}
	out := make([]string, len(names))
	for i, n := range names {
		switch {
		case strings.TrimSpace(n) == "":
			return "", errors.New("a font family name is empty")
		case strings.ContainsAny(n, `'"\;{}<>&,`) || strings.ContainsFunc(n, func(r rune) bool { return r < ' ' }):
			return "", fmt.Errorf("the font family name %q has a character that cannot be used", n)
		case genericFamilies[n] || isIdent(n):
			out[i] = n
		default:
			out[i] = "'" + n + "'"
		}
	}
	return strings.Join(out, ", "), nil
}

// isIdent reports whether s can be written bare in a font-family list.
func isIdent(s string) bool {
	for i, r := range s {
		letter := r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z'
		tail := r >= '0' && r <= '9' || r == '-'
		if !letter && (i == 0 || !tail) {
			return false
		}
	}
	return s != ""
}

func clamp(v, lo, hi float64) float64 {
	return math.Min(hi, math.Max(lo, v))
}
