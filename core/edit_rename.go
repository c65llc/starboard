// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package core

import (
	"fmt"
	"maps"
	"slices"
	"strings"

	"go.yaml.in/yaml/v3"

	"github.com/c65llc/starboard/internal/flows"
	"github.com/c65llc/starboard/internal/registry"
)

// renameScreen gives screen from the ID to, and rewrites what names it: the
// registry's links, the references in the flows' bodies and their entries.
func (e *editor) renameScreen(from, to string, f Files) error {
	screens, err := e.screens()
	if err != nil {
		return err
	}
	i := pairIndex(screens, from)
	switch {
	case i < 0:
		return unknown(ErrUnknownScreen, from, mapKeys(screens))
	case !registry.IDPattern.MatchString(to):
		return fmt.Errorf("%w: a screen ID is two or more lowercase words joined with dots, such as trip.timeline; not %q", ErrBadEdit, to)
	case to == from:
		return nil
	case pairIndex(screens, to) >= 0:
		return fmt.Errorf("%w: screen %s already exists", ErrBadEdit, to)
	}
	screens.Content[i].Value = to
	relink(e.reg.Content[0], false, from, to)
	for _, id := range slices.Sorted(maps.Keys(e.flows)) {
		if err := e.renameInFlow(id, from, to, f); err != nil {
			return err
		}
	}
	return nil
}

// renameRegion gives the region of screen at path the name to, and rewrites
// what names it: the same region in the screen's other layouts, the targets
// of the screen's interactions, and the references in the flows' bodies. A
// region written in one layout and its override is one region to a flow, so
// it keeps one name. When a layout has two regions of the old name, only the
// one at path is renamed.
func (e *editor) renameRegion(screen, path, to string, f Files) error {
	screens, err := e.screens()
	if err != nil {
		return err
	}
	i := pairIndex(screens, screen)
	switch {
	case i < 0:
		return unknown(ErrUnknownScreen, screen, mapKeys(screens))
	case screens.Content[i+1].Kind != yaml.MappingNode:
		return fmt.Errorf("%w: screen %s is not a mapping", ErrBadEdit, screen)
	case !registry.RegionPattern.MatchString(to):
		return fmt.Errorf("%w: a region name is lowercase words joined with dashes, such as save-button; not %q", ErrBadEdit, to)
	}
	node := screens.Content[i+1]
	t, err := resolve(node, screen, path)
	if err != nil {
		return err
	}
	if t.kind != regionKind {
		return fmt.Errorf("%w: %s names no region to rename", ErrBadPath, path)
	}
	from := ""
	if name := lookup(t.node, "region"); name != nil {
		from = name.Value
	}
	if from == to {
		return nil
	}
	layouts := layoutsOf(node)
	for _, layout := range layouts {
		if countRegions(layout, to) > 0 {
			return fmt.Errorf("%w: screen %s already has a region called %s", ErrBadEdit, screen, to)
		}
	}
	// Two regions of one layout with the same name are a mistake that this
	// rename repairs. What refers to the name could mean either of them, so it
	// stays with the one that keeps it.
	isShared := slices.ContainsFunc(layouts, func(layout *yaml.Node) bool { return countRegions(layout, from) > 1 })
	if from == "" || isShared {
		return setKey(t.node, "region", to)
	}
	for _, layout := range layouts {
		renameRegionIn(layout, from, to)
	}
	for _, id := range slices.Sorted(maps.Keys(e.flows)) {
		if err := e.renameInBody(id, f, func(m refSpans) (int, int, string) { return m.renamedRegion(screen, from, to) }); err != nil {
			return err
		}
	}
	return nil
}

// layoutsOf is the top level of every layout screen has: the default one and
// each form factor's.
func layoutsOf(screen *yaml.Node) []*yaml.Node {
	var out []*yaml.Node
	if l := lookup(screen, "layout"); l != nil {
		out = append(out, l)
	}
	if all := lookup(screen, "layouts"); all != nil && all.Kind == yaml.MappingNode {
		for i := 1; i < len(all.Content); i += 2 {
			out = append(out, all.Content[i])
		}
	}
	return out
}

// eachRegion calls do with every region mapping, and every navigation
// entry, written in a layout. What an instance sets belongs to its widget,
// whose names are not the screen's.
func eachRegion(list *yaml.Node, do func(*yaml.Node)) {
	if list == nil || list.Kind != yaml.SequenceNode {
		return
	}
	for _, region := range list.Content {
		if region.Kind != yaml.MappingNode {
			continue
		}
		do(region)
		eachRegion(lookup(region, "children"), do)
		eachRegion(lookup(region, "items"), do)
		if item := lookup(region, "item"); item != nil {
			eachRegion(&yaml.Node{Kind: yaml.SequenceNode, Content: []*yaml.Node{item}}, do)
		}
	}
}

// countRegions is how many regions of layout are called name.
func countRegions(layout *yaml.Node, name string) int {
	count := 0
	eachRegion(layout, func(region *yaml.Node) {
		if n := lookup(region, "region"); n != nil && n.Value == name {
			count++
		}
	})
	return count
}

// renameRegionIn renames region from in layout, with the interactions that
// reveal or scroll to it, or to a region inside it when it is an instance.
func renameRegionIn(layout *yaml.Node, from, to string) {
	rename := func(n *yaml.Node) {
		if n != nil && n.Kind == yaml.ScalarNode {
			if name, ok := renamedWithin(n.Value, from, to); ok {
				n.Value = name
			}
		}
	}
	eachRegion(layout, func(region *yaml.Node) {
		rename(lookup(region, "region"))
		if on := lookup(region, "on"); on != nil && on.Kind == yaml.SequenceNode {
			for _, entry := range on.Content {
				if entry.Kind == yaml.MappingNode {
					rename(lookup(entry, "target"))
				}
			}
		}
	})
}

// renamedWithin is name after region from became to, when name is that
// region or one inside its instance (from/part).
func renamedWithin(name, from, to string) (string, bool) {
	rest, ok := strings.CutPrefix(name, from)
	if !ok || rest != "" && rest[0] != '/' {
		return name, false
	}
	return to + rest, true
}

// named are the mappings whose keys are the project's own names, so that a
// widget, region or form factor called "to" or "params" is not read as the
// field.
var named = map[string]bool{"screens": true, "widgets": true, "set": true, "layouts": true}

// relink points every link to screen from under n at to. A link is a "to"
// key anywhere but under params, whose keys are the link's parameters.
// isNamed says that n's own keys are names, not fields.
func relink(n *yaml.Node, isNamed bool, from, to string) {
	if n.Kind != yaml.MappingNode {
		for _, c := range n.Content {
			relink(c, false, from, to)
		}
		return
	}
	for i := 0; i+1 < len(n.Content); i += 2 {
		key, val := n.Content[i].Value, n.Content[i+1]
		switch {
		case isNamed:
			relink(val, false, from, to)
		case key == "params":
		case key == "to" && val.Kind == yaml.ScalarNode && val.Value == from:
			val.Value = to
		default:
			relink(val, named[key], from, to)
		}
	}
}

// renameInFlow follows the rename in flow id, leaving a flow that does not
// name the screen untouched.
func (e *editor) renameInFlow(id, from, to string, f Files) error {
	_, edited := e.docs[id]
	d, err := e.flow(id, f)
	if err != nil {
		return err
	}
	isChanged := d.renameRefs(func(m refSpans) (int, int, string) { return m.renamedScreen(from, to) })
	isEntry, err := d.renameEntry(id, from, to)
	if err != nil {
		return err
	}
	isChanged = isChanged || isEntry
	if !edited && !isChanged {
		delete(e.docs, id)
	}
	return nil
}

// renameInBody follows a rename in the body of flow id alone, leaving a flow
// it does not change untouched.
func (e *editor) renameInBody(id string, f Files, renamed renaming) error {
	_, edited := e.docs[id]
	d, err := e.flow(id, f)
	if err != nil {
		return err
	}
	if !d.renameRefs(renamed) && !edited {
		delete(e.docs, id)
	}
	return nil
}

// renameEntry follows the rename in d's entry, and reports whether it named
// the screen. A front matter that does not is kept as it is written, and one
// that does not parse is a reason to refuse only when the screen is in it.
func (d *flowDoc) renameEntry(id, from, to string) (bool, error) {
	fm := d.fm
	if fm == nil {
		if !d.hasFM {
			return false, nil
		}
		var err error
		if fm, err = mappingDoc(d.raw, "the front matter of "+id); err != nil {
			if strings.Contains(d.raw, from) {
				return false, err
			}
			return false, nil
		}
	}
	entry := lookup(fm.Content[0], "entry")
	if entry == nil || entry.Kind != yaml.ScalarNode || entry.Value != from {
		return false, nil
	}
	entry.Value = to
	d.fm = fm
	return true, nil
}

// refSpans is one reference on a line, by its submatch offsets in
// flows.RefPattern.
type refSpans struct {
	line string
	at   []int
}

// renaming says which part of a reference changes, and to what: a start and
// end in its line. The start is negative when none of it does.
type renaming func(refSpans) (start, end int, text string)

func (m refSpans) renamedScreen(from, to string) (int, int, string) {
	start, end := m.at[4], m.at[5] // the screen's group
	if m.line[start:end] != from {
		return -1, -1, ""
	}
	return start, end, to
}

func (m refSpans) renamedRegion(screen, from, to string) (int, int, string) {
	start, end := m.at[6], m.at[7] // the region's group
	if start < 0 || m.line[m.at[4]:m.at[5]] != screen {
		return -1, -1, ""
	}
	name, ok := renamedWithin(m.line[start:end], from, to)
	if !ok {
		return -1, -1, ""
	}
	return start, end, name
}

// renameRefs rewrites the references in d's body that renamed changes, and
// reports whether there were any. It reads references where the flow parser
// does: in the text, in the path and in mermaid diagrams, not in other
// fences.
func (d *flowDoc) renameRefs(renamed renaming) bool {
	lines := strings.Split(d.body, "\n")
	fence, block, screen := "", "", ""
	for i, line := range lines {
		if fence != "" {
			switch {
			case flows.IsFenceClose(line, fence):
				fence = ""
			case block == flows.BlockInfo:
				if id, ok := flows.PlaceOf(line); ok {
					screen = id
				}
				lines[i] = renameLineRefs(renameLineRegion(line, screen, renamed), renamed)
			case strings.EqualFold(block, "mermaid"):
				lines[i] = renameLineRefs(line, renamed)
			}
			continue
		}
		if run, info, ok := flows.OpenFence(line); ok {
			fence, block, screen = run, info, ""
			continue
		}
		lines[i] = renameLineRefs(line, renamed)
	}
	body := strings.Join(lines, "\n")
	isChanged := body != d.body
	d.body = body
	return isChanged
}

// renameLineRegion rewrites the region a move in a path starts with, which
// is written without its screen, screen.
func renameLineRegion(line, screen string, renamed renaming) string {
	start, end, ok := flows.RegionOf(line)
	if !ok || screen == "" {
		return line
	}
	full := "@" + screen + line[start-1:end]
	m := flows.RefPattern.FindStringSubmatchIndex(full)
	if from, _, name := renamed(refSpans{line: full, at: m}); from == m[6] {
		return line[:start] + name + line[end:]
	}
	return line
}

func renameLineRefs(line string, renamed renaming) string {
	var out strings.Builder
	at := 0
	for _, m := range flows.RefPattern.FindAllStringSubmatchIndex(line, -1) {
		start, end, text := renamed(refSpans{line: line, at: m})
		if start < 0 {
			continue
		}
		out.WriteString(line[at:start] + text)
		at = end
	}
	return out.String() + line[at:]
}
