// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package project

import (
	"errors"
	"fmt"
	"io"
	"io/fs"
	"path"
	"slices"

	"github.com/c65llc/starboard/internal/config"
	"github.com/c65llc/starboard/internal/diag"
	"github.com/c65llc/starboard/internal/registry"
)

// BaseInfo describes the base a project extends, as its BaseSource found
// it and the loader read it. Local is the directory read in place of the
// pinned commit, "" when the pin was read: the base repository's working
// tree, which Path is under. Vendored is the project's folder the base was
// read from instead (VendorPath, by the Vendored source), "" otherwise.
// Self, when SelfKnown, is the project's own folder in the base's
// repository (a slash path, "" for its root): the source found that the
// base's repository is the project's own (repo "."). Digest is BaseDigest
// of the files the loader read, and Widgets the base's widget IDs in its
// file order; both are set once the loader has read the base.
type BaseInfo struct {
	Name, Repo, Commit, Path string
	Local, Vendored          string
	Self                     string
	SelfKnown                bool
	Digest                   string
	Widgets                  []string
}

// BaseSource turns a project's extends block into the base repository's
// files: the whole tree from the repository's root, whatever e.Path says,
// except that a source reading the project's vendored copy serves the
// base's folder itself and says so in BaseInfo.Vendored. app is the
// project's own files and appDir its absolute root when known, "" when not.
// A source that cannot supply the base returns a nil FS and at least one
// error diagnostic on starboard.yaml's extends line. The loader closes an
// FS that is an io.Closer.
type BaseSource interface {
	Base(app fs.FS, e *config.Extends, appDir string) (fs.FS, BaseInfo, []diag.Diagnostic)
}

// OnExtends places d (its rule, severity and message set) on
// starboard.yaml's extends line, linked to its rule's page.
func OnExtends(e *config.Extends, d diag.Diagnostic) diag.Diagnostic {
	d.File, d.Path, d.Line, d.Docs = config.FileName, "extends", e.Line, diag.DocsURL(d.Rule)
	return d
}

// invalidBase is an extends-invalid error: the base cannot be used.
func invalidBase(e *config.Extends, format string, a ...any) diag.Diagnostic {
	return OnExtends(e, diag.Diagnostic{Rule: "extends-invalid", Severity: diag.Error,
		Message: e.Label() + ": " + fmt.Sprintf(format, a...)})
}

// where names the base's source in a message: its repository and commit,
// the working tree read in their place, or the vendored copy.
func where(e *config.Extends, info BaseInfo) string {
	switch {
	case info.Vendored != "":
		return "the vendored copy in " + info.Vendored + "/"
	case info.Local != "":
		return "the working tree at " + info.Local
	}
	return fmt.Sprintf("%s at commit %s", e.Repo, e.Commit)
}

// loadBase resolves p's base through src and reads its widgets, recording
// the base on p (Base, BaseFiles). It returns the widget layer for the
// registry, with unavailable set when the base cannot be used, and why: src
// could not supply it, extends.path names no folder, the folder has no
// screens.yaml or one that does not load, it is the project's own content,
// or an override names a widget the base does not define. A stale vendored
// copy (extends-vendor-stale) comes back beside a usable layer, and so do
// src's warnings.
func (p *Project) loadBase(src BaseSource, appDir, content string) (*registry.Base, []diag.Diagnostic, error) {
	e := p.Config.Extends
	unavailable := &registry.Base{Name: e.Name, Unavailable: true}
	fsys, info, ds := src.Base(p.FS, e, appDir)
	if c, ok := fsys.(io.Closer); ok {
		defer func() { _ = c.Close() }()
	}
	if slices.ContainsFunc(ds, func(d diag.Diagnostic) bool { return d.Severity == diag.Error }) {
		return unavailable, ds, nil
	}
	if fsys == nil {
		return unavailable, append(ds, invalidBase(e, "the base could not be read")), nil
	}
	info.Name, info.Repo, info.Commit, info.Path = e.Name, e.Repo, e.Commit, e.Path
	if info.SelfKnown && path.Join(info.Self, content) == path.Clean(path.Join(".", e.Path)) {
		return unavailable, append(ds, invalidBase(e, "repo . with path %s is this project's own content folder; a project cannot extend itself", e.Path)), nil
	}
	if e.Path != "" && info.Vendored == "" {
		fi, err := fs.Stat(fsys, e.Path)
		switch {
		case errors.Is(err, fs.ErrNotExist) || err == nil && !fi.IsDir():
			return unavailable, append(ds, invalidBase(e, "there is no folder %s in %s", e.Path, where(e, info))), nil
		case err != nil:
			return nil, nil, fmt.Errorf("read base %s: %w", e.Path, err)
		}
		if fsys, err = fs.Sub(fsys, e.Path); err != nil { // e.Path is a valid path: config checked it
			return nil, nil, fmt.Errorf("read base %s: %w", e.Path, err)
		}
	}
	data, err := fs.ReadFile(fsys, registry.FileName)
	if errors.Is(err, fs.ErrNotExist) {
		at := "at the root"
		if e.Path != "" && info.Vendored == "" {
			at = "in " + e.Path + "/"
		}
		return unavailable, append(ds, invalidBase(e, "there is no %s %s of %s", registry.FileName, at, where(e, info))), nil
	}
	if err != nil {
		return nil, nil, fmt.Errorf("read base %s: %w", registry.FileName, err)
	}
	reg, rds := registry.Parse(data)
	if len(rds) > 0 {
		for _, d := range rds {
			at := registry.FileName
			if d.Line > 0 {
				at = fmt.Sprintf("%s:%d", at, d.Line)
			}
			ds = append(ds, invalidBase(e, "%s of %s: %s (%s)", at, where(e, info), d.Message, d.Rule))
		}
		return unavailable, ds, nil
	}
	for _, o := range e.Overrides {
		if _, ok := reg.Widgets[o.Widget]; !ok {
			d := invalidBase(e, "extends.overrides names widget %s, which the base does not define; remove the entry", o.Widget)
			d.Line = o.Line
			ds = append(ds, d)
		}
	}
	files := map[string][]byte{registry.FileName: data}
	info.Digest = BaseDigest(files)
	info.Widgets = slices.Clone(reg.WidgetOrder)
	stale, err := vendorChecks(p.FS, e, info)
	if err != nil {
		return nil, nil, err
	}
	ds = append(ds, stale...)
	p.Base, p.BaseFiles = &info, files
	return &registry.Base{Name: e.Name, Widgets: reg.Widgets, Order: reg.WidgetOrder, Overridden: e.Overridden}, ds, nil
}

// checkOverrides is extends-invalid for each override of a base widget the
// project's own screens.yaml does not redefine: the entry overrides
// nothing.
func (p *Project) checkOverrides() []diag.Diagnostic {
	e := p.Config.Extends
	if e == nil || p.Base == nil {
		return nil
	}
	var out []diag.Diagnostic
	for _, o := range e.Overrides {
		w, ok := p.Registry.Widgets[o.Widget]
		if ok && w.Base != "" {
			d := invalidBase(e, "extends.overrides names widget %s, but %s defines no widget %s of its own; remove the entry, or define the widget there", o.Widget, registry.FileName, o.Widget)
			d.Line = o.Line
			out = append(out, d)
		}
	}
	return out
}
