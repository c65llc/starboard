// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package extends

import (
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestResolve(t *testing.T) {
	r := newTestRepo(t)
	r.Write(map[string]string{"a": "1"})
	first := r.Commit("one")
	r.Git("tag", "-a", "-m", "v1", "v1")
	r.Write(map[string]string{"a": "2"})
	second := r.Commit("two")
	r.Git("branch", "side", first)
	url := fileURL(r.Dir)
	isolate(t)

	for ref, want := range map[string]string{
		"":                second, // HEAD
		"HEAD":            second,
		"main":            second,
		"side":            first,
		"v1":              first, // the annotated tag's commit, not the tag
		"refs/tags/v1":    first,
		second:            second,
		"refs/heads/main": second,
	} {
		got, err := Resolve(url, ref)
		require.NoError(t, err, ref)
		assert.Equal(t, want, got, ref)
	}

	_, err := Resolve(url, "nope")
	assert.ErrorContains(t, err, `no ref "nope"`)
	_, err = Resolve(url, first[:7])
	assert.ErrorContains(t, err, "full commit SHA")
	_, err = Resolve(url, "-x")
	assert.ErrorContains(t, err, "is not a ref")
	_, err = Resolve("-x", "main")
	assert.ErrorContains(t, err, "is not a repository URL")
	_, err = Resolve(fileURL(filepath.Join(t.TempDir(), "missing")), "main")
	assert.ErrorContains(t, err, "git ls-remote")

	r.Git("tag", "side", second)
	_, err = Resolve(url, "side")
	assert.ErrorContains(t, err, "ambiguous")
	assert.ErrorContains(t, err, "refs/heads/side")
	assert.ErrorContains(t, err, "refs/tags/side")

	t.Setenv("STARBOARD_OFFLINE", "1")
	_, err = Resolve(url, "main")
	assert.ErrorIs(t, err, ErrOffline)
	got, err := Resolve(url, second)
	require.NoError(t, err, "a full SHA needs no network")
	assert.Equal(t, second, got)
}

func TestCached(t *testing.T) {
	b := newBase(t)
	isolate(t)
	assert.False(t, Cached(b.url, b.first))
	assert.False(t, Cached(b.url, "main"), "only a full SHA can be cached")
	_, err := Fetch(b.url, b.first)
	require.NoError(t, err)
	assert.True(t, Cached(b.url, b.first))
	assert.False(t, Cached(b.url, b.second))
}

func TestScpLike(t *testing.T) {
	for repo, want := range map[string]bool{
		"git@host:org/repo.git": true,
		"host:repo":             true,
		":repo":                 false,
		"dir/a:b":               false,
		"plain":                 false,
	} {
		assert.Equal(t, want, scpLike(repo), repo)
	}
}
