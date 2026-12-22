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

// named are the mappings whose keys are the project's own names, so that a
// widget or region called "to" or "params" is not read as the field.
var named = map[string]bool{"screens": true, "widgets": true, "set": true}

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
	body := renameRefs(d.body, from, to)
	isChanged := body != d.body
	d.body = body
	// A front matter that does not name the screen is not decoded, so one
	// that does not parse is no reason to refuse the rename.
	if d.fm != nil || strings.Contains(d.raw, from) {
		if err := d.decode(id); err != nil {
			return err
		}
		if entry := lookup(d.fm.Content[0], "entry"); entry != nil && entry.Kind == yaml.ScalarNode && entry.Value == from {
			entry.Value = to
			isChanged = true
		}
	}
	if !edited && !isChanged {
		delete(e.docs, id)
	}
	return nil
}

// renameRefs is text with every reference to screen from naming to, whatever
// region or state follows. It reads references as the flow parser does.
func renameRefs(text, from, to string) string {
	var out strings.Builder
	at := 0
	for _, m := range flows.RefPattern.FindAllStringSubmatchIndex(text, -1) {
		start, end := m[4], m[5] // the screen's group
		if text[start:end] != from {
			continue
		}
		out.WriteString(text[at:start] + to)
		at = end
	}
	return out.String() + text[at:]
}
