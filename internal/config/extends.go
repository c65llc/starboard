// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package config

import (
	"fmt"
	"path"
	"regexp"
	"strings"

	"go.yaml.in/yaml/v3"

	"github.com/c65llc/starboard/internal/yamlx"
)

// VendorDir is the folder of a project that holds the vendored copy of the
// base it extends: base shell's files are under .starboard/base/shell/.
// The project's own content may not live there.
const VendorDir = ".starboard/base"

// Extends is the extends block: a base folder of widgets pinned to one
// commit of a git repository. Repo is where git finds it, as written: a URL,
// a path (relative to the project root), or "." for the repository the
// project is in. Commit is the full commit SHA. Path is the folder holding
// the base's screens.yaml inside the repository, a clean slash path such as
// "design/shell", or "" for the repository's root. Overrides are the base
// widgets the project deliberately redefines, in file order. Line is the
// line of the extends key.
type Extends struct {
	Name, Repo, Commit string
	Path               string
	Overrides          []Override
	Line               int
}

// Override records a deliberate redefinition of one base widget by a
// widget of the same ID in the project's own screens.yaml, and why.
type Override struct {
	Widget, Reason string
	Line           int // line of the list item
}

// Overridden reports whether the project overrides the base widget id.
func (e *Extends) Overridden(id string) bool {
	for _, o := range e.Overrides {
		if o.Widget == id {
			return true
		}
	}
	return false
}

// Label names the base in a message: base "shell", with its folder in the
// repository when it has one (base "shell" (path design/shell)).
func (e *Extends) Label() string {
	if e.Path == "" {
		return fmt.Sprintf("base %q", e.Name)
	}
	return fmt.Sprintf("base %q (path %s)", e.Name, e.Path)
}

// The forms of extends.name and extends.commit.
var (
	BaseNamePattern = regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*$`)
	CommitPattern   = regexp.MustCompile(`^[0-9a-f]{40}$`)
)

var (
	extendsKeys  = map[string]bool{"name": true, "repo": true, "commit": true, "path": true, "overrides": true}
	overrideKeys = map[string]bool{"widget": true, "reason": true}
	driveLetter  = regexp.MustCompile(`^[A-Za-z]:`)
)

// extends reads the extends block. Every shape problem in it is
// extends-invalid, not config-invalid, so one block reports under one
// family of rules. A block with any problem is left out of the Config, so
// nothing is fetched for it.
func (p *parser) extends(e *yamlx.Entry, cfg *Config) {
	x := parser{yamlx.Parser{File: p.File, Invalid: "extends-invalid"}}
	defer func() {
		p.Diags = append(p.Diags, x.Diags...)
		cfg.ExtendsBroken = cfg.Extends == nil // set only when the block has no error
	}()
	if yamlx.IsNull(e.V) {
		x.Invalidf(e.V, e.Field, "extends must be a mapping with name, repo and commit")
		return
	}
	fields, ok := x.Mapping(e.V, e.Field, extendsKeys)
	if !ok {
		return
	}
	ext := &Extends{Line: e.K.Line}
	got := map[string]bool{}
	for _, f := range fields {
		got[f.Key] = true
		switch f.Key {
		case "name":
			if v, ok := x.Str(f.V, f.Field); ok {
				if !BaseNamePattern.MatchString(v) {
					x.Invalidf(f.V, f.Field, "extends.name %s must be lowercase letters and digits, in words joined by hyphens, such as app-shell", v)
					continue
				}
				ext.Name = v
			}
		case "repo":
			ext.Repo, _ = x.Str(f.V, f.Field)
		case "commit":
			if f.V.Kind == yaml.ScalarNode && (f.V.Tag == "!!int" || f.V.Tag == "!!float") {
				x.Invalidf(f.V, f.Field, "extends.commit %s is read as a number; quote it", f.V.Value)
				continue
			}
			if v, ok := x.Str(f.V, f.Field); ok {
				if !CommitPattern.MatchString(v) {
					x.Invalidf(f.V, f.Field, "extends.commit %s must be a full 40-character lowercase commit SHA; git rev-parse <ref> prints it", v)
					continue
				}
				ext.Commit = v
			}
		case "path":
			if v, ok := x.Str(f.V, f.Field); ok {
				if msg := checkBasePath(v); msg != "" {
					x.Invalidf(f.V, f.Field, "%s", msg)
					continue
				}
				ext.Path = v
			}
		case "overrides":
			ext.Overrides = x.overrides(f)
		}
	}
	for _, k := range []string{"name", "repo", "commit"} {
		if !got[k] {
			x.Invalidf(e.V, e.Field, "extends.%s is required", k)
		}
	}
	if len(x.Diags) == 0 {
		cfg.Extends = ext
	}
}

// overrides reads extends.overrides: a list of {widget, reason}, each
// widget once, each with a reason.
func (p *parser) overrides(f yamlx.Entry) []Override {
	if yamlx.IsNull(f.V) {
		return nil
	}
	if f.V.Kind != yaml.SequenceNode {
		p.Invalidf(f.V, f.Field, "%s must be a list of {widget, reason}", f.Field)
		return nil
	}
	var out []Override
	seen := map[string]int{}
	for i, item := range f.V.Content {
		at := fmt.Sprintf("%s[%d]", f.Field, i)
		if yamlx.IsNull(item) {
			p.Invalidf(item, at, "%s must be a mapping with widget and reason", at)
			continue
		}
		fields, ok := p.Mapping(item, at, overrideKeys)
		if !ok {
			continue
		}
		o := Override{Line: item.Line}
		got := map[string]bool{}
		for _, of := range fields {
			got[of.Key] = true
			v, _ := p.Str(of.V, of.Field)
			if of.Key == "widget" {
				o.Widget = v
			} else {
				o.Reason = strings.TrimSpace(v)
				if v != "" && o.Reason == "" {
					p.Invalidf(of.V, of.Field, "%s must say why the project redefines the widget", of.Field)
				}
			}
		}
		for _, k := range []string{"widget", "reason"} {
			if !got[k] {
				p.Invalidf(item, at, "%s.%s is required", at, k)
			}
		}
		if o.Widget == "" {
			continue
		}
		if first, dup := seen[o.Widget]; dup {
			p.Invalidf(item, at, "widget %s is already overridden on line %d", o.Widget, first)
			continue
		}
		seen[o.Widget] = item.Line
		out = append(out, o)
	}
	return out
}

// checkBasePath is why v cannot be extends.path, or "": it must be a clean
// relative slash path inside the repository, and not "." (the root is
// written by leaving path out).
func checkBasePath(v string) string {
	clean := path.Clean(v)
	switch {
	case clean == ".":
		return fmt.Sprintf("extends.path %s names the repository's root; leave path out for a base at the root", v)
	case strings.Contains(v, `\`) || driveLetter.MatchString(v) || path.IsAbs(v) ||
		clean != v || clean == ".." || strings.HasPrefix(clean, "../"):
		return fmt.Sprintf("extends.path %s must be a clean slash path inside the base's repository, relative to its root, such as design/shell", v)
	}
	return ""
}

// contentOutsideVendor reports a content root inside VendorDir, where the
// vendored bases live: the project's own screens there would pass for a
// base's.
func (p *parser) contentOutsideVendor(entries []yamlx.Entry, cfg *Config) {
	c := path.Clean(cfg.Content)
	if c != VendorDir && !strings.HasPrefix(c, VendorDir+"/") && c != ".starboard" {
		return
	}
	for _, e := range entries {
		if e.Key == "content" {
			p.Invalidf(e.V, e.Field, "content %s is inside %s/, which holds the vendored copies of extended bases; keep the project's content elsewhere", cfg.Content, VendorDir)
		}
	}
}
