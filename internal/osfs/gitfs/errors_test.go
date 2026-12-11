// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package gitfs

import (
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// openFS commits files (and a symlink) and serves that commit's tree.
func openFS(t *testing.T) (*Repo, *FS, string) {
	t.Helper()
	r := newTestRepo(t)
	r.Write(map[string]string{"a.txt": "a\n", "d/b.txt": "b\n"})
	require.NoError(t, os.Symlink("a.txt", filepath.Join(r.Dir, "link")))
	sha := r.Commit("one")
	repo, err := Open(r.Dir)
	require.NoError(t, err)
	fsys, err := repo.FS(sha)
	require.NoError(t, err)
	t.Cleanup(func() { _ = fsys.Close() })
	return repo, fsys, sha
}

func TestFSRefusesNonCommit(t *testing.T) {
	repo, _, _ := openFS(t)
	_, err := repo.FS("HEAD")
	assert.ErrorContains(t, err, "is not a commit SHA")
	_, err = repo.FS("0123456789012345678901234567890123456789")
	assert.ErrorContains(t, err, "list 0123456789012345678901234567890123456789")
}

func TestFSSkipsSymlinks(t *testing.T) {
	_, fsys, _ := openFS(t)
	_, err := fsys.Stat("link")
	assert.ErrorIs(t, err, fs.ErrNotExist)
}

func TestFSErrors(t *testing.T) {
	_, fsys, _ := openFS(t)
	for _, call := range []func(string) error{
		func(n string) error { _, err := fsys.Open(n); return err },
		func(n string) error { _, err := fsys.ReadFile(n); return err },
		func(n string) error { _, err := fsys.Stat(n); return err },
		func(n string) error { _, err := fsys.ReadDir(n); return err },
	} {
		assert.ErrorIs(t, call("../x"), fs.ErrInvalid)
		assert.ErrorIs(t, call("nope"), fs.ErrNotExist)
	}
	_, err := fsys.ReadFile("d")
	assert.ErrorContains(t, err, "is a directory")

	dir, err := fsys.Open("d")
	require.NoError(t, err)
	_, err = dir.Read(make([]byte, 1))
	assert.ErrorIs(t, err, fs.ErrInvalid)
	file, err := fsys.Open("a.txt")
	require.NoError(t, err)
	_, err = file.(fs.ReadDirFile).ReadDir(-1)
	assert.ErrorIs(t, err, fs.ErrInvalid)
	fi, err := file.Stat()
	require.NoError(t, err)
	assert.Nil(t, fi.Sys())
	assert.Zero(t, fi.ModTime())
}

func TestFSAfterClose(t *testing.T) {
	_, fsys, _ := openFS(t)
	require.NoError(t, fsys.Close())
	_, err := fsys.ReadFile("a.txt")
	assert.ErrorIs(t, err, fs.ErrClosed)
	_, err = fsys.Open("a.txt")
	assert.ErrorIs(t, err, fs.ErrClosed)
}

func TestFSReadMissingObject(t *testing.T) {
	_, fsys, _ := openFS(t)
	// An object the repository lacks: cat-file says it is missing, and the
	// batch process is restarted for the next read.
	_, err := fsys.read(entry{oid: "0123456789012345678901234567890123456789"})
	assert.ErrorContains(t, err, "unexpected reply")
	b, err := fsys.ReadFile("a.txt")
	require.NoError(t, err)
	assert.Equal(t, "a\n", string(b))
}

func TestFSReadBrokenStream(t *testing.T) {
	_, fsys, _ := openFS(t)
	_, err := fsys.ReadFile("a.txt") // start the batch process
	require.NoError(t, err)
	fsys.mu.Lock()
	_ = fsys.in.Close() // the next write fails
	fsys.mu.Unlock()
	_, err = fsys.ReadFile("a.txt")
	require.Error(t, err)
	b, err := fsys.ReadFile("a.txt") // a fresh process
	require.NoError(t, err)
	assert.Equal(t, "a\n", string(b))
}

func TestFSReadNoGit(t *testing.T) {
	_, fsys, _ := openFS(t)
	fsys.bin = filepath.Join(t.TempDir(), "no-git")
	_, err := fsys.ReadFile("a.txt")
	assert.ErrorContains(t, err, "start git cat-file")
}

func TestRefErrorAndVersion(t *testing.T) {
	assert.Equal(t, `ref "x": no such ref`, (&RefError{Ref: "x", Reason: "no such ref"}).Error())
	assert.False(t, atLeast("not git", 2, 30))
	assert.True(t, atLeast("git version 2.30.0", 2, 30))
	assert.True(t, atLeast("git version 3.0.0", 2, 30))
	assert.False(t, atLeast("git version 2.29.1", 2, 30))
}

var _ io.Closer = (*FS)(nil)
