// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package extends

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strings"

	"github.com/c65llc/starboard/internal/config"
	"github.com/c65llc/starboard/internal/diag"
	"github.com/c65llc/starboard/internal/osfs/gitfs"
	"github.com/c65llc/starboard/internal/project"
)

// Source is the git-backed project.BaseSource: the base repo at its
// pinned commit from the cache, fetched when missing, or the working tree
// named by STARBOARD_EXTENDS_DIR. Either way it serves the repo from its
// root: STARBOARD_EXTENDS_DIR names a checkout of the base's repo, not the
// base's directory in it, and the loader descends into extends.path in
// both, so one variable serves a base at the root and one in a subfolder.
type Source struct {
	// Offline serves only what the cache holds, as STARBOARD_OFFLINE=1
	// does, for one caller (the editor hook) without changing the
	// process's environment: a missing commit is extends-unavailable,
	// never a fetch.
	Offline bool
	// Commit, when set, is read in place of extends.commit: extends update
	// loads the base at the commit it moves the pin to.
	Commit string
}

var _ project.BaseSource = Source{}

// Base returns the repo of the base e names, from its root (the loader
// applies e.Path). Under STARBOARD_EXTENDS_DIR it reads that directory's
// working tree, with one extends-local warning. Otherwise it fetches the
// pinned commit and serves its tree from the cache as a *gitfs.FS, which
// the caller closes. A repo given as a relative path is
// appDir's (see RepoLocation). Any failure is one extends-unavailable
// error naming the repo, commit, cache path and cause, with a nil FS.
func (s Source) Base(_ fs.FS, e *config.Extends, appDir string) (fs.FS, project.BaseInfo, []diag.Diagnostic) {
	commit := e.Commit
	if s.Commit != "" {
		commit = s.Commit
	}
	info := project.BaseInfo{Name: e.Name, Repo: e.Repo, Commit: commit}
	if local := LocalDir(); local != "" {
		abs, err := filepath.Abs(local)
		if err == nil {
			var fi os.FileInfo
			if fi, err = os.Stat(abs); err == nil && !fi.IsDir() {
				err = fmt.Errorf("%s is not a directory", abs)
			}
		}
		if err != nil {
			return nil, info, []diag.Diagnostic{onExtends(e, diag.Diagnostic{Rule: "extends-unavailable", Severity: diag.Error,
				Message: fmt.Sprintf("%s: STARBOARD_EXTENDS_DIR=%s cannot be read: %v", e.Label(), local, err)})}
		}
		info.Local = abs
		return os.DirFS(abs), info, []diag.Diagnostic{Local(e, abs)}
	}

	if e.Repo == ThisRepo {
		return thisRepo(e, commit, appDir, info)
	}
	loc, err := RepoLocation(e.Repo, appDir)
	if err != nil {
		return nil, info, []diag.Diagnostic{Unavailable(e, "(none)", err)}
	}
	cache, err := CacheDir(loc)
	if err != nil {
		return nil, info, []diag.Diagnostic{Unavailable(e, "(none)", err)}
	}
	dir, err := fetch(loc, commit, s.Offline)
	if err != nil {
		return nil, info, []diag.Diagnostic{Unavailable(e, cache, err)}
	}
	repo, err := gitfs.OpenBare(dir)
	if err != nil {
		return nil, info, []diag.Diagnostic{Unavailable(e, cache, err)}
	}
	fsys, err := repo.FS(commit)
	if err != nil {
		return nil, info, []diag.Diagnostic{Unavailable(e, cache, err)}
	}
	return fsys, info, nil
}

// LocalDir is STARBOARD_EXTENDS_DIR, the base repository's working tree
// read in place of the pinned commit, or "" when it is unset.
func LocalDir() string { return os.Getenv("STARBOARD_EXTENDS_DIR") }

// ThisRepo is the repo that names the git repository the app is in.
const ThisRepo = "."

// thisRepo serves the base of repo "." from the app's own repository:
// the pinned commit's tree, read from the local object store with no
// fetch and no cache. When the clone lacks the commit (a shallow CI
// checkout, or a pin a squash merge left behind), it serves the working
// tree instead, with an extends-local warning saying why, as
// STARBOARD_EXTENDS_DIR would.
func thisRepo(e *config.Extends, commit, appDir string, info project.BaseInfo) (fs.FS, project.BaseInfo, []diag.Diagnostic) {
	if appDir == "" {
		return nil, info, []diag.Diagnostic{Unavailable(e, "(none)", errors.New("repo . is the repository the project is in, and the project root is unknown here"))}
	}
	r, root, err := openThis(appDir)
	if err != nil {
		return nil, info, []diag.Diagnostic{Unavailable(e, "(none)", err)}
	}
	// The loader refuses a path that is the project's own content folder.
	info.Self, info.SelfKnown = strings.TrimSuffix(r.Prefix, "/"), true
	r.Prefix = "" // the base's tree is the repository's, from its root
	if _, err := r.Resolve(commit); err != nil {
		info.Local = root
		return os.DirFS(root), info, []diag.Diagnostic{onExtends(e, diag.Diagnostic{Rule: "extends-local", Severity: diag.Warn,
			Message: fmt.Sprintf("%s is read from the working tree at %s: this clone of the repository (repo .) does not have the pinned commit %s; fetch it (a full clone, or git fetch origin %s) to read the pin", e.Label(), root, commit, commit)})}
	}
	fsys, err := r.FS(commit)
	if err != nil {
		return nil, info, []diag.Diagnostic{Unavailable(e, "(none)", err)}
	}
	return fsys, info, nil
}

// openThis opens the git work tree holding appDir, and names its root.
func openThis(appDir string) (*gitfs.Repo, string, error) {
	abs, err := filepath.Abs(appDir)
	if err != nil {
		return nil, "", err
	}
	r, err := gitfs.Open(abs)
	if err != nil {
		return nil, "", fmt.Errorf("repo . names the git repository the project is in: %w", err)
	}
	root := abs
	if pre := strings.TrimSuffix(r.Prefix, "/"); pre != "" {
		for range strings.Split(pre, "/") {
			root = filepath.Dir(root)
		}
	}
	return r, root, nil
}

// RepoLocation is where git finds repo for the app rooted at appDir. "."
// (ThisRepo) is the root of the git work tree appDir is in. A
// URL (scheme://… or scp-style [user@]host:path) or an absolute path is
// itself. A relative path is the app root's, not the working
// directory's, so it is joined to appDir (made absolute); with appDir
// unknown ("") a relative path is an error.
func RepoLocation(repo, appDir string) (string, error) {
	if repo == ThisRepo && appDir != "" {
		_, root, err := openThis(appDir)
		return root, err
	}
	if strings.Contains(repo, "://") || filepath.IsAbs(repo) || scpLike(repo) {
		return repo, nil
	}
	if appDir == "" {
		return "", fmt.Errorf("repo %s is a relative path, which needs the project root to resolve against, and the root is unknown here", repo)
	}
	abs, err := filepath.Abs(appDir)
	if err != nil {
		return "", err
	}
	return filepath.Join(abs, filepath.FromSlash(repo)), nil
}

// scpLike reports whether repo is git's scp-like syntax, [user@]host:path:
// a colon before any slash, and not a Windows drive letter.
func scpLike(repo string) bool {
	colon := strings.IndexByte(repo, ':')
	if colon <= 0 {
		return false
	}
	if slash := strings.IndexAny(repo, `/\`); slash >= 0 && slash < colon {
		return false
	}
	return !(colon == 1 && filepath.VolumeName(repo) != "")
}

// Unavailable is the extends-unavailable error for the base e names, which
// could not be fetched or read from the cache at cache ("(none)" when
// there is no cache directory) because of cause.
func Unavailable(e *config.Extends, cache string, cause error) diag.Diagnostic {
	return onExtends(e, diag.Diagnostic{Rule: "extends-unavailable", Severity: diag.Error,
		Message: fmt.Sprintf("base %q (%s at commit %s%s) is unavailable: %v (cache %s)", e.Name, e.Repo, e.Commit, pathNote(e), cause, cache)})
}

// Local is the extends-local warning for the base e names, read from the
// working tree at dir (STARBOARD_EXTENDS_DIR) in place of its pinned commit.
func Local(e *config.Extends, dir string) diag.Diagnostic {
	return onExtends(e, diag.Diagnostic{Rule: "extends-local", Severity: diag.Warn,
		Message: fmt.Sprintf("%s is read from the working tree at %s (STARBOARD_EXTENDS_DIR), not from the pinned commit %s of %s", e.Label(), dir, e.Commit, e.Repo)})
}

// pathNote is ", path <p>" for a base in a subfolder of its repo, else "".
func pathNote(e *config.Extends) string {
	if e.Path == "" {
		return ""
	}
	return ", path " + e.Path
}

// onExtends places d (its rule, severity and message set) on
// starboard.yaml's extends line, linked to its rule's page.
func onExtends(e *config.Extends, d diag.Diagnostic) diag.Diagnostic {
	return project.OnExtends(e, d)
}
