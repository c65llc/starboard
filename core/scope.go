// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package core

import (
	"io/fs"
	"maps"
	"path"
	"slices"
	"strings"

	"github.com/c65llc/starboard/internal/config"
	"github.com/c65llc/starboard/internal/design"
	"github.com/c65llc/starboard/internal/project"
	"github.com/c65llc/starboard/internal/registry"
	"github.com/c65llc/starboard/internal/rulings"
)

// ScopeResult is which files of a folder a project uses, so a host can read
// only those: starboard.yaml, every file under Content (the content root),
// the files in Read in full, and the files in Present by name alone, as
// lint only checks that they exist (a root's files, which screenFiles are
// globbed among, and each screen's files and screenshots). Read and Present
// are sorted and leave out starboard.yaml and the content root.
//
// Walk and Named say where those files can be, so a host lists only that
// much of the folder: every file under each directory in Walk (sorted,
// none inside another; "." is the whole folder), plus each path in Named
// that is a file (sorted; the files the project names one by one, outside
// Walk, whether or not they exist). Walk is "." alone whenever the project
// may reach anywhere: a root of "." with a pattern that starts with a
// wildcard, or one the CLI would not glob (an absolute pattern, say). Both
// are empty when starboard.yaml does not parse, as the CLI then reads
// nothing else; an invalid content root is left out of Walk.
//
// A Gantry project beside this one is read for the rulings that cite its
// screens (ModelResult.Rulings): gantry.yaml is always in Named, and once
// it is read, the folder its rulings are in is in Walk. Optional is those of
// Read and Walk that the project does without: a host that fails to read one
// leaves it out and goes on.
type ScopeResult struct {
	Content string   `json:"content"`
	Read    []string `json:"read"`
	Present []string `json:"present"`
	Walk    []string `json:"walk"`
	Named   []string `json:"named"`
	// Optional is sorted, and absent with none.
	Optional []string `json:"optional,omitempty"`
}

// Scope says which of f's files the project uses. f is a folder as a host
// lists it: starboard.yaml read, any other file present with or without its
// contents. A host calls it twice: first with starboard.yaml alone read, to
// learn the content root, then with the content root read too, so each
// screen's files and screenshots are known. When starboard.yaml does not
// parse or names an invalid content root (one escaping the project, or
// written with a backslash), Content is the default one, which lint
// reports; nothing is in that content root then, as lint reads none. A content root of "." is the project folder itself: its files
// are then screens.yaml, flows/ and generated/ at the top (see inContent).
func Scope(f Files) (ScopeResult, error) {
	fsys, p, _, err := load(f)
	if err != nil {
		return ScopeResult{}, err
	}
	res := ScopeResult{Content: config.DefaultContent, Read: []string{}, Present: []string{}, Walk: []string{}, Named: []string{}}
	if p == nil {
		return res, nil // the CLI reads nothing more either
	}
	// An invalid content root is "": lint reports it and reads no registry,
	// but still globs the roots and reads the vocabularies.
	content := path.Clean(p.Config.Content)
	if !fs.ValidPath(content) || strings.Contains(content, `\`) {
		content = ""
	} else {
		res.Content = content
	}
	designNames := designFiles(p.Config.Design, fsys)
	res.Walk, res.Named = reach(p.Config, p.Registry, content, designNames)
	if e := p.Config.Extends; e != nil {
		// The vendored copy of the base, which a host with no git reads it
		// from, and the lock it is checked against: every file of the copy
		// counts toward its digest, so the whole folder is walked and read.
		res.Walk = addWalk(res.Walk, project.VendorPath(e.Name))
		if !slices.Contains(res.Named, project.LockFile) && !slices.Contains(res.Walk, ".") {
			res.Named = append(res.Named, project.LockFile)
			slices.Sort(res.Named)
		}
	}
	// The Gantry rulings that cite the screens: gantry.yaml beside
	// starboard.yaml, then the folder it says they are in.
	rulingsDir := ""
	if cfg := f[rulings.ConfigFile]; cfg != "" {
		if dir, ok := rulings.Dir([]byte(cfg)); ok {
			rulingsDir = dir
			wasWalked := slices.Contains(res.Walk, dir) // asked first: addWalk may sort in place
			res.Walk = addWalk(res.Walk, dir)
			if slices.Contains(res.Walk, dir) && !wasWalked {
				res.Optional = append(res.Optional, dir)
			}
			res.Named = slices.DeleteFunc(res.Named, func(name string) bool { return under(name, dir) })
		}
	}
	if !slices.Contains(res.Walk, ".") {
		res.Named = append(res.Named, rulings.ConfigFile)
		slices.Sort(res.Named)
	}
	inScope := func(name string) bool {
		_, ok := f[name]
		return ok && name != config.FileName && !inContent(name, content)
	}

	read := map[string]bool{}
	for _, v := range p.Config.Vocabularies {
		if validName(v.File) && inScope(v.File) {
			read[v.File] = true
		}
	}
	for _, name := range designNames {
		if inScope(name) {
			read[name] = true
		}
	}
	if e := p.Config.Extends; e != nil {
		for name := range f {
			if (name == project.LockFile || under(name, project.VendorPath(e.Name))) && inScope(name) {
				read[name] = true
			}
		}
	}

	for name := range f {
		isRuling := rulingsDir != "" && path.Dir(name) == rulingsDir && path.Ext(name) == ".md"
		if (isRuling || name == rulings.ConfigFile) && inScope(name) && !read[name] {
			read[name] = true
			res.Optional = append(res.Optional, name)
		}
	}
	slices.Sort(res.Optional)

	present := map[string]bool{}
	var roots []string
	for _, plat := range p.Config.Platforms {
		for _, root := range plat.Roots {
			if root == "." || validName(root) {
				roots = append(roots, root)
			}
		}
	}
	for name := range f {
		if inScope(name) && !read[name] && slices.ContainsFunc(roots, func(r string) bool { return r == "." || under(name, r) }) {
			present[name] = true
		}
	}
	for _, s := range p.Registry.Screens {
		for _, files := range s.Files {
			for _, name := range files {
				if inScope(name) && !read[name] {
					present[name] = true
				}
			}
		}
		for _, name := range s.Screenshots {
			if inScope(name) && !read[name] {
				present[name] = true
			}
		}
		for _, c := range s.Comp.Paths() {
			if inScope(c[1]) && !read[c[1]] {
				present[c[1]] = true
			}
		}
	}
	res.Read = append(res.Read, slices.Sorted(maps.Keys(read))...)
	res.Present = append(res.Present, slices.Sorted(maps.Keys(present))...)
	return res, nil
}

// designFiles are the files of a linked design system: airframe.yaml (unless
// design.contract names the file) and the located token contract. A path that
// is not inside the project, or a contract that leaves the design folder, names
// nothing. The contract is located from airframe.yaml's contents, so it is
// named once a host has read that file; a listed file with no contents yet
// names only itself.
func designFiles(d *config.Design, fsys fs.FS) []string {
	if d == nil || !fs.ValidPath(d.Path) || strings.Contains(d.Path, `\`) {
		return nil
	}
	var out []string
	if d.Contract == "" {
		af := path.Join(d.Path, "airframe.yaml")
		out = append(out, af)
		if info, err := fs.Stat(fsys, af); err != nil || info.Size() == 0 {
			return out
		}
	} else if strings.Contains(d.Contract, `\`) {
		return nil
	}
	if contract, err := design.Locate(fsys, *d); err == nil && validName(contract) {
		out = append(out, contract)
	}
	return out
}

// reach is where the project's files can be: the directories to walk
// (everything under the content root and under each root the CLI globs)
// and, outside them, the files the project names (vocabulary files and
// each screen's files and screenshots, plus screens.yaml when the content
// root is the folder itself). A root of "." is walked only as deep as its
// patterns' literal directories; see literalDir.
func reach(cfg *config.Config, reg *registry.Registry, content string, extra []string) (walk, named []string) {
	dirs := map[string]bool{}
	names := map[string]bool{}
	switch content {
	case "":
	case ".":
		dirs["flows"], dirs["generated"], names[registry.FileName] = true, true, true
	default:
		dirs[content] = true
	}
	for _, plat := range cfg.Platforms {
		for _, root := range plat.Roots {
			switch {
			case validName(root):
				dirs[root] = true
			case root == ".":
				for _, pattern := range plat.ScreenFiles {
					dir, ok := literalDir(pattern)
					if !ok {
						return []string{"."}, []string{}
					}
					dirs[dir] = true
				}
			}
		}
	}
	for _, v := range cfg.Vocabularies {
		names[v.File] = true
	}
	for _, name := range extra {
		names[name] = true
	}
	for _, s := range reg.Screens {
		for _, files := range s.Files {
			for _, name := range files {
				names[name] = true
			}
		}
		for _, name := range s.Screenshots {
			names[name] = true
		}
		for _, c := range s.Comp.Paths() {
			names[c[1]] = true
		}
	}

	walk = []string{}
	for _, dir := range slices.Sorted(maps.Keys(dirs)) {
		if !slices.ContainsFunc(walk, func(w string) bool { return under(dir, w) }) {
			walk = append(walk, dir)
		}
	}
	named = []string{}
	for _, name := range slices.Sorted(maps.Keys(names)) {
		if validName(name) && name != config.FileName && !slices.ContainsFunc(walk, func(w string) bool { return under(name, w) }) {
			named = append(named, name)
		}
	}
	return walk, named
}

// literalDir is the directory a screenFiles pattern globbed from the
// project folder stays inside: its leading elements, up to the last one
// or the first holding a wildcard, brace or class. ok is false when that
// is the folder itself, or the pattern is one the CLI does not glob
// (absolute, climbing out with "..", holding a backslash or an empty or
// "." element): the caller then walks everything, which is never wrong.
func literalDir(pattern string) (dir string, ok bool) {
	elems := strings.Split(pattern, "/")
	for _, el := range elems {
		if el == "" || el == "." || el == ".." || strings.Contains(el, `\`) {
			return "", false
		}
	}
	n := 0
	for n < len(elems)-1 && !strings.ContainsAny(elems[n], "*?[]{}") {
		n++
	}
	if n == 0 {
		return "", false
	}
	return strings.Join(elems[:n], "/"), true
}

// addWalk adds dir to walk, a sorted list of directories none inside
// another, unless one already holds it.
func addWalk(walk []string, dir string) []string {
	if slices.ContainsFunc(walk, func(w string) bool { return w == "." || w == dir || under(dir, w) }) {
		return walk
	}
	walk = slices.DeleteFunc(walk, func(w string) bool { return under(w, dir) })
	walk = append(walk, dir)
	slices.Sort(walk)
	return walk
}

// validName reports whether name is a project-relative slash path other
// than the project itself.
func validName(name string) bool {
	return fs.ValidPath(name) && name != "." && !strings.Contains(name, `\`)
}

// inContent reports whether the project file name belongs to the content
// root content ("" for none): anything under it, or, when content is ".", the files a
// content root holds (screens.yaml and everything under flows/ and
// generated/), since the rest of the folder is the app's own.
func inContent(name, content string) bool {
	if content == "." {
		return name == registry.FileName || under(name, "flows") || under(name, "generated")
	}
	return under(name, content)
}

// under reports whether name is inside the directory dir.
func under(name, dir string) bool {
	return strings.HasPrefix(name, dir+"/")
}
