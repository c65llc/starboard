// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package extends

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// testRepo is a git repository in a temporary directory. Every command runs
// with the caller's GIT_* variables removed and the user's and system git
// config ignored, so a test never reaches the repository it runs from or a
// personal setting such as commit signing.
type testRepo struct {
	t   testing.TB
	Dir string
}

// newTestRepo makes an empty repository on branch main, skipping the test
// when git is not installed.
func newTestRepo(t testing.TB) *testRepo {
	t.Helper()
	if _, err := exec.LookPath("git"); err != nil {
		t.Skip("git is not installed")
	}
	r := &testRepo{t: t, Dir: t.TempDir()}
	r.Git("-c", "init.defaultBranch=main", "init", "-q")
	return r
}

// testGitEnv is the environment test git commands run in.
func testGitEnv(home string) []string {
	var env []string
	for _, kv := range os.Environ() {
		if !strings.HasPrefix(kv, "GIT_") {
			env = append(env, kv)
		}
	}
	return append(env,
		"HOME="+home,
		"GIT_CONFIG_NOSYSTEM=1",
		"GIT_CONFIG_GLOBAL="+os.DevNull,
		"GIT_TERMINAL_PROMPT=0",
		"GIT_AUTHOR_NAME=t", "GIT_AUTHOR_EMAIL=t@example.invalid",
		"GIT_COMMITTER_NAME=t", "GIT_COMMITTER_EMAIL=t@example.invalid",
		"GIT_AUTHOR_DATE=2026-01-01T00:00:00Z",
		"GIT_COMMITTER_DATE=2026-01-01T00:00:00Z",
	)
}

// Git runs git in the repository and returns its trimmed output.
func (r *testRepo) Git(args ...string) string {
	r.t.Helper()
	cmd := exec.Command("git", append([]string{"-C", r.Dir}, args...)...) //nolint:gosec // G204: git with arguments the test or the loader chose
	cmd.Env = testGitEnv(r.Dir)
	out, err := cmd.CombinedOutput()
	if err != nil {
		r.t.Fatalf("git %s: %v\n%s", strings.Join(args, " "), err, out)
	}
	return strings.TrimSpace(string(out))
}

// Write writes each slash-separated path, creating its directories.
func (r *testRepo) Write(files map[string]string) {
	r.t.Helper()
	for name, body := range files {
		p := filepath.Join(r.Dir, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(p), 0o750); err != nil {
			r.t.Fatal(err)
		}
		if err := os.WriteFile(p, []byte(body), 0o644); err != nil { //nolint:gosec // G306: an ordinary test file
			r.t.Fatal(err)
		}
	}
}

// Remove deletes each slash-separated path, a directory with its contents.
func (r *testRepo) Remove(paths ...string) {
	r.t.Helper()
	for _, name := range paths {
		if err := os.RemoveAll(filepath.Join(r.Dir, filepath.FromSlash(name))); err != nil {
			r.t.Fatal(err)
		}
	}
}

// Commit stages everything and commits it, returning the commit's SHA.
func (r *testRepo) Commit(msg string) string {
	r.t.Helper()
	r.Git("add", "-A")
	r.Git("-c", "commit.gpgsign=false", "commit", "-q", "--allow-empty", "-m", msg)
	return r.Git("rev-parse", "HEAD")
}
