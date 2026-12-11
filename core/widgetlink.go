// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package core

import (
	"errors"
	"fmt"
	"io/fs"
	"maps"
	"slices"

	"github.com/c65llc/starboard/internal/design"
	"github.com/c65llc/starboard/internal/project"
	"github.com/c65llc/starboard/internal/registry"
)

var (
	// ErrNoContract is returned when the project links no design system,
	// or its token contract cannot be read.
	ErrNoContract = errors.New("the project has no usable design token contract")
	// ErrNotDeclared is returned when the design system declares no tokens
	// for the widget.
	ErrNotDeclared = errors.New("the design system declares no tokens for the widget")
)

// LinkWidget points widget id at the tokens the linked design system
// declared for it (airframe widget declare): each style pick of its own
// regions reads <id>-<region>-<role> where the contract has that token
// for the widget, and the widget's tokens names id. A list's item, which
// has no name, reads <list>-item-<role>. Picks inside an instance of
// another widget are that widget's. The result is Edit's: the files
// changed, none when the widget is linked already. A project with load
// errors is refused with ErrNotLoaded.
func LinkWidget(f Files, id string) (EditResult, error) {
	fsys, p, err := loadClean(f)
	if err != nil {
		return EditResult{}, err
	}
	ops, err := LinkOps(p, fsys, id)
	if err != nil {
		return EditResult{}, err
	}
	return Edit(f, ops)
}

// LinkOps are the edit ops that link widget id of project p, read from
// fsys, to its declared tokens, as LinkWidget describes. A host that
// edits through its own Edit call, such as the MCP server, uses them.
func LinkOps(p *project.Project, fsys fs.FS, id string) ([]EditOp, error) {
	plan, err := PlanLink(p, fsys, id)
	return plan.Ops, err
}

// LinkPlan is what linking a widget does, for a host to report.
type LinkPlan struct {
	// Ops are the edit ops, as LinkOps returns them; none when the widget
	// is linked already.
	Ops []EditOp
	// Picks is how many style picks the ops point at the widget's tokens.
	Picks int
	// SetsTokens is whether the ops also set the widget's tokens to its ID.
	SetsTokens bool
	// Unpicked are the tokens the design system declared for the widget
	// that no style pick of its own regions reads once it is linked,
	// sorted: link changes picks and never adds one, so each is a region
	// or role that was renamed or dropped since airframe widget declare.
	Unpicked []string
}

// PlanLink is LinkOps with what the ops do: how many picks they link,
// whether they set tokens, and the declared tokens left unpicked.
func PlanLink(p *project.Project, fsys fs.FS, id string) (LinkPlan, error) {
	w, ok := p.Registry.Widgets[id]
	if !ok {
		return LinkPlan{}, fmt.Errorf("%w: %s", ErrUnknownWidget, id)
	}
	if w.Base != "" {
		return LinkPlan{}, fmt.Errorf("%w: widget %s is base %q's; link it in the base's repository (starboard widget link there), then run starboard extends update", ErrBaseWidget, id, w.Base)
	}
	if p.Config.Design == nil {
		return LinkPlan{}, fmt.Errorf("%w: starboard.yaml names no design system", ErrNoContract)
	}
	o, _ := openDesign(fsys, *p.Config.Design)
	if o.Contract == nil {
		return LinkPlan{}, fmt.Errorf("%w: build the design system, then retry", ErrNoContract)
	}
	var declared []string
	for name, t := range o.Contract.Tokens {
		if t.Widget == id {
			declared = append(declared, name)
		}
	}
	if len(declared) == 0 {
		return LinkPlan{}, fmt.Errorf("%w %s; run airframe widget declare %s, then airframe build", ErrNotDeclared, id, id)
	}
	plan := LinkPlan{Ops: linkOps(id, w.Layout, "layout", "", o.Contract)}
	plan.Picks = len(plan.Ops)
	picked := map[string]bool{}
	for _, op := range plan.Ops {
		if token, ok := op.Value.(string); ok {
			picked[token] = true
		}
	}
	ownPicks(w.Layout, picked)
	for _, name := range slices.Sorted(slices.Values(declared)) {
		if !picked[name] {
			plan.Unpicked = append(plan.Unpicked, name)
		}
	}
	if w.Tokens != id {
		plan.Ops = append(plan.Ops, EditOp{Op: "set", Widget: id, Key: "tokens", Value: id})
		plan.SetsTokens = true
	}
	return plan, nil
}

// ownPicks adds to picked the tokens the style picks of rs read, leaving
// out the regions of other widgets' instances.
func ownPicks(rs []*registry.Region, picked map[string]bool) {
	for _, r := range rs {
		if r == nil || r.InWidget != "" || r.Widget != "" {
			continue
		}
		for _, token := range r.Style {
			picked[token] = true
		}
		ownPicks(r.Children, picked)
		if r.Item != nil {
			ownPicks([]*registry.Region{r.Item}, picked)
		}
	}
}

// linkOps are the set ops that point the picks in rs, whose list is at,
// at widget id's tokens. item names a list's item, which has no name.
func linkOps(id string, rs []*registry.Region, at, item string, c *design.Contract) []EditOp {
	var ops []EditOp
	for i, r := range rs {
		ops = append(ops, linkRegion(id, r, fmt.Sprintf("%s[%d]", at, i), item, c)...)
	}
	return ops
}

func linkRegion(id string, r *registry.Region, at, fallback string, c *design.Contract) []EditOp {
	if r == nil || r.InWidget != "" || r.Widget != "" {
		// An instance and its parts are their own widget's.
		return nil
	}
	name := r.Name
	if name == "" {
		name = fallback
	}
	var ops []EditOp
	for _, role := range slices.Sorted(maps.Keys(r.Style)) {
		token := id + "-" + name + "-" + role
		if t, ok := c.Tokens[token]; ok && t.Widget == id && name != "" && r.Style[role] != token {
			ops = append(ops, EditOp{Op: "set", Widget: id, Path: at, Key: "style." + role, Value: token})
		}
	}
	ops = append(ops, linkOps(id, r.Children, at+".children", "", c)...)
	if r.Item != nil {
		itemName := ""
		if name != "" {
			itemName = name + "-item"
		}
		ops = append(ops, linkRegion(id, r.Item, at+".item", itemName, c)...)
	}
	return ops
}
