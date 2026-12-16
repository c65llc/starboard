// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package extends

import (
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/c65llc/starboard/internal/config"
	"github.com/c65llc/starboard/internal/diag"
	"github.com/c65llc/starboard/internal/osfs/gitfs"
)

// base is a base repository with two commits, served as a file:// URL.
type base struct {
	dir, url, first, second string
}

func newBase(t *testing.T) base {
	t.Helper()
	r := newTestRepo(t)
	r.Write(map[string]string{"airframe.yaml": "version: 1\n", "ds/a.tokens.json": "{}\n"})
	first := r.Commit("one")
	r.Write(map[string]string{"ds/a.tokens.json": "{\"b\": 1}\n"}) //nolint:gosec // G101: a token file name, not a credential
	second := r.Commit("two")
	return base{dir: r.Dir, url: fileURL(r.Dir), first: first, second: second}
}

func fileURL(dir string) string {
	p := filepath.ToSlash(dir)
	if !strings.HasPrefix(p, "/") {
		p = "/" + p
	}
	return "file://" + p
}

// isolate gives the test a fresh cache and a git config of its own, and
// clears the variables that change where a base comes from.
func isolate(t *testing.T) string {
	t.Helper()
	cache := t.TempDir()
	t.Setenv("STARBOARD_CACHE", cache)
	t.Setenv("STARBOARD_OFFLINE", "")
	t.Setenv("STARBOARD_EXTENDS_DIR", "")
	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("XDG_CONFIG_HOME", home)
	t.Setenv("GIT_CONFIG_NOSYSTEM", "1")
	return cache
}

func gitIn(t *testing.T, dir string, args ...string) (string, error) {
	t.Helper()
	cmd := exec.Command("git", append([]string{"--git-dir=" + dir}, args...)...) //nolint:gosec // G204: git with arguments the test or the loader chose
	cmd.Env = testGitEnv(t.TempDir())
	out, err := cmd.CombinedOutput()
	return strings.TrimSpace(string(out)), err
}

func TestFetchByCommit(t *testing.T) {
	b := newBase(t)
	cache := isolate(t)
	dir, err := Fetch(b.url, b.first)
	require.NoError(t, err)
	assert.True(t, strings.HasPrefix(dir, cache), dir)
	want, err := CacheDir(b.url)
	require.NoError(t, err)
	assert.Equal(t, want, dir)

	out, err := gitIn(t, dir, "rev-parse", "--is-bare-repository")
	require.NoError(t, err, out)
	assert.Equal(t, "true", out)
	out, err = gitIn(t, dir, "cat-file", "-e", b.first+"^{commit}")
	assert.NoError(t, err, out)

	// A second commit fetches into the same cache.
	_, err = Fetch(b.url, b.second)
	require.NoError(t, err)
	out, err = gitIn(t, dir, "cat-file", "-e", b.second+"^{commit}")
	assert.NoError(t, err, out)
}

func TestFetchSecondTimeOffline(t *testing.T) {
	b := newBase(t)
	isolate(t)
	_, err := Fetch(b.url, b.first)
	require.NoError(t, err)
	t.Setenv("STARBOARD_OFFLINE", "1")
	_, err = Fetch(b.url, b.first)
	assert.NoError(t, err)
	// Present in the cache means no network: a repo that is gone does
	// not matter, offline or not.
	require.NoError(t, os.RemoveAll(b.dir))
	_, err = Fetch(b.url, b.first)
	assert.NoError(t, err)
	t.Setenv("STARBOARD_OFFLINE", "")
	_, err = Fetch(b.url, b.first)
	assert.NoError(t, err)
}

// A fetched commit is pinned by a ref, so git gc never prunes it and the
// cache keeps working offline, whichever fetch path brought it in.
func TestFetchPinSurvivesGC(t *testing.T) {
	b := newBase(t)
	isolate(t)
	for _, c := range []string{b.second, b.first} {
		dir, err := Fetch(b.url, c)
		require.NoError(t, err)
		// The fallback's branch refs may later move off the pin.
		_, _ = gitIn(t, dir, "update-ref", "-d", "refs/remotes/origin/main")
		out, err := gitIn(t, dir, "-c", "gc.reflogExpire=now", "-c", "gc.reflogExpireUnreachable=now", "gc", "--prune=now", "--quiet")
		require.NoError(t, err, out)
		t.Setenv("STARBOARD_OFFLINE", "1")
		_, err = Fetch(b.url, c)
		assert.NoError(t, err, c)
		t.Setenv("STARBOARD_OFFLINE", "")
	}
}

func TestFetchOfflineMissing(t *testing.T) {
	b := newBase(t)
	isolate(t)
	t.Setenv("STARBOARD_OFFLINE", "1")
	_, err := Fetch(b.url, b.first)
	assert.ErrorIs(t, err, ErrOffline)

	// Also when the cache exists but lacks this commit.
	t.Setenv("STARBOARD_OFFLINE", "")
	_, err = Fetch(b.url, b.first)
	require.NoError(t, err)
	t.Setenv("STARBOARD_OFFLINE", "1")
	_, err = Fetch(b.url, b.second)
	assert.ErrorIs(t, err, ErrOffline)
}

func TestFetchUnknownCommit(t *testing.T) {
	b := newBase(t)
	isolate(t)
	_, err := Fetch(b.url, strings.Repeat("ab", 20))
	assert.ErrorIs(t, err, ErrNotFound)
}

func TestFetchRefusesBadArguments(t *testing.T) {
	b := newBase(t)
	isolate(t)
	for _, c := range []string{"", "main", "HEAD", "-c", strings.Repeat("A", 40), b.first[:12]} {
		_, err := Fetch(b.url, c)
		assert.Error(t, err, c)
	}
	_, err := Fetch("--upload-pack=touch x", b.first)
	assert.Error(t, err)
}

func TestFetchRejectsExtProtocol(t *testing.T) {
	newTestRepo(t) // skips when git is absent
	isolate(t)
	marker := filepath.Join(t.TempDir(), "x")
	// The ext transport runs a command; % followed by a space is a
	// literal space in it.
	repo := "ext::sh -c touch% " + filepath.ToSlash(marker)
	_, err := Fetch(repo, strings.Repeat("ab", 20))
	assert.Error(t, err)
	assert.NotErrorIs(t, err, ErrNotFound)
	assert.NoFileExists(t, marker)

	// Not even when the user's config allows it.
	home := os.Getenv("HOME")
	require.NoError(t, os.WriteFile(filepath.Join(home, ".gitconfig"), []byte("[protocol \"ext\"]\n\tallow = always\n"), 0o600)) //nolint:gosec // G703: a file under the test's own home
	_, err = Fetch(repo, strings.Repeat("ab", 20))
	assert.Error(t, err)
	assert.NoFileExists(t, marker)
}

func TestCacheDirDistinctURLs(t *testing.T) {
	cache := isolate(t)
	urls := []string{
		"https://github.com/c65llc/reef-ui",
		"https://github.com/c65llc/reef-ui.git",
		"https://github.com/c65llc/reef_ui",
		"https://github.com/c65llc/reef/ui",
		"git@github.com:c65llc/reef-ui.git",
		"file:///../../etc",
		"a....b",
		"a..b",
	}
	seen := map[string]string{}
	for _, u := range urls {
		d, err := CacheDir(u)
		require.NoError(t, err)
		assert.Equal(t, cache, filepath.Dir(d), "%s → %s", u, d)
		name := filepath.Base(d)
		assert.True(t, strings.HasSuffix(name, ".git"), name)
		assert.NotContains(t, name, "..")
		assert.False(t, strings.HasPrefix(name, "."), name)
		prev, dup := seen[d]
		assert.False(t, dup, "%s and %s share %s", prev, u, d)
		seen[d] = u
	}
	d, _ := CacheDir(urls[0])
	assert.Regexp(t, `^https-github\.com-c65llc-reef-ui-[0-9a-f]{12}\.git$`, filepath.Base(d))

	t.Setenv("STARBOARD_CACHE", "")
	d, err := CacheDir(urls[0])
	require.NoError(t, err)
	root, err := os.UserCacheDir()
	require.NoError(t, err)
	assert.Equal(t, filepath.Join(root, "starboard", "extends"), filepath.Dir(d))
}

func ext(b base, commit string) *config.Extends {
	return &config.Extends{Name: "reef", Repo: b.url, Commit: commit, Line: 3}
}

func TestSourceFetchesTheBase(t *testing.T) {
	b := newBase(t)
	isolate(t)
	fsys, info, ds := Source{}.Base(nil, ext(b, b.first), t.TempDir())
	require.Empty(t, ds)
	require.NotNil(t, fsys)
	if c, ok := fsys.(interface{ Close() error }); ok {
		t.Cleanup(func() { _ = c.Close() })
	}
	got, err := fs.ReadFile(fsys, "ds/a.tokens.json")
	require.NoError(t, err)
	assert.Equal(t, "{}\n", string(got))
	assert.Equal(t, "reef", info.Name)
	assert.Equal(t, b.url, info.Repo)
	assert.Equal(t, b.first, info.Commit)
	assert.Empty(t, info.Local)
	assert.False(t, info.SelfKnown)
}

func TestSourceUnavailable(t *testing.T) {
	b := newBase(t)
	isolate(t)
	t.Setenv("STARBOARD_OFFLINE", "1")
	fsys, _, ds := Source{}.Base(nil, ext(b, b.first), t.TempDir())
	assert.Nil(t, fsys)
	require.Len(t, ds, 1)
	d := ds[0]
	assert.Equal(t, "extends-unavailable", d.Rule)
	assert.Equal(t, diag.Error, d.Severity)
	assert.Equal(t, config.FileName, d.File)
	assert.Equal(t, 3, d.Line)
	assert.Equal(t, "extends", d.Path)
	assert.Equal(t, diag.DocsURL("extends-unavailable"), d.Docs)
	assert.Contains(t, d.Message, b.url)
	assert.Contains(t, d.Message, b.first)
	assert.Contains(t, d.Message, "STARBOARD_OFFLINE")
}

func TestResolveUnwritableCache(t *testing.T) {
	if os.Geteuid() == 0 {
		t.Skip("root writes to a read-only directory")
	}
	if runtime.GOOS == "windows" {
		t.Skip("Windows ignores a directory's read-only mode, so the cache stays writable")
	}
	b := newBase(t)
	cache := isolate(t)
	require.NoError(t, os.Chmod(cache, 0o555))       //nolint:gosec // G302: a test file mode
	t.Cleanup(func() { _ = os.Chmod(cache, 0o755) }) //nolint:gosec // G302: a test file mode
	fsys, _, ds := Source{}.Base(nil, ext(b, b.first), t.TempDir())
	assert.Nil(t, fsys)
	require.Len(t, ds, 1)
	assert.Equal(t, "extends-unavailable", ds[0].Rule)
	assert.Equal(t, diag.Error, ds[0].Severity)
	want, err := CacheDir(b.url)
	require.NoError(t, err)
	assert.Contains(t, ds[0].Message, want)
}

func TestLocalOverride(t *testing.T) {
	b := newBase(t)
	isolate(t)
	local := t.TempDir()
	require.NoError(t, os.WriteFile(filepath.Join(local, "airframe.yaml"), []byte("version: 1\n# local\n"), 0o600))
	t.Setenv("STARBOARD_EXTENDS_DIR", local)
	fsys, info, ds := Source{}.Base(nil, ext(b, b.first), t.TempDir())
	require.NotNil(t, fsys)
	got, err := fs.ReadFile(fsys, "airframe.yaml")
	require.NoError(t, err)
	assert.Equal(t, "version: 1\n# local\n", string(got))
	assert.Equal(t, local, info.Local)
	assert.Equal(t, b.first, info.Commit)
	require.Len(t, ds, 1)
	d := ds[0]
	assert.Equal(t, "extends-local", d.Rule)
	assert.Equal(t, diag.Warn, d.Severity)
	assert.Equal(t, config.FileName, d.File)
	assert.Equal(t, 3, d.Line)
	assert.Equal(t, "extends", d.Path)
	assert.Equal(t, diag.DocsURL("extends-local"), d.Docs)
	assert.Contains(t, d.Message, local)
	assert.Contains(t, d.Message, b.first)

	// Nothing was fetched.
	dir, err := CacheDir(b.url)
	require.NoError(t, err)
	assert.NoDirExists(t, dir)

	// A local override that is not a directory is unavailable.
	t.Setenv("STARBOARD_EXTENDS_DIR", filepath.Join(local, "airframe.yaml"))
	fsys, _, ds = Source{}.Base(nil, ext(b, b.first), t.TempDir())
	assert.Nil(t, fsys)
	require.Len(t, ds, 1)
	assert.Equal(t, "extends-unavailable", ds[0].Rule)
}

// UIJIG_DENY_GIT stops a fetch, a ref lookup and the cache check before
// they run git.
func TestDenyEnvStopsFetching(t *testing.T) {
	t.Setenv("XDG_CACHE_HOME", t.TempDir())
	t.Setenv(gitfs.DenyEnv, "1")
	commit := strings.Repeat("a", 40)
	_, err := Fetch("https://example.com/x.git", commit)
	assert.ErrorIs(t, err, gitfs.ErrDenied)
	_, err = Resolve("https://example.com/x.git", "main")
	assert.ErrorIs(t, err, gitfs.ErrDenied)
	assert.False(t, Cached("https://example.com/x.git", commit))
}
