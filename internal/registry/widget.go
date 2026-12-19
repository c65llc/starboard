// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package registry

import (
	"fmt"
	"maps"
	"slices"
	"strings"

	"go.yaml.in/yaml/v3"

	"github.com/c65llc/starboard/internal/diag"
	"github.com/c65llc/starboard/internal/yamlx"
)

var widgetKeys = map[string]bool{"title": true, "purpose": true, "tokens": true, "story": true, "layout": true}

// widgets reads the widgets mapping by hand, as screens is read: a repeated
// ID is reported once.
func (p *parser) widgets(e yamlx.Entry, reg *Registry) {
	n := e.V
	if yamlx.IsNull(n) {
		return
	}
	if n.Kind != yaml.MappingNode {
		p.Invalidf(n, e.Field, "%s must be a mapping", e.Field)
		return
	}
	reg.Widgets = map[string]*Widget{}
	for i := 0; i+1 < len(n.Content); i += 2 {
		k, v := n.Content[i], n.Content[i+1]
		path := yamlx.Join(e.Field, k.Value)
		if first, dup := reg.Widgets[k.Value]; dup {
			p.Invalidf(k, path, "widget %s is already defined on line %d", k.Value, first.Line)
			continue
		}
		if !WidgetPattern.MatchString(k.Value) {
			p.Report("id-invalid", k, path,
				"widget ID %s must be lowercase letters, digits and hyphens, starting with a letter", k.Value)
		}
		w := &Widget{ID: k.Value, Line: k.Line}
		reg.Widgets[k.Value] = w
		reg.WidgetOrder = append(reg.WidgetOrder, k.Value)
		p.widget(k, v, path, w)
	}
}

// widget reads one widget's fields; k is its ID's key node.
func (p *parser) widget(k, n *yaml.Node, path string, w *Widget) {
	fields, ok := p.Mapping(n, path, widgetKeys)
	if !ok {
		return
	}
	hasLayout := false
	for _, f := range fields {
		switch f.Key {
		case "title":
			w.Title, _ = p.Str(f.V, f.Field)
		case "purpose":
			w.Purpose, _ = p.Str(f.V, f.Field)
		case "tokens":
			w.Tokens, _ = p.Str(f.V, f.Field)
		case "story":
			w.Story, _ = p.Str(f.V, f.Field)
		case "layout":
			hasLayout = true
			// Retain every source root so partial-model repair keeps its identities.
			p.inWidget = true
			w.Layout = p.tree(f.V, f.Field)
			p.inWidget = false
			if len(w.Layout) != 1 {
				p.Invalidf(f.V, f.Field, "%s must hold exactly one region, the widget's root; wrap several in a column, row or section", f.Field)
			}
		}
	}
	if !hasLayout {
		p.Invalidf(k, path, "%s.layout is required", path)
	}
	if w.Title == "" && !hasKey(fields, "title") {
		p.Invalidf(k, path, "%s.title is required", path)
	}
}

// addBase adds base's widgets to reg, marked with the base's name, after
// the project's own. A project widget with a base widget's ID keeps it,
// and is widget-base-collision unless the base says it is overridden.
func (p *parser) addBase(reg *Registry, base *Base) {
	if base == nil || base.Unavailable {
		return
	}
	if reg.Widgets == nil {
		reg.Widgets = map[string]*Widget{}
	}
	for _, id := range base.Order {
		bw := base.Widgets[id]
		if own, ok := reg.Widgets[id]; ok {
			if base.Overridden == nil || !base.Overridden(id) {
				p.Diags = append(p.Diags, diag.Diagnostic{
					Rule: "widget-base-collision", Severity: diag.Error, File: p.File,
					Path: yamlx.Join("widgets", id), Line: own.Line,
					Message: fmt.Sprintf("widget %s is also defined by base %q, which this project extends; rename this widget, use the base's, or redefine it on purpose under extends.overrides in starboard.yaml with the reason",
						id, base.Name),
				})
			}
			continue
		}
		w := *bw
		w.Base = base.Name
		reg.Widgets[id] = &w
		reg.BaseWidgetOrder = append(reg.BaseWidgetOrder, id)
	}
}

// expander expands every instance in a registry. done holds each widget
// whose own instances are expanded; active is the widgets being expanded,
// so a widget that contains itself is found.
type expander struct {
	p      *parser
	quiet  bool // the base did not load: an unknown widget may be its
	reg    *Registry
	done   map[string]bool
	active []string
	cycled map[string]bool
}

// expand replaces each instance in the registry's widgets and screens with
// a copy of its widget, reporting widget-unknown, widget-cycle and
// widget-set-unknown.
func (p *parser) expand(reg *Registry, baseUnavailable bool) {
	x := &expander{p: p, reg: reg, quiet: baseUnavailable, done: map[string]bool{}, cycled: map[string]bool{}}
	for _, id := range reg.BaseWidgetOrder {
		x.done[id] = true // expanded already, by the base's own parse
	}
	for _, id := range reg.WidgetOrder {
		x.widget(id)
	}
	for _, id := range reg.Order {
		s := reg.Screens[id]
		base := yamlx.Join("screens", id)
		x.tree(s.Layout, base+".layout")
		for _, ff := range slices.Sorted(maps.Keys(s.Layouts)) {
			x.tree(s.Layouts[ff], base+".layouts."+ff)
		}
	}
}

// widget expands the instances inside widget id's own layout, once.
func (x *expander) widget(id string) {
	if x.done[id] {
		return
	}
	if i := slices.Index(x.active, id); i >= 0 {
		cycle := append(slices.Clone(x.active[i:]), id)
		first := slices.Min(x.active[i:])
		if !x.cycled[first] {
			for _, m := range x.active[i:] {
				x.cycled[m] = true
			}
			w := x.reg.Widgets[first]
			x.p.Diags = append(x.p.Diags, diag.Diagnostic{
				Rule: "widget-cycle", Severity: diag.Error, File: x.p.File,
				Path: yamlx.Join("widgets", first), Line: w.Line,
				Message: fmt.Sprintf("widget %s contains itself: %s; a widget cannot hold an instance of itself, directly or through another widget",
					first, strings.Join(cycle, " → ")),
			})
		}
		return
	}
	x.active = append(x.active, id)
	x.tree(x.reg.Widgets[id].Layout, yamlx.Join("widgets", id)+".layout")
	x.active = x.active[:len(x.active)-1]
	x.done[id] = true
}

// tree expands the instances in rs, whose path is at.
func (x *expander) tree(rs []*Region, at string) {
	for i, r := range rs {
		path := fmt.Sprintf("%s[%d]", at, i)
		if r.Widget != "" {
			rs[i] = x.instance(r, path, r.Name)
			continue
		}
		x.region(r, path)
	}
}

// region expands the instances below r.
func (x *expander) region(r *Region, at string) {
	x.tree(r.Children, at+".children")
	if r.Item != nil {
		if r.Item.Widget != "" {
			r.Item = x.instance(r.Item, at+".item", itemPrefix(r))
		} else {
			x.region(r.Item, at+".item")
		}
	}
}

// itemPrefix names the regions inside a list's item instance, which has no
// name of its own: they take the list's name, or "item" when the list has
// none, so a flow can still reach them as list/inner.
func itemPrefix(list *Region) string {
	if list.Name != "" {
		return list.Name
	}
	return "item"
}

// instance returns the expansion of the instance inst at path, its inner
// regions named prefix/inner, or inst itself when its widget is unknown or
// part of a cycle.
func (x *expander) instance(inst *Region, path, prefix string) *Region {
	w, ok := x.reg.Widgets[inst.Widget]
	if !ok && x.quiet {
		return inst
	}
	if !ok {
		x.report("widget-unknown", inst, path, "%s is an instance of widget %s, which is not defined under widgets%s",
			regionWord(inst), inst.Widget, suggestWidget(x.reg, inst.Widget))
		return inst
	}
	x.widget(w.ID)
	root := w.Root()
	if root == nil || x.cycled[w.ID] || slices.Contains(x.active, w.ID) {
		return inst
	}
	out := instantiate(inst, root, w.ID, prefix)
	if out.Story == "" {
		out.Story = w.Story
	}
	names := map[string]*Region{}
	Walk([]*Region{root}, func(r *Region, _ string) {
		if r.Name != "" {
			names[r.Name] = r
		}
	})
	for _, name := range slices.Sorted(maps.Keys(inst.Set)) {
		target, ok := names[name]
		if !ok {
			x.report("widget-set-unknown", inst, path+".set."+name,
				"%s sets %s, but widget %s has no region %s; set names a region of the widget: %s",
				regionWord(inst), name, w.ID, name, strings.Join(slices.Sorted(maps.Keys(names)), ", "))
			continue
		}
		if s := inst.Set[name]; s.Params != nil && !s.HasTo && target.To == "" {
			x.report(x.p.Invalid, inst, path+".set."+name+".params",
				"%s sets params on %s, which links nowhere in widget %s; params say what a link opens its screen with, so set a to beside them",
				regionWord(inst), name, w.ID)
		}
	}
	return out
}

func (x *expander) report(rule string, r *Region, path, format string, args ...any) {
	x.p.Diags = append(x.p.Diags, diag.Diagnostic{
		Rule: rule, Severity: diag.Error, File: x.p.File, Path: path, Line: r.Line,
		Message: fmt.Sprintf(format, args...),
	})
}

// regionWord names an instance for a message.
func regionWord(r *Region) string {
	if r.Name == "" {
		return "the list item"
	}
	return "region " + r.Name
}

// suggestWidget names the defined widgets, for a message.
func suggestWidget(reg *Registry, _ string) string {
	if len(reg.Widgets) == 0 {
		return "; add it under widgets"
	}
	return "; defined widgets: " + strings.Join(slices.Sorted(maps.Keys(reg.Widgets)), ", ")
}

// instantiate copies root as the instance inst of widget id: the copy's root
// keeps inst's name and line, its in, the widget root's on followed by
// inst's, and inst's width, position, status,
// requires and platformNote where written; every region inside it is renamed
// prefix/inner, marked InWidget, and given inst's line. set is applied by
// each region's name in the widget.
func instantiate(inst, root *Region, id, prefix string) *Region {
	out := copyRegion(root, prefix, id, inst.Line, inst.Set)
	out.Name, out.Widget, out.InWidget, out.Set = inst.Name, id, "", inst.Set
	out.Expanded = true
	out.authoredInstance = inst.AuthoredInstanceProperties()
	if inst.Width != (Width{}) {
		out.Width = inst.Width
	}
	if inst.Position != nil {
		out.Position = inst.Position
	}
	if inst.Status != "" {
		out.Status = inst.Status
	}
	if inst.Requires != "" {
		out.Requires = inst.Requires
	}
	if inst.PlatformNote != "" {
		out.PlatformNote = inst.PlatformNote
	}
	if inst.Story != "" {
		out.Story = inst.Story
	}
	out.In = inst.In
	if root.Name != "" {
		renameTarget(out, prefix+"/"+root.Name, inst.Name)
	}
	out.On = append(out.On, inst.On...)
	return out
}

// renameTarget points every on target in the expansion r that names from,
// the widget root as copyRegion prefixed it, at to, the name instantiate
// gives the root instead.
func renameTarget(r *Region, from, to string) {
	fix := func(on []Interaction) {
		for i := range on {
			if on[i].Target == from {
				on[i].Target = to
			}
		}
	}
	Walk([]*Region{r}, func(x *Region, _ string) {
		fix(x.On)
		for _, it := range x.Items {
			fix(it.On)
		}
	})
}

// copyRegion deep-copies r for an instance named prefix of widget id,
// renaming each region prefix/name and applying set by its original name.
func copyRegion(r *Region, prefix, id string, line int, set map[string]WidgetSet) *Region {
	c := *r
	c.Line, c.InWidget = line, id
	if r.Name != "" {
		c.Name = prefix + "/" + r.Name
	}
	if s, ok := set[r.Name]; ok && r.Name != "" {
		if s.HasLabel {
			c.Label = s.Label
		}
		if s.HasTo {
			c.To = s.To
		}
		if s.Params != nil {
			c.Params = maps.Clone(s.Params)
			c.ParamsSource = maps.Clone(s.ParamsSource)
		}
	}
	c.Style = maps.Clone(r.Style)
	c.Children = nil
	for _, ch := range r.Children {
		c.Children = append(c.Children, copyRegion(ch, prefix, id, line, set))
	}
	if r.Item != nil {
		c.Item = copyRegion(r.Item, prefix, id, line, set)
	}
	if r.Empty != nil {
		e := *r.Empty
		c.Empty = &e
	}
	c.On = copyInteractions(r.On, prefix, line)
	c.Items = slices.Clone(r.Items)
	for i := range c.Items {
		c.Items[i].Line = line
		c.Items[i].On = copyInteractions(r.Items[i].On, prefix, line)
	}
	return &c
}

// copyInteractions copies a widget region's on for an instance named
// prefix: a target names a region of the widget, so it is renamed
// prefix/target as that region is.
func copyInteractions(on []Interaction, prefix string, line int) []Interaction {
	if on == nil {
		return nil
	}
	out := slices.Clone(on)
	for i := range out {
		out[i].Line = line
		if out[i].Target != "" {
			out[i].Target = prefix + "/" + out[i].Target
		}
	}
	return out
}
