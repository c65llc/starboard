// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package cli

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"maps"
	"path"
	"regexp"
	"slices"
	"strings"

	"github.com/c65llc/starboard/internal/config"
	"github.com/c65llc/starboard/internal/diag"
	"github.com/c65llc/starboard/internal/osfs"
	"github.com/c65llc/starboard/internal/osfs/extends"
	"github.com/c65llc/starboard/internal/osfs/gitfs"
	"github.com/c65llc/starboard/internal/project"
	"github.com/c65llc/starboard/internal/registry"
)

// extendsCommand is extends' entry in Commands.
var extendsCommand = Command{
	Name:    "extends",
	Summary: "Manage the pinned base of shared widgets starboard.yaml extends.",
	Subcommands: []Command{
		{Name: "fetch", Summary: "Fetch the base's repository at the pinned commit into the cache."},
		{Name: "status", Summary: "Print the pin, the cache and the state of the vendored copy."},
		{Name: "vendor", Summary: "Copy the base at the pin into .starboard/base/<name>/ for the web, desktop and VS Code apps."},
		{
			Name:    "update",
			Summary: "Move the pin to another commit and report what changes in the base's widgets.",
			Flags: []Flag{
				{Name: "to", Arg: "R", Summary: "the commit, branch or tag of the base's repository to pin (default: its HEAD)"},
				{Name: "dry-run", Summary: "print the report and the new pin, and write nothing"},
			},
		},
	},
}

// extendsBlock reads starboard.yaml's extends block from the project root,
// with Repo as written. A starboard.yaml that does not parse exits 1, one
// with no extends block 2.
func (inv *invocation) extendsBlock() (*osfs.Dir, *config.Extends, int) {
	d, _, err := inv.root()
	if err != nil {
		return nil, nil, inv.fail(err)
	}
	data, err := fs.ReadFile(d, config.FileName)
	if err != nil {
		_ = d.Close()
		return nil, nil, inv.fail(err)
	}
	cfg, ds := config.Parse(data)
	if cfg == nil || hasErrors(ds) {
		_ = d.Close()
		diag.WriteText(inv.stderr, errorsOnly(ds))
		return nil, nil, ExitFindings
	}
	if cfg.Extends == nil {
		_ = d.Close()
		return nil, nil, inv.fail(errNoExtends)
	}
	return d, cfg.Extends, ExitOK
}

// runExtendsFetch makes sure the cache holds the pinned commit. A fetch
// that fails is the extends-unavailable finding lint would report. A base
// in the project's own repository (repo .) is read from its objects and
// needs no fetch.
func runExtendsFetch(inv *invocation) int {
	if !inv.noArgs() {
		return ExitUsage
	}
	d, e, code := inv.extendsBlock()
	if d == nil {
		return code
	}
	defer func() { _ = d.Close() }()
	if e.Repo == extends.ThisRepo {
		_, _ = fmt.Fprintf(inv.stdout, "%s is in this repository (repo .): it is read from its own objects, with nothing to fetch\n", e.Name)
		return ExitOK
	}
	loc, err := extends.RepoLocation(e.Repo, d.Path())
	if err != nil {
		return inv.fail(err)
	}
	cache, err := extends.CacheDir(loc)
	if err != nil {
		diag.WriteText(inv.stderr, []diag.Diagnostic{extends.Unavailable(e, "(none)", err)})
		return ExitFindings
	}
	was := extends.Cached(loc, e.Commit)
	if _, err := extends.Fetch(loc, e.Commit); err != nil {
		diag.WriteText(inv.stderr, []diag.Diagnostic{extends.Unavailable(e, cache, err)})
		return ExitFindings
	}
	if was {
		_, _ = fmt.Fprintf(inv.stdout, "%s %s is already cached in %s\n", e.Name, e.Commit, cache)
		return ExitOK
	}
	_, _ = fmt.Fprintf(inv.stdout, "fetched %s %s into %s\n", e.Name, e.Commit, cache)
	return ExitOK
}

// runExtendsStatus prints the base's name, repository, pin and folder, the
// cache and whether it holds the pin, any working tree read in its place,
// and the vendored copy's state: none, current (it matches the lock and the
// lock the pin) or stale, as lint would say.
func runExtendsStatus(inv *invocation) int {
	if !inv.noArgs() {
		return ExitUsage
	}
	d, e, code := inv.extendsBlock()
	if d == nil {
		return code
	}
	defer func() { _ = d.Close() }()
	cache, cached := "none (repo . is read from this repository's own objects)", "-"
	if e.Repo != extends.ThisRepo {
		loc, err := extends.RepoLocation(e.Repo, d.Path())
		if err == nil {
			cache, err = extends.CacheDir(loc)
		}
		if err != nil {
			cache = "none (" + err.Error() + ")"
		}
		cached = "no"
		switch {
		case gitfs.Denied():
			cached = "unknown (git access is turned off: " + gitfs.DenyEnv + " is set)"
		case err == nil && extends.Cached(loc, e.Commit):
			cached = "yes"
		}
	}
	local := "none"
	if dir := extends.LocalDir(); dir != "" {
		local = dir + " (STARBOARD_EXTENDS_DIR: the base repository's working tree, read in place of the pin)"
	}
	vendored := "none (run starboard extends vendor for the web, desktop and VS Code apps)"
	files, err := project.VendoredFiles(d, e.Name)
	if err != nil {
		return inv.fail(err)
	}
	if files != nil {
		vendored = project.VendorPath(e.Name) + "/, current"
		p, ds, err := project.Load(d) // as a build with no git reads it: the copy against the lock
		if err != nil {
			return inv.fail(err)
		}
		if p == nil || slices.ContainsFunc(ds, func(d diag.Diagnostic) bool { return strings.HasPrefix(d.Rule, "extends-") && d.Severity == diag.Error }) {
			vendored = project.VendorPath(e.Name) + "/, stale (run starboard extends vendor; starboard lint says why)"
		}
	}
	pathLine := ""
	if e.Path != "" {
		pathLine = "path: " + e.Path + "\n"
	}
	_, _ = fmt.Fprintf(inv.stdout, "name: %s\nrepo: %s\ncommit: %s\n%scache: %s\ncached: %s\nlocal: %s\nvendored: %s\n",
		e.Name, e.Repo, e.Commit, pathLine, cache, cached, local, vendored)
	return ExitOK
}

// runExtendsVendor writes the base, as the loader reads it at the pin,
// into the project's vendored copy (project.VendorPath) and the lock that
// records its digest, so a build of Starboard with no git (the web,
// desktop and VS Code apps) reads the base from there. A base read from a
// working tree is refused (exit 2): the copy must be the pin's. A project
// whose base does not load exits 1 and writes nothing.
func runExtendsVendor(inv *invocation) int {
	if !inv.noArgs() {
		return ExitUsage
	}
	if local := extends.LocalDir(); local != "" {
		return inv.fail(fmt.Errorf("STARBOARD_EXTENDS_DIR=%s reads the base from a working tree, so the pin is not in use; unset it to vendor the pin", local))
	}
	d, p, ds, err := inv.load()
	if err != nil {
		return inv.fail(err)
	}
	defer func() { _ = d.Close() }()
	if p == nil {
		diag.WriteText(inv.stderr, errorsOnly(ds))
		return ExitFindings
	}
	if code := inv.needExtends(p, ds); code != ExitOK {
		return code
	}
	if p.Base == nil {
		_, _ = fmt.Fprintf(inv.stderr, "starboard extends vendor: the base does not load, so nothing was written:\n")
		diag.WriteText(inv.stderr, baseErrors(ds))
		return ExitFindings
	}
	return inv.vendor(d, p)
}

// errNoExtends is the refusal of an extends command in a project whose
// starboard.yaml has no extends block.
var errNoExtends = errors.New("starboard.yaml has no extends block; add one naming the base (see https://starboard.uijig.com/guides/extends/)")

// needExtends is ExitOK when p's starboard.yaml has a usable extends
// block. A block with errors prints them and is exit 1; no block, exit 2.
func (inv *invocation) needExtends(p *project.Project, ds []diag.Diagnostic) int {
	switch {
	case p.Config.Extends != nil:
		return ExitOK
	case p.Config.ExtendsBroken:
		diag.WriteText(inv.stderr, baseErrors(ds))
		return ExitFindings
	}
	return inv.fail(errNoExtends)
}

// baseErrors are the errors in ds about the base: the extends- rules'.
func baseErrors(ds []diag.Diagnostic) []diag.Diagnostic {
	return slices.DeleteFunc(errorsOnly(ds), func(d diag.Diagnostic) bool { return !strings.HasPrefix(d.Rule, "extends-") })
}

// vendor makes d's vendored copy of p's base hold exactly the files the
// loader read from it, writing each that differs and removing any other
// file there, and writes the lock, which records their digest. It refuses
// a base read from a working tree.
func (inv *invocation) vendor(d *osfs.Dir, p *project.Project) int {
	if p.Base.Local != "" {
		return inv.fail(fmt.Errorf("the base was read from the working tree at %s, not from the pinned commit %s, so it cannot be vendored; fetch the pin first (see https://starboard.uijig.com/rules/extends-local/)", p.Base.Local, p.Base.Commit))
	}
	vdir := project.VendorPath(p.Base.Name)
	want := map[string][]byte{}
	for name, b := range p.BaseFiles {
		want[vdir+"/"+name] = b
	}
	have, err := project.VendoredFiles(d, p.Base.Name)
	if err != nil {
		return inv.fail(err)
	}
	changed := 0
	for _, rel := range slices.Sorted(maps.Keys(have)) {
		if _, ok := want[vdir+"/"+rel]; ok {
			continue
		}
		if err := d.Remove(vdir + "/" + rel); err != nil {
			return inv.fail(err)
		}
		for dir := path.Dir(vdir + "/" + rel); dir != vdir && dir != "."; dir = path.Dir(dir) {
			if err := d.RemoveEmptyDir(dir); err != nil {
				return inv.fail(err)
			}
		}
		changed++
	}
	for _, name := range slices.Sorted(maps.Keys(want)) {
		if old, ok := have[strings.TrimPrefix(name, vdir+"/")]; ok && bytes.Equal(old, want[name]) {
			continue
		}
		if err := d.WriteFile(name, want[name]); err != nil {
			return inv.fail(err)
		}
		changed++
	}
	lock := project.LockFor(*p.Base)
	if old, err := fs.ReadFile(d, project.LockFile); err != nil || !bytes.Equal(old, lock) {
		if err := d.WriteFile(project.LockFile, lock); err != nil {
			return inv.fail(err)
		}
		_, _ = fmt.Fprintln(inv.stdout, "wrote", project.LockFile)
	}
	if changed == 0 {
		_, _ = fmt.Fprintf(inv.stdout, "%s/ already holds %s at %s (%d file%s, %s)\n", vdir, p.Base.Name, p.Base.Commit, len(want), plural(len(want)), p.Base.Digest)
		return ExitOK
	}
	_, _ = fmt.Fprintf(inv.stdout, "vendored %s at %s into %s/ (%d file%s, %s); commit it with %s\n", p.Base.Name, p.Base.Commit, vdir, len(want), plural(len(want)), p.Base.Digest, project.LockFile)
	return ExitOK
}

// runExtendsUpdate moves the pin to --to (default: the HEAD of the base's
// repository): it loads the project with the base at the target, reports
// the base widgets added, removed and changed and the project's instances
// of each removed one, then rewrites extends.commit, unless --dry-run, and
// refreshes a vendored copy. A ref that does not resolve exits 2; a project
// whose base does not load at the target exits 1 and writes nothing.
func runExtendsUpdate(inv *invocation) int {
	if !inv.noArgs() {
		return ExitUsage
	}
	if local := extends.LocalDir(); local != "" {
		return inv.fail(fmt.Errorf("STARBOARD_EXTENDS_DIR=%s reads the base from a working tree, so the pin is not in use; unset it to update the pin", local))
	}
	d, p, ds, err := inv.load()
	if err != nil {
		return inv.fail(err)
	}
	defer func() { _ = d.Close() }()
	if p == nil {
		diag.WriteText(inv.stderr, errorsOnly(ds))
		return ExitFindings
	}
	if code := inv.needExtends(p, ds); code != ExitOK {
		return code
	}
	e := p.Config.Extends
	ref := inv.value("to")
	if ref == "" {
		ref = "HEAD"
	}
	loc, err := extends.RepoLocation(e.Repo, d.Path())
	if err != nil {
		return inv.fail(err)
	}
	to, err := extends.Resolve(loc, ref)
	if err != nil {
		return inv.fail(err)
	}
	if to == e.Commit {
		_, _ = fmt.Fprintf(inv.stdout, "%s is already at %s (%s); nothing to update\n", e.Name, to, ref)
		return ExitOK
	}
	next, nds, err := project.LoadWith(d, extends.Source{Commit: to}, d.Path())
	if err != nil {
		return inv.fail(err)
	}
	if next == nil || next.Base == nil {
		_, _ = fmt.Fprintf(inv.stderr, "starboard extends update: the base does not load at %s (%s); the pin is unchanged:\n", to, ref)
		diag.WriteText(inv.stderr, baseErrors(nds))
		return ExitFindings
	}
	writeWidgetChanges(inv, p, next, e.Name, e.Commit, to, ref)
	if *inv.bools["dry-run"] {
		_, _ = fmt.Fprintf(inv.stdout, "\nwould set extends.commit %s → %s in %s (dry run: nothing written)\n", e.Commit, to, config.FileName)
		return ExitOK
	}
	out, err := config.Repin(p.Sources[config.FileName], e.Commit, to)
	if err != nil {
		return inv.fail(err)
	}
	if err := d.WriteFile(config.FileName, out); err != nil {
		return inv.fail(err)
	}
	_, _ = fmt.Fprintf(inv.stdout, "\n%s: extends.commit %s → %s\n", config.FileName, e.Commit, to)
	// A vendored copy follows the pin, so it is not left stale.
	if have, err := project.VendoredFiles(d, e.Name); err != nil {
		return inv.fail(err)
	} else if have != nil {
		next.Base.Commit = to
		if code := inv.vendor(d, next); code != ExitOK {
			return code
		}
	}
	_, _ = fmt.Fprintln(inv.stdout, "run starboard lint next.")
	return ExitOK
}

// lineField matches a Line field in a widget's JSON, which moves when a
// line is added above it and changes nothing it draws.
var lineField = regexp.MustCompile(`"Line":\d+`)

// widgetBody is base widget w as compared across commits: everything but
// its line numbers and its base's name.
func widgetBody(w *registry.Widget) string {
	c := *w
	c.Line, c.Base = 0, ""
	b, _ := json.Marshal(c) // plain structs, strings and slices always marshal
	return lineField.ReplaceAllString(string(b), "")
}

// writeWidgetChanges prints how the base's widgets differ between the
// project's pin (before) and the target (after): those added, removed and
// changed, and, for a removed one the project uses, its instances' count.
func writeWidgetChanges(inv *invocation, before, after *project.Project, name, from, to, ref string) {
	old, now := map[string]string{}, map[string]string{}
	if before.Base != nil { // nil when the old pin cannot be read
		for _, id := range before.Base.Widgets {
			if w := before.Registry.Widgets[id]; w != nil {
				old[id] = widgetBody(w)
			}
		}
	}
	for _, id := range after.Base.Widgets {
		if w := after.Registry.Widgets[id]; w != nil {
			now[id] = widgetBody(w)
		}
	}
	var added, removed, changed []string
	for _, id := range slices.Sorted(maps.Keys(now)) {
		if b, ok := old[id]; !ok {
			added = append(added, id)
		} else if b != now[id] {
			changed = append(changed, id)
		}
	}
	for _, id := range slices.Sorted(maps.Keys(old)) {
		if _, ok := now[id]; !ok {
			removed = append(removed, id)
		}
	}
	w := inv.stdout
	_, _ = fmt.Fprintf(w, "%s: %s → %s (%s)\n", name, short(from), short(to), ref)
	if len(added)+len(removed)+len(changed) == 0 {
		_, _ = fmt.Fprintln(w, "the base's widgets are unchanged")
		return
	}
	uses := instanceCounts(before.Registry)
	list := func(what string, ids []string, note func(string) string) {
		if len(ids) == 0 {
			return
		}
		_, _ = fmt.Fprintf(w, "%s:\n", what)
		for _, id := range ids {
			_, _ = fmt.Fprintf(w, "  %s%s\n", id, note(id))
		}
	}
	none := func(string) string { return "" }
	used := func(id string) string {
		if n := uses[id]; n > 0 {
			return fmt.Sprintf(" (%d instance%s in this project will be widget-unknown)", n, plural(n))
		}
		return ""
	}
	list("added", added, none)
	list("removed", removed, used)
	list("changed", changed, func(id string) string {
		if n := uses[id]; n > 0 {
			return fmt.Sprintf(" (%d instance%s in this project)", n, plural(n))
		}
		return ""
	})
}

// instanceCounts is how many instances of each widget reg's screens and
// own widgets hold, written in screens.yaml (not those inside a base
// widget).
func instanceCounts(reg *registry.Registry) map[string]int {
	out := map[string]int{}
	count := func(rs []*registry.Region) {
		registry.Walk(rs, func(r *registry.Region, _ string) {
			if r.Widget != "" && r.InWidget == "" {
				out[r.Widget]++
			}
		})
	}
	for _, id := range reg.WidgetOrder {
		count(reg.Widgets[id].Layout)
	}
	for _, id := range reg.Order {
		s := reg.Screens[id]
		count(s.Layout)
		for _, ff := range slices.Sorted(maps.Keys(s.Layouts)) {
			count(s.Layouts[ff])
		}
	}
	return out
}

// short is a commit's first 12 characters.
func short(commit string) string { return commit[:min(12, len(commit))] }

func plural(n int) string {
	if n == 1 {
		return ""
	}
	return "s"
}
