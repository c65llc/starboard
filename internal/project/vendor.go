// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package project

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"maps"
	"path"
	"slices"
	"strings"

	"github.com/c65llc/starboard/internal/config"
	"github.com/c65llc/starboard/internal/diag"
	"github.com/c65llc/starboard/internal/registry"
)

// VendorDir is the folder of a project that holds the vendored copy of the
// base it extends, which starboard extends vendor writes: base shell's
// files, as the loader reads them from the base's folder at the pinned
// commit, are under .starboard/base/shell/. A build of Starboard with no
// git (the WebAssembly core, in the web, desktop and VS Code apps) reads
// the base from there; the CLI reads it from git and checks the copy
// matches.
const VendorDir = config.VendorDir

// LockFile is the lock starboard extends vendor writes at the root of a
// project that extends a base. It records the pin and the digest of the
// base's files, which a vendored copy is checked against.
const LockFile = "starboard.lock.json"

// VendorPath is the folder of the vendored copy of base name.
func VendorPath(name string) string { return VendorDir + "/" + name }

// InVendor reports whether p, a slash path from the project's root, is in
// VendorDir: never the project's own file, so its discovery (screenFiles
// globs) leaves it out and no host writes there.
func InVendor(p string) bool {
	return strings.HasPrefix(path.Clean(p)+"/", VendorDir+"/")
}

// BaseDigest is the digest of a base's files, keyed by their slash paths
// from the base's folder: "sha256:" and the SHA-256 of one line per file,
// in path order, as sha256sum prints it (the hex SHA-256 of the file's
// bytes, two spaces, the path, a newline). CRLF line endings count as LF,
// so a checkout that converts them does not change it.
func BaseDigest(files map[string][]byte) string {
	var list bytes.Buffer
	for _, name := range slices.Sorted(maps.Keys(files)) {
		sum := sha256.Sum256(bytes.ReplaceAll(files[name], []byte("\r\n"), []byte("\n")))
		list.WriteString(hex.EncodeToString(sum[:]) + "  " + name + "\n")
	}
	sum := sha256.Sum256(list.Bytes())
	return "sha256:" + hex.EncodeToString(sum[:])
}

// VendoredFiles is every file of app's vendored copy of base name, keyed
// by its slash path from that folder: nil, with no error, when there is
// no copy.
func VendoredFiles(app fs.FS, name string) (map[string][]byte, error) {
	dir := VendorPath(name)
	fi, err := fs.Stat(app, dir)
	if errors.Is(err, fs.ErrNotExist) || err == nil && !fi.IsDir() {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	out := map[string][]byte{}
	err = fs.WalkDir(app, dir, func(p string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		b, err := fs.ReadFile(app, p)
		if err != nil {
			return err
		}
		out[strings.TrimPrefix(p, dir+"/")] = b
		return nil
	})
	if err != nil {
		return nil, fmt.Errorf("read %s: %w", dir, err)
	}
	return out, nil
}

// Vendored is the BaseSource of a build of Starboard with no git (the
// WebAssembly core): it reads the base from the project's vendored copy
// (VendorPath), which the loader checks against starboard.lock.json. With
// no copy, the base is extends-unsupported, saying how to make one.
type Vendored struct{}

// Base serves app's vendored copy of the base e names, as the base's
// folder, or refuses it with extends-unsupported when app has none.
func (Vendored) Base(app fs.FS, e *config.Extends, _ string) (fs.FS, BaseInfo, []diag.Diagnostic) {
	dir := VendorPath(e.Name)
	fi, err := fs.Stat(app, path.Join(dir, registry.FileName))
	if err != nil || fi.IsDir() {
		return nil, BaseInfo{}, []diag.Diagnostic{notVendored(e)}
	}
	sub, _ := fs.Sub(app, dir) // dir is a valid path, so Sub cannot fail
	return sub, BaseInfo{Vendored: dir}, nil
}

// notVendored is extends-unsupported for the base e names: this build
// cannot fetch it, and the project has no vendored copy to read.
func notVendored(e *config.Extends) diag.Diagnostic {
	return OnExtends(e, diag.Diagnostic{Rule: "extends-unsupported", Severity: diag.Error,
		Message: fmt.Sprintf("%s has no vendored copy in %s/, and this build of Starboard has no git to fetch it; run starboard extends vendor with the starboard CLI and commit %s/ and %s",
			e.Label(), VendorPath(e.Name), VendorPath(e.Name), LockFile)})
}

// Lock is starboard.lock.json: the pin, the digest of the base's files as
// read, and the base's widget IDs in its file order.
type Lock struct {
	Version int      `json:"version"`
	Extends LockPin  `json:"extends"`
	Widgets []string `json:"widgets"`
}

// LockPin is the pin a lock records.
type LockPin struct {
	Name   string `json:"name"`
	Repo   string `json:"repo"`
	Commit string `json:"commit"`
	Path   string `json:"path,omitempty"`
	Digest string `json:"digest"`
}

// LockFor is the lock of the base info describes, as starboard extends
// vendor writes it: two-space indented JSON with a final newline.
func LockFor(info BaseInfo) []byte {
	l := Lock{Version: 1, Extends: LockPin{Name: info.Name, Repo: info.Repo, Commit: info.Commit, Path: info.Path, Digest: info.Digest},
		Widgets: append([]string{}, info.Widgets...)}
	b, _ := json.MarshalIndent(l, "", "  ") // plain strings and slices always marshal
	return append(b, '\n')
}

// vendorChecks is extends-vendor-stale when app's vendored copy of the base
// e names does not hold the base at the pin. info is the base as the
// loader read it, its Digest set. Read from the copy (Vendored), the copy
// is checked against starboard.lock.json: the lock must name the same
// base, repository, commit and path as starboard.yaml, and its digest must
// be the copy's. Read from git at the pin, the project's copy, when it has
// one, is checked against the files read. A base read from a working tree
// checks nothing.
func vendorChecks(app fs.FS, e *config.Extends, info BaseInfo) ([]diag.Diagnostic, error) {
	dir := VendorPath(e.Name)
	stale := func(format string, a ...any) []diag.Diagnostic {
		return []diag.Diagnostic{OnExtends(e, diag.Diagnostic{Rule: "extends-vendor-stale", Severity: diag.Error,
			Message: e.Label() + ": " + fmt.Sprintf(format, a...) + "; run starboard extends vendor and commit " + dir + "/ and " + LockFile})}
	}
	if info.Vendored == "" && info.Local != "" {
		return nil, nil
	}
	files, err := VendoredFiles(app, e.Name)
	if err != nil || files == nil {
		return nil, err
	}
	got := BaseDigest(files)
	if info.Vendored == "" {
		if got != info.Digest {
			return stale("the vendored copy in %s/ (%s) is not the base at the pinned commit %s (%s)", dir, got, e.Commit, info.Digest), nil
		}
		return nil, nil
	}
	b, err := fs.ReadFile(app, LockFile)
	if errors.Is(err, fs.ErrNotExist) {
		return stale("the vendored copy in %s/ cannot be checked: there is no %s", dir, LockFile), nil
	}
	if err != nil {
		return nil, fmt.Errorf("read %s: %w", LockFile, err)
	}
	var lock Lock
	if err := json.Unmarshal(b, &lock); err != nil {
		return stale("the vendored copy in %s/ cannot be checked: %s does not parse: %v", dir, LockFile, err), nil
	}
	l := lock.Extends
	switch {
	case l.Name != e.Name || l.Repo != e.Repo || l.Commit != e.Commit || l.Path != e.Path:
		return stale("%s was written for base %q (%s at commit %s%s), not the pin starboard.yaml names (%s at commit %s%s), so the vendored copy in %s/ cannot be trusted",
			LockFile, l.Name, l.Repo, l.Commit, pathSuffix(l.Path), e.Repo, e.Commit, pathSuffix(e.Path), dir), nil
	case l.Digest == "":
		return stale("%s records no digest of the base, so the vendored copy in %s/ cannot be checked", LockFile, dir), nil
	case l.Digest != got:
		return stale("the vendored copy in %s/ (%s) is not the base at the pin %s records (%s): a file there was edited, added or removed", dir, got, LockFile, l.Digest), nil
	}
	return nil, nil
}

// pathSuffix is ", path <p>" for a base in a subfolder of its repository, else "".
func pathSuffix(p string) string {
	if p == "" {
		return ""
	}
	return ", path " + p
}

// HostFiles is the project as a build of Starboard with no git reads it:
// Sources and, when the project extends a base that loaded, the base's
// files in its vendored copy's folder with the lock recording them, as
// starboard extends vendor would write them. A host that hands a project
// read from git to core (the CLI's MCP server) passes these, so core sees
// the base it was read with.
func (p *Project) HostFiles() map[string][]byte {
	out := maps.Clone(p.Sources)
	if p.Base == nil {
		return out
	}
	for name, b := range p.BaseFiles {
		out[VendorPath(p.Base.Name)+"/"+name] = b
	}
	out[LockFile] = LockFor(*p.Base)
	return out
}
