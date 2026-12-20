// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package registry

import (
	"fmt"
	"io/fs"
	"path"
	"regexp"
	"slices"
	"strconv"
	"strings"

	"go.yaml.in/yaml/v3"

	"github.com/c65llc/starboard/internal/diag"
	"github.com/c65llc/starboard/internal/yamlx"
)

// parser accumulates diagnostics while walking the document.
type parser struct {
	yamlx.Parser
	// parent is the kind of the container whose children are being read,
	// "list" in a list's item, and "" at the top of a layout tree.
	parent string
	// inWidget is set while a widget's layout is read.
	inWidget bool
}

// Parse reads screens.yaml. The Registry is nil only when the YAML itself
// cannot be read or holds more than one document (yaml-syntax), or uses
// anchors, aliases or merge keys (yaml-alias-not-allowed). Any other problem
// is reported and the rest of the file is still parsed. Every diagnostic's
// File is screens.yaml, and they are sorted.
func Parse(data []byte) (*Registry, []diag.Diagnostic) {
	return ParseWith(data, nil)
}

// Base is the widget layer of an extended base, as its own screens.yaml
// gave it: its widgets, already expanded, by ID, and their IDs in file
// order. Name is the base's name (extends.name); Overridden reports
// whether the project deliberately redefines one of them. Unavailable
// marks a base that could not be read: an instance of a widget the project
// does not define is then not widget-unknown, as the extends finding
// already says why its widget is missing.
type Base struct {
	Name        string
	Widgets     map[string]*Widget
	Order       []string
	Overridden  func(id string) bool
	Unavailable bool
}

// ParseWith is Parse with the widgets of base available to the project's
// instances as if defined under widgets, read-only. A widget of the
// project's own with a base widget's ID is widget-base-collision unless
// base.Overridden says the project redefines it on purpose; either way
// the project's own is the one its instances take. base may be nil.
func ParseWith(data []byte, base *Base) (*Registry, []diag.Diagnostic) {
	root, ds := yamlx.Decode(data, FileName)
	if root == nil {
		return nil, ds
	}
	p := parser{Parser: yamlx.Parser{File: FileName, Invalid: "schema-invalid"}}
	reg := &Registry{Screens: map[string]*Screen{}}
	p.root(root, reg)
	p.addBase(reg, base)
	p.expand(reg, base != nil && base.Unavailable)
	diag.Sort(p.Diags)
	return reg, p.Diags
}

var topKeys = map[string]bool{"screens": true, "widgets": true, "unmapped": true}

func (p *parser) root(n *yaml.Node, reg *Registry) {
	entries, _ := p.Mapping(n, "", topKeys)
	for _, e := range entries {
		switch e.Key {
		case "screens":
			p.screens(e, reg)
		case "widgets":
			p.widgets(e, reg)
		case "unmapped":
			p.unmapped(e, reg)
		}
	}
}

// screens reads the screens mapping by hand: a repeated ID is a
// duplicate-screen, not a duplicate key.
func (p *parser) screens(e yamlx.Entry, reg *Registry) {
	n := e.V
	if yamlx.IsNull(n) {
		return
	}
	if n.Kind != yaml.MappingNode {
		p.Invalidf(n, e.Field, "%s must be a mapping", e.Field)
		return
	}
	for i := 0; i+1 < len(n.Content); i += 2 {
		k, v := n.Content[i], n.Content[i+1]
		path := yamlx.Join(e.Field, k.Value)
		if first, dup := reg.Screens[k.Value]; dup {
			p.Report("duplicate-screen", k, path, "screen %s is already defined on line %d", k.Value, first.Line)
			continue
		}
		if !IDPattern.MatchString(k.Value) {
			p.Report("id-invalid", k, path,
				"screen ID %s must be two or more dot-separated segments of lowercase letters, digits and hyphens, each starting with a letter", k.Value)
		}
		s := &Screen{ID: k.Value, Line: k.Line}
		reg.Screens[k.Value] = s
		reg.Order = append(reg.Order, k.Value)
		p.screen(k, v, path, s)
	}
}

var screenKeys = map[string]bool{
	"title": true, "area": true, "purpose": true, "presentation": true,
	"status": true, "platforms": true, "states": true, "files": true,
	"screenshots": true, "layout": true, "layouts": true, "platformNote": true,
	"comp": true, "fidelity": true, "fidelityNote": true, "formFactors": true,
}

// requiredScreenKeys must be present on every screen. purpose is optional:
// the missing-purpose quality rule covers it.
var requiredScreenKeys = []string{"title", "area", "presentation"}

// screen reads one screen's fields; k is its ID's key node.
func (p *parser) screen(k, n *yaml.Node, path string, s *Screen) {
	fields, ok := p.Mapping(n, path, screenKeys)
	if !ok {
		return
	}
	present := map[string]bool{}
	for _, f := range fields {
		present[f.Key] = true
	}
	for _, key := range requiredScreenKeys {
		if !present[key] {
			p.Invalidf(k, path, "%s.%s is required", path, key)
		}
	}
	s.FieldLines = map[string]int{}
	for _, f := range fields {
		s.FieldLines[f.Key] = f.K.Line
		switch f.Key {
		case "title":
			s.Title, _ = p.Str(f.V, f.Field)
		case "area":
			s.Area, _ = p.Str(f.V, f.Field)
		case "purpose":
			s.Purpose, _ = p.Str(f.V, f.Field)
		case "platformNote":
			s.PlatformNote, _ = p.Str(f.V, f.Field)
		case "presentation":
			if v, ok := p.Str(f.V, f.Field); ok {
				s.Presentation = v
				if !Presentations[v] {
					p.Report("unknown-presentation", f.V, f.Field,
						"unknown presentation %s; use root, push, tab, sheet, dialog, window or route", v)
				}
			}
		case "status":
			s.Status = p.screenStatus(f)
		case "platforms":
			s.Platforms = yamlx.Values(p.StrList(f.V, f.Field))
		case "formFactors":
			s.FormFactors = yamlx.Values(p.StrList(f.V, f.Field))
		case "states":
			s.States = p.states(f.V, f.Field)
		case "files":
			s.Files = p.files(f)
		case "screenshots":
			s.Screenshots = p.screenshots(f)
		case "comp":
			s.Comp = p.comp(f)
		case "fidelity":
			if v, ok := p.Str(f.V, f.Field); ok {
				if v == Matched || v == Drifted || v == Waived {
					s.Fidelity = v
				} else {
					p.Invalidf(f.V, f.Field, "%s must be matched, drifted or waived", f.Field)
				}
			}
		case "fidelityNote":
			s.FidelityNote, _ = p.Str(f.V, f.Field)
		case "layout":
			s.Layout = p.tree(f.V, f.Field)
		case "layouts":
			s.Layouts = p.layouts(f)
		}
	}
	if s.Fidelity != "" && present["comp"] && s.Comp.Pending {
		p.Invalidf(k, path, "%s.fidelity needs a comp to compare with, and %s.comp is pending; remove fidelity until the comp is made", path, path)
	}
	if s.Fidelity != "" && !present["comp"] {
		p.Invalidf(k, path, "%s.fidelity needs a comp to compare with; add %s.comp or remove fidelity", path, path)
	}
	if s.Fidelity == Waived && !present["fidelityNote"] {
		p.Invalidf(k, path, "%s.fidelity is waived, so %s.fidelityNote is required: say why the build may differ from the comp", path, path)
	}
}

// states reads a screen's states: a list of distinct state names.
func (p *parser) states(n *yaml.Node, path string) []string {
	var out []string
	for _, v := range p.StrList(n, path) {
		switch {
		case !StatePattern.MatchString(v.Value):
			p.Invalidf(v.Node, v.Path, "state %s must be lowercase letters, digits and hyphens, starting with a letter, such as read-only", v.Value)
		case slices.Contains(out, v.Value):
			p.Invalidf(v.Node, v.Path, "state %s is listed twice in %s", v.Value, path)
		default:
			out = append(out, v.Value)
		}
	}
	return out
}

// in reads a region's in: the screen states it shows in. A widget's own
// regions have no screen, so only an instance says where it shows.
func (p *parser) in(f *yamlx.Entry) []string {
	if p.inWidget {
		p.Invalidf(f.K, f.Field, "%s is not allowed in a widget, which belongs to no screen; put in on the instance instead", f.Field)
		return nil
	}
	vals := yamlx.Values(p.StrList(f.V, f.Field))
	if len(vals) == 0 && f.V.Kind == yaml.SequenceNode {
		p.Invalidf(f.V, f.Field, "%s must name at least one state, or be left out", f.Field)
		return nil
	}
	return vals
}

// comp reads a scalar comp path or a mapping of form factor to path.
func (p *parser) comp(f yamlx.Entry) Comp {
	switch f.V.Kind {
	case yaml.ScalarNode:
		v, _ := p.Str(f.V, f.Field)
		if v == CompPending && f.V.Style == 0 {
			return Comp{Pending: true}
		}
		return Comp{All: v}
	case yaml.MappingNode:
		entries, _ := p.Mapping(f.V, f.Field, nil)
		c := Comp{Per: map[string]string{}}
		for _, e := range entries {
			if e.V.Kind == yaml.MappingNode {
				provider, source := p.providerComp(e)
				switch provider {
				case "figma":
					if c.Figma == nil {
						c.Figma = map[string]FigmaComp{}
					}
					c.Figma[e.Key] = source
				case "penpot":
					if c.Penpot == nil {
						c.Penpot = map[string]PenpotComp{}
					}
					c.Penpot[e.Key] = source
				}
				c.Per[e.Key] = source.File
			} else if v, ok := p.Str(e.V, e.Field); ok {
				c.Per[e.Key] = v
			}
		}
		return c
	}
	p.Invalidf(f.V, f.Field, "%s must be a path, or a mapping of form factor to path", f.Field)
	return Comp{}
}

// providerComp retains the authored source while ordinary comp readers use File.
func (p *parser) providerComp(entry yamlx.Entry) (string, ProviderComp) {
	fields, _ := p.Mapping(entry.V, entry.Field, map[string]bool{"figma": true, "penpot": true, "file": true, "version": true})
	var source ProviderComp
	var provider string
	present := map[string]bool{}
	for _, field := range fields {
		present[field.Key] = true
		switch field.Key {
		case "figma", "penpot":
			if provider != "" {
				p.Invalidf(field.V, field.Field, "%s must name exactly one of figma or penpot", entry.Field)
				continue
			}
			provider = field.Key
			source.URL, _ = p.Str(field.V, field.Field)
		case "file":
			source.File, _ = p.Str(field.V, field.Field)
			if source.File != "" && (!fs.ValidPath(source.File) || strings.ContainsAny(source.File, "\\:\x00") || !strings.EqualFold(path.Ext(source.File), ".png")) {
				p.Invalidf(field.V, field.Field, "%s must be a repo-relative PNG path using / and no parent segments; fix the file path", field.Field)
			}
		case "version":
			source.Version, _ = p.Str(field.V, field.Field)
		}
	}
	if provider == "" {
		p.Invalidf(entry.V, entry.Field, "%s must name either figma or penpot", entry.Field)
	}
	if !present["file"] {
		p.Invalidf(entry.V, entry.Field, "%s.file is required", entry.Field)
	}
	return provider, source
}

// status returns n's value if it is shipped or proposed.
func (p *parser) status(n *yaml.Node, path string) (string, bool) {
	if n.Kind == yaml.ScalarNode && n.Tag == "!!str" && (n.Value == Shipped || n.Value == Proposed) {
		return n.Value, true
	}
	p.Invalidf(n, path, "%s must be shipped or proposed", path)
	return "", false
}

// screenStatus reads a scalar status or a mapping of platform to status.
func (p *parser) screenStatus(f yamlx.Entry) Status {
	switch f.V.Kind {
	case yaml.ScalarNode:
		v, _ := p.status(f.V, f.Field)
		return Status{All: v}
	case yaml.MappingNode:
		entries, _ := p.Mapping(f.V, f.Field, nil)
		st := Status{Per: map[string]string{}}
		for _, e := range entries {
			if v, ok := p.status(e.V, e.Field); ok {
				st.Per[e.Key] = v
			}
		}
		return st
	}
	p.Invalidf(f.V, f.Field, "%s must be shipped or proposed, or a mapping of platform to either", f.Field)
	return Status{}
}

func (p *parser) files(f yamlx.Entry) map[string][]string {
	entries, _ := p.Mapping(f.V, f.Field, nil)
	if len(entries) == 0 {
		return nil
	}
	out := map[string][]string{}
	for _, e := range entries {
		out[e.Key] = yamlx.Values(p.StrList(e.V, e.Field))
	}
	return out
}

func (p *parser) screenshots(f yamlx.Entry) map[string]string {
	entries, _ := p.Mapping(f.V, f.Field, nil)
	if len(entries) == 0 {
		return nil
	}
	out := map[string]string{}
	for _, e := range entries {
		if v, ok := p.Str(e.V, e.Field); ok {
			out[e.Key] = v
		}
	}
	return out
}

func (p *parser) layouts(f yamlx.Entry) map[string][]*Region {
	entries, _ := p.Mapping(f.V, f.Field, nil)
	if len(entries) == 0 {
		return nil
	}
	out := map[string][]*Region{}
	for _, e := range entries {
		out[e.Key] = p.tree(e.V, e.Field)
	}
	return out
}

// tree reads one layout tree. Region names are unique within it, including
// inside list items.
func (p *parser) tree(n *yaml.Node, path string) []*Region {
	return p.regions(n, path, map[string]bool{})
}

func (p *parser) regions(n *yaml.Node, path string, names map[string]bool) []*Region {
	if yamlx.IsNull(n) {
		return nil
	}
	if n.Kind != yaml.SequenceNode {
		p.Invalidf(n, path, "%s must be a list of regions", path)
		return nil
	}
	var out []*Region
	for i, c := range n.Content {
		r := p.region(c, fmt.Sprintf("%s[%d]", path, i), names, true)
		if r == nil {
			// Partial models must retain source indices for safe property edits.
			r = &Region{Line: c.Line}
		}
		out = append(out, r)
	}
	return out
}

var regionKeys = map[string]bool{
	"region": true, "kind": true, "label": true, "to": true, "params": true, "requires": true,
	"status": true, "platformNote": true, "width": true, "columns": true, "position": true,
	"align": true, "justify": true, "padding": true, "gap": true, "children": true,
	"item": true, "empty": true, "items": true, "style": true, "widget": true, "set": true,
	"in": true, "on": true, "transition": true, "story": true,
}

// InstanceKeys are the keys an instance (a region with widget) may have
// besides widget: what it changes is said in set, so the widget stays the
// one source of its shape.
var InstanceKeys = map[string]bool{
	"region": true, "widget": true, "set": true,
	"requires": true, "status": true, "platformNote": true, "width": true, "position": true,
	"in": true, "on": true, "story": true,
}

// region reads one region node; named says whether its region name is
// required. It returns nil only when n is not a mapping.
func (p *parser) region(n *yaml.Node, path string, names map[string]bool, named bool) *Region {
	fields, ok := p.Mapping(n, path, regionKeys)
	if !ok {
		return nil
	}
	r := &Region{Line: n.Line}
	var children, item, empty, items, set, columns *yamlx.Entry
	var layout []*yamlx.Entry
	hasName, hasKind := false, false
	for i := range fields {
		f := &fields[i]
		switch f.Key {
		case "region":
			hasName = true
			if v, ok := p.Str(f.V, f.Field); ok {
				r.Name = v
				p.name(f.V, f.Field, v, names)
			}
		case "kind":
			hasKind = true
			if v, ok := p.Str(f.V, f.Field); ok {
				r.Kind = v
				if !Kinds[v] {
					p.Report("unknown-kind", f.V, f.Field, "unknown region kind %s", v)
				}
			}
		case "label":
			r.Label, _ = p.Str(f.V, f.Field)
		case "story":
			r.Story, _ = p.Str(f.V, f.Field)
		case "to":
			r.To, _ = p.Str(f.V, f.Field)
		case "params":
			r.Params, r.ParamsSource = p.params(f.V, f.Field)
		case "requires":
			r.Requires, _ = p.Str(f.V, f.Field)
		case "platformNote":
			r.PlatformNote, _ = p.Str(f.V, f.Field)
		case "status":
			r.Status, _ = p.status(f.V, f.Field)
		case "in":
			r.In = p.in(f)
		case "on":
			r.On = p.interactions(f)
		case "transition":
			r.Transition = p.transition(*f)
		case "width":
			r.Width = p.width(f.V, f.Field)
		case "columns":
			columns = f
		case "align", "justify", "padding", "gap":
			layout = append(layout, f)
		case "position":
			r.Position = p.position(f.V, f.Field)
			if r.Position != nil && p.parent != "freeform" {
				p.Report("position-outside-freeform", f.K, f.Field,
					"%s places a region at fixed coordinates, which only a child of a freeform may have; put the region in a freeform, or remove position", f.Field)
			}
		case "style":
			r.Style = p.style(f.V, f.Field)
		case "widget":
			if v, ok := p.Str(f.V, f.Field); ok {
				r.Widget = v
			}
		case "set":
			set = f
		case "children":
			children = f
		case "item":
			item = f
		case "empty":
			empty = f
		case "items":
			items = f
		}
	}
	if named && !hasName {
		p.Invalidf(n, path, "%s.region is required", path)
	}
	if r.Params != nil && !hasKey(fields, "to") {
		p.Invalidf(n, path+".params", "%s.params says what a link opens its screen with, so it needs a to", path)
	}
	if hasKey(fields, "widget") {
		p.instance(fields, set, r)
		return r
	}
	if set != nil {
		p.Invalidf(n, set.Field, "set is allowed only on an instance, a region with widget")
	}
	if !hasKind {
		p.Invalidf(n, path, "%s.kind is required", path)
	}
	// A missing or unknown kind is reported once; its subtree is still read.
	known := Kinds[r.Kind]
	for _, f := range layout {
		if known && !Aligned[r.Kind] && (f.Key == "align" || f.Key == "justify") {
			p.Invalidf(n, f.Field, "%s is allowed only on %s, not %s", f.Key, joinNames(Aligned), r.Kind)
			continue
		}
		if known && !Containers[r.Kind] {
			p.Invalidf(n, f.Field, "%s is allowed only on containers, not %s", f.Key, r.Kind)
			continue
		}
		p.layout(f, &r.Layout)
	}
	if children != nil {
		if known && !Containers[r.Kind] {
			p.Invalidf(n, children.Field, "children is allowed only on %s, not %s", ContainerNames(), r.Kind)
		} else {
			parent := p.parent
			p.parent = r.Kind
			r.Children = p.regions(children.V, children.Field, names)
			p.parent = parent
		}
	}
	if columns != nil {
		if known && r.Kind != "grid" {
			p.Invalidf(n, columns.Field, "columns is allowed only on grid, not %s", r.Kind)
		} else {
			r.Columns = p.columns(columns.V, columns.Field)
		}
	}
	if item != nil {
		if known && r.Kind != "list" {
			p.Invalidf(n, item.Field, "item is allowed only on list, not %s", r.Kind)
		} else {
			parent := p.parent
			p.parent = "list"
			r.Item = p.region(item.V, item.Field, names, false)
			p.parent = parent
		}
	}
	if empty != nil {
		if known && r.Kind != "list" {
			p.Invalidf(n, empty.Field, "empty is allowed only on list, not %s", r.Kind)
		} else {
			r.Empty = p.empty(empty.V, empty.Field)
		}
	}
	if items != nil {
		if known && !NavKinds[r.Kind] {
			p.Invalidf(n, items.Field, "items is allowed only on tabs, nav and menu, not %s", r.Kind)
		} else {
			r.Items = p.navItems(items.V, items.Field)
		}
	}
	return r
}

func hasKey(fields []yamlx.Entry, key string) bool {
	for _, f := range fields {
		if f.Key == key {
			return true
		}
	}
	return false
}

// instance checks an instance's keys and reads its set. Its kind and
// subtree come from its widget, when Parse expands it.
func (p *parser) instance(fields []yamlx.Entry, set *yamlx.Entry, r *Region) {
	for _, f := range fields {
		if !InstanceKeys[f.Key] {
			p.Invalidf(f.K, f.Field, "%s is not allowed on an instance of a widget; an instance takes its shape from the widget, and changes labels and links with set", f.Field)
		}
	}
	if set == nil {
		return
	}
	entries, _ := p.Mapping(set.V, set.Field, nil)
	r.Set = map[string]WidgetSet{}
	for _, e := range entries {
		fs, ok := p.Mapping(e.V, e.Field, setKeys)
		if !ok {
			continue
		}
		var ws WidgetSet
		for _, f := range fs {
			switch f.Key {
			case "label":
				ws.Label, ws.HasLabel = p.Str(f.V, f.Field)
			case "to":
				ws.To, ws.HasTo = p.Str(f.V, f.Field)
			case "params":
				ws.Params, ws.ParamsSource = p.params(f.V, f.Field)
			}
		}
		r.Set[e.Key] = ws
	}
}

var setKeys = map[string]bool{"label": true, "to": true, "params": true}

// style reads a mapping of style role to token name.
func (p *parser) style(n *yaml.Node, path string) map[string]string {
	entries, ok := p.Mapping(n, path, nil)
	if !ok || len(entries) == 0 {
		return nil
	}
	out := map[string]string{}
	for _, e := range entries {
		if !StyleRoles[e.Key] {
			p.Invalidf(e.K, e.Field, "%s is not a style role; style sets surface, text, border, accent, radius or font", e.Field)
			continue
		}
		if v, ok := p.Str(e.V, e.Field); ok {
			out[e.Key] = v
		}
	}
	return out
}

// ParamPattern is the form of a link parameter's name.
var ParamPattern = regexp.MustCompile(`^[a-z][a-z0-9-]*$`)

// params reads a link's params: a mapping of parameter name to a scalar,
// kept as navigation text plus source literals that retain each scalar tag.
func (p *parser) params(n *yaml.Node, path string) (map[string]string, map[string]string) {
	entries, ok := p.Mapping(n, path, nil)
	if !ok || len(entries) == 0 {
		if ok {
			p.Invalidf(n, path, "%s must name at least one parameter, or be left out", path)
		}
		return nil, nil
	}
	out := map[string]string{}
	source := map[string]string{}
	for _, e := range entries {
		if !ParamPattern.MatchString(e.Key) {
			p.Invalidf(e.K, e.Field, "parameter name %s must match %s", e.Key, ParamPattern)
			continue
		}
		if e.V.Kind != yaml.ScalarNode || yamlx.IsNull(e.V) {
			p.Invalidf(e.V, e.Field, "%s must be a single value, such as terrain or 20", e.Field)
			continue
		}
		out[e.Key] = e.V.Value
		// Explicit tags preserve large numbers and unusual accepted scalars across JSON.
		source[e.Key] = parameterSourceLiteral(e.V)
	}
	return out, source
}

// name checks a region name's form and its uniqueness within the tree.
func (p *parser) name(n *yaml.Node, path, v string, names map[string]bool) {
	if !RegionPattern.MatchString(v) {
		p.Report("id-invalid", n, path, "region name %s must match %s", v, RegionPattern)
	}
	if names[v] {
		p.Report("duplicate-region", n, path, "region %s is already used in this layout", v)
	}
	names[v] = true
}

var fractionRE = regexp.MustCompile(`^([1-9][0-9]*)/([1-9][0-9]*)$`)

// width reads a positive pixel count or a string fraction no greater than 1.
func (p *parser) width(n *yaml.Node, path string) Width {
	if n.Kind == yaml.ScalarNode {
		switch n.Tag {
		case "!!int":
			var v int
			if n.Decode(&v) == nil && v > 0 {
				return Width{Px: v}
			}
		case "!!str":
			if m := fractionRE.FindStringSubmatch(n.Value); m != nil {
				num, errNum := strconv.Atoi(m[1])
				den, errDen := strconv.Atoi(m[2])
				if errNum == nil && errDen == nil && num <= den {
					return Width{Num: num, Den: den}
				}
			}
		}
	}
	p.Invalidf(n, path, "%s must be a positive integer (pixels) or a fraction such as \"1/3\"", path)
	return Width{}
}

// layout reads one of a container's align, justify, padding and gap into l.
func (p *parser) layout(f *yamlx.Entry, l *Layout) {
	switch f.Key {
	case "align", "justify":
		allowed := Aligns
		if f.Key == "justify" {
			allowed = Justifys
		}
		v, ok := p.Str(f.V, f.Field)
		if !ok {
			return
		}
		if !allowed[v] {
			p.Invalidf(f.V, f.Field, "%s must be %s, not %s", f.Field, joinChoices(allowed), v)
			return
		}
		if f.Key == "align" {
			l.Align = v
		} else {
			l.Justify = v
		}
	default:
		v, ok := p.pixels(f.V, f.Field, 0)
		if !ok {
			return
		}
		if f.Key == "padding" {
			l.Padding = &v
		} else {
			l.Gap = &v
		}
	}
}

// pixels reads a whole number of pixels, at least least and at most
// MaxPixels.
func (p *parser) pixels(n *yaml.Node, path string, least int) (int, bool) {
	var v int
	if n.Kind == yaml.ScalarNode && n.Tag == "!!int" && n.Decode(&v) == nil && v >= least && v <= MaxPixels {
		return v, true
	}
	p.Invalidf(n, path, "%s must be a whole number of pixels from %d to %d", path, least, MaxPixels)
	return 0, false
}

var positionKeys = map[string]bool{"x": true, "y": true, "width": true, "height": true}

// position reads a freeform child's position: x and y, both required, and
// width and height when written. It is nil when it cannot be read.
func (p *parser) position(n *yaml.Node, path string) *Position {
	fields, ok := p.Mapping(n, path, positionKeys)
	if !ok {
		return nil
	}
	pos := &Position{}
	seen := map[string]bool{}
	valid := true
	for _, f := range fields {
		least := 0
		if f.Key == "width" || f.Key == "height" {
			least = 1
		}
		v, ok := p.pixels(f.V, f.Field, least)
		valid = valid && ok
		seen[f.Key] = true
		switch f.Key {
		case "x":
			pos.X = v
		case "y":
			pos.Y = v
		case "width":
			pos.Width = v
		case "height":
			pos.Height = v
		}
	}
	for _, k := range []string{"x", "y"} {
		if !seen[k] {
			p.Invalidf(n, path, "%s.%s is required", path, k)
			valid = false
		}
	}
	if !valid {
		return nil
	}
	return pos
}

// columns reads a grid's column count: a whole number from 1 to MaxColumns.
func (p *parser) columns(n *yaml.Node, path string) int {
	var v int
	if n.Kind == yaml.ScalarNode && n.Tag == "!!int" && n.Decode(&v) == nil && v >= 1 && v <= MaxColumns {
		return v
	}
	p.Invalidf(n, path, "%s must be a whole number from 1 to %d", path, MaxColumns)
	return 0
}

var emptyKeys = map[string]bool{"label": true}

func (p *parser) empty(n *yaml.Node, path string) *Empty {
	fields, ok := p.Mapping(n, path, emptyKeys)
	if !ok {
		return nil
	}
	e := &Empty{}
	if len(fields) == 0 {
		p.Invalidf(n, path, "%s.label is required", path)
	}
	for _, f := range fields {
		e.Label, _ = p.Str(f.V, f.Field)
	}
	return e
}

var navItemKeys = map[string]bool{"label": true, "to": true, "params": true, "requires": true, "status": true, "on": true, "transition": true}

func (p *parser) navItems(n *yaml.Node, path string) []NavItem {
	if yamlx.IsNull(n) {
		return nil
	}
	if n.Kind != yaml.SequenceNode {
		p.Invalidf(n, path, "%s must be a list", path)
		return nil
	}
	var out []NavItem
	for i, c := range n.Content {
		ip := fmt.Sprintf("%s[%d]", path, i)
		fields, ok := p.Mapping(c, ip, navItemKeys)
		if !ok {
			// Keep later item paths aligned with the original source array.
			out = append(out, NavItem{Line: c.Line})
			continue
		}
		it := NavItem{Line: c.Line}
		hasLabel := false
		for _, f := range fields {
			switch f.Key {
			case "label":
				hasLabel = true
				it.Label, _ = p.Str(f.V, f.Field)
			case "to":
				it.To, _ = p.Str(f.V, f.Field)
			case "params":
				it.Params, it.ParamsSource = p.params(f.V, f.Field)
			case "requires":
				it.Requires, _ = p.Str(f.V, f.Field)
			case "status":
				it.Status, _ = p.status(f.V, f.Field)
			case "on":
				it.On = p.interactions(&f)
			case "transition":
				it.Transition = p.transition(f)
			}
		}
		if !hasLabel {
			p.Invalidf(c, ip, "%s.label is required", ip)
		}
		if it.Params != nil && it.To == "" {
			p.Invalidf(c, ip+".params", "%s.params says what a link opens its screen with, so it needs a to", ip)
		}
		out = append(out, it)
	}
	return out
}

var unmappedKeys = map[string]bool{"path": true, "reason": true}

// unmapped reads the unmapped list; an entry with a problem is dropped.
func (p *parser) unmapped(e yamlx.Entry, reg *Registry) {
	if yamlx.IsNull(e.V) {
		return
	}
	if e.V.Kind != yaml.SequenceNode {
		p.Invalidf(e.V, e.Field, "%s must be a list", e.Field)
		return
	}
	for i, c := range e.V.Content {
		ip := fmt.Sprintf("%s[%d]", e.Field, i)
		fields, ok := p.Mapping(c, ip, unmappedKeys)
		if !ok {
			continue
		}
		got := map[string]string{}
		valid := true
		for _, f := range fields {
			s, ok := p.Str(f.V, f.Field)
			valid = valid && ok
			got[f.Key] = s
		}
		for _, k := range []string{"path", "reason"} {
			if _, present := got[k]; !present && valid {
				p.Invalidf(c, ip, "%s.%s is required", ip, k)
				valid = false
			}
		}
		if valid {
			reg.Unmapped = append(reg.Unmapped, Unmapped{Path: got["path"], Reason: got["reason"], Line: c.Line})
		}
	}
}
