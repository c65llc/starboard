// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package extends

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/c65llc/starboard/internal/config"
)

// noCacheDir leaves the process with no cache directory: STARBOARD_CACHE
// unset and no home to find the user's.
func noCacheDir(t *testing.T) {
	t.Setenv("STARBOARD_CACHE", "")
	t.Setenv("HOME", "")
	t.Setenv("XDG_CACHE_HOME", "")
	t.Setenv("LocalAppData", "")
	_, err := os.UserCacheDir()
	if err == nil {
		t.Skip("this system always has a user cache directory")
	}
}

// fileCache makes the cache root a regular file, so no cache can be made
// under it, whoever runs the test.
func fileCache(t *testing.T) {
	isolate(t)
	f := filepath.Join(t.TempDir(), "file")
	require.NoError(t, os.WriteFile(f, nil, 0o600))
	t.Setenv("STARBOARD_CACHE", f)
}

func TestNoCacheDirectory(t *testing.T) {
	b := newBase(t)
	isolate(t)
	noCacheDir(t)
	_, err := CacheDir(b.url)
	assert.ErrorContains(t, err, "set STARBOARD_CACHE")
	assert.False(t, Cached(b.url, b.first))
	_, err = Resolve(b.url, "main")
	assert.ErrorContains(t, err, "set STARBOARD_CACHE")
	_, err = Fetch(b.url, b.first)
	assert.ErrorContains(t, err, "set STARBOARD_CACHE")
	fsys, _, ds := Source{}.Base(nil, ext(b, b.first), t.TempDir())
	assert.Nil(t, fsys)
	require.Len(t, ds, 1)
	assert.Contains(t, ds[0].Message, "(cache (none))")
}

func TestCacheUnderAFile(t *testing.T) {
	b := newBase(t)
	fileCache(t)
	_, err := Resolve(b.url, "main")
	assert.ErrorContains(t, err, "create cache")
	_, err = Fetch(b.url, b.first)
	assert.ErrorContains(t, err, "create cache")
}

func TestCacheDirLongName(t *testing.T) {
	isolate(t)
	dir, err := CacheDir("https://example.com/" + strings.Repeat("a", 100) + "/repo.git")
	require.NoError(t, err)
	name := filepath.Base(dir)
	assert.LessOrEqual(t, len(name), 64+1+12+len(".git"))
	assert.True(t, strings.HasPrefix(name, "https-example.com-aaa"), name)
}

func TestNoGit(t *testing.T) {
	b := newBase(t)
	isolate(t)
	t.Setenv("PATH", t.TempDir())
	_, err := Resolve(b.url, "main")
	assert.Error(t, err)
	_, err = Fetch(b.url, b.first)
	assert.Error(t, err)
	assert.False(t, Cached(b.url, b.first))
}

func TestSourceCommitOverride(t *testing.T) {
	b := newBase(t)
	isolate(t)
	fsys, info, ds := Source{Commit: b.second}.Base(nil, ext(b, b.first), t.TempDir())
	require.Empty(t, ds)
	t.Cleanup(func() { _ = fsys.(interface{ Close() error }).Close() })
	assert.Equal(t, b.second, info.Commit)
}

func TestSourceOfflineFlag(t *testing.T) {
	b := newBase(t)
	isolate(t)
	fsys, _, ds := Source{Offline: true}.Base(nil, ext(b, b.first), t.TempDir())
	assert.Nil(t, fsys)
	require.Len(t, ds, 1)
	assert.Equal(t, "extends-unavailable", ds[0].Rule)
}

func TestSourceRelativeRepoWithoutRoot(t *testing.T) {
	isolate(t)
	e := &config.Extends{Name: "reef", Repo: "../base", Commit: strings.Repeat("ab", 20), Line: 3}
	fsys, _, ds := Source{}.Base(nil, e, "")
	assert.Nil(t, fsys)
	require.Len(t, ds, 1)
	assert.Contains(t, ds[0].Message, "project root")

	e.Repo = ThisRepo
	fsys, _, ds = Source{}.Base(nil, e, "")
	assert.Nil(t, fsys)
	require.Len(t, ds, 1)
	assert.Contains(t, ds[0].Message, "project root is unknown")

	fsys, _, ds = Source{}.Base(nil, e, t.TempDir())
	assert.Nil(t, fsys)
	require.Len(t, ds, 1)
	assert.Contains(t, ds[0].Message, "repo . names the git repository")
}

// TestFetchFallsBackToBranches: a server that will not serve a commit by
// its SHA (protocol v0 with an unadvertised commit) is fetched whole.
func TestFetchFallsBackToBranches(t *testing.T) {
	b := newBase(t)
	isolate(t)
	t.Setenv("GIT_CONFIG_COUNT", "1")
	t.Setenv("GIT_CONFIG_KEY_0", "protocol.version")
	t.Setenv("GIT_CONFIG_VALUE_0", "0")
	dir, err := Fetch(b.url, b.first)
	require.NoError(t, err)
	assert.True(t, Cached(b.url, b.first))
	assert.True(t, Cached(b.url, b.second), "every branch came with it")
	assert.NotEmpty(t, dir)
}

func TestInitCacheAndPinErrors(t *testing.T) {
	parent := t.TempDir()
	noGit := filepath.Join(parent, "no-git")
	err := initCache(noGit, filepath.Join(parent, "c.git"))
	assert.ErrorContains(t, err, "git init --bare")
	_, statErr := os.Stat(filepath.Join(parent, "c.git"))
	assert.True(t, os.IsNotExist(statErr), "a failed init leaves no cache")

	err = initCache(noGit, filepath.Join(parent, strings.Repeat("n", 300)+".git"))
	assert.ErrorContains(t, err, "create cache", "a name the filesystem refuses")

	assert.ErrorContains(t, pin(noGit, parent, strings.Repeat("ab", 20)), "pin ")
}
