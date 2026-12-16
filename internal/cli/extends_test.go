// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package cli

import (
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/c65llc/starboard/internal/osfs/gitfs"
	"github.com/c65llc/starboard/internal/registry"
)

const (
	shellOne = `widgets:
  app-header:
    title: App header
    layout:
      - {region: header, kind: header, label: Trip planner}
  app-footer:
    title: App footer
    layout:
      - {region: footer, kind: footer, label: Footer}
`
	shellTwo = `widgets:
  app-header:
    title: App header
    layout:
      - {region: header, kind: header, label: Trips}
  tab-bar:
    title: Tab bar
    layout:
      - {region: tabs, kind: footer, label: Tabs}
`
	appScreens = `screens:
  home.main:
    title: Home
    area: home
    purpose: The first screen.
    presentation: root
    layout:
      - {region: top, widget: app-header}
      - {region: bottom, widget: app-footer}
`
	noPin = "ffffffffffffffffffffffffffffffffffffffff"
)

// extendsFixture is a base repository and an app beside it that extends
// its design/shell folder, pinned to a commit the base does not have.
type extendsFixture struct {
	t         *testing.T
	base, app string
}

func newExtendsFixture(t *testing.T) *extendsFixture {
	t.Helper()
	if _, err := exec.LookPath("git"); err != nil {
		t.Skip("git is not installed")
	}
	root := t.TempDir()
	t.Setenv("STARBOARD_CACHE", filepath.Join(root, "cache"))
	t.Setenv("STARBOARD_OFFLINE", "")
	t.Setenv("STARBOARD_EXTENDS_DIR", "")
	t.Setenv("HOME", filepath.Join(root, "home"))
	t.Setenv("XDG_CONFIG_HOME", filepath.Join(root, "home"))
	t.Setenv("GIT_CONFIG_NOSYSTEM", "1")
	for _, kv := range []string{"GIT_AUTHOR_NAME=t", "GIT_AUTHOR_EMAIL=t@example.invalid", "GIT_COMMITTER_NAME=t", "GIT_COMMITTER_EMAIL=t@example.invalid"} {
		k, v, _ := strings.Cut(kv, "=")
		t.Setenv(k, v)
	}
	f := &extendsFixture{t: t, base: filepath.Join(root, "base"), app: filepath.Join(root, "app")}
	write(t, f.base, map[string]string{"design/shell/screens.yaml": shellOne})
	f.git("init", "-q", "-b", "main")
	f.commit("one")
	write(t, f.app, map[string]string{
		"starboard.yaml":          f.config(noPin, ""),
		"docs/flows/screens.yaml": appScreens,
	})
	return f
}

func (f *extendsFixture) config(commit, more string) string {
	return "version: 1\nplatforms:\n  ios:\n    formFactors: [phone]\nareas: [home]\nextends:\n  name: shell\n  repo: ../base\n  commit: " + commit + "\n  path: design/shell\n" + more
}

func (f *extendsFixture) git(args ...string) string {
	f.t.Helper()
	cmd := exec.Command("git", append([]string{"-C", f.base}, args...)...) //nolint:gosec // G204: git with arguments the test or the loader chose
	out, err := cmd.CombinedOutput()
	require.NoError(f.t, err, "git %v: %s", args, out)
	return strings.TrimSpace(string(out))
}

func (f *extendsFixture) commit(msg string) string {
	f.git("add", "-A")
	f.git("-c", "commit.gpgsign=false", "commit", "-q", "-m", msg)
	return f.git("rev-parse", "HEAD")
}

func (f *extendsFixture) run(args ...string) (int, string, string) {
	return run(append([]string{"--dir", f.app}, args...)...)
}

func TestExtendsCommands(t *testing.T) {
	f := newExtendsFixture(t)
	head := f.git("rev-parse", "HEAD")

	code, out, _ := f.run("lint")
	assert.Equal(t, ExitFindings, code)
	assert.Contains(t, out, "error extends-unavailable")
	assert.NotContains(t, out, "widget-unknown")

	code, out, _ = f.run("extends", "status")
	assert.Equal(t, ExitOK, code)
	assert.Contains(t, out, "cached: no\nlocal: none\nvendored: none")

	// update from a pin that cannot be read: every base widget is new.
	code, out, errOut := f.run("extends", "update", "--dry-run")
	assert.Equal(t, ExitOK, code, errOut)
	assert.Equal(t, "shell: ffffffffffff → "+head[:12]+" (HEAD)\nadded:\n  app-footer\n  app-header\n\nwould set extends.commit "+noPin+" → "+head+" in starboard.yaml (dry run: nothing written)\n", out)
	assert.Contains(t, read(t, f.app, "starboard.yaml"), noPin)
	code, out, _ = f.run("extends", "update", "--to", "main")
	assert.Equal(t, ExitOK, code)
	assert.Contains(t, out, "starboard.yaml: extends.commit "+noPin+" → "+head+"\nrun starboard lint next.\n")
	assert.Equal(t, f.config(head, ""), read(t, f.app, "starboard.yaml"))
	code, out, _ = f.run("extends", "update")
	assert.Equal(t, ExitOK, code)
	assert.Equal(t, "shell is already at "+head+" (HEAD); nothing to update\n", out)

	code, out, _ = f.run("generate")
	require.Equal(t, ExitOK, code, out)
	code, out, _ = f.run("lint")
	assert.Equal(t, ExitOK, code, out)
	code, out, _ = f.run("render", "--widget", "app-footer")
	assert.Equal(t, ExitOK, code)
	assert.Contains(t, out, "<title>App footer — widget</title>")

	code, out, _ = f.run("extends", "fetch")
	assert.Equal(t, ExitOK, code)
	assert.Contains(t, out, "is already cached in ")
	code, out, _ = f.run("extends", "status")
	assert.Equal(t, ExitOK, code)
	assert.Contains(t, out, "cached: yes")

	// With git access turned off (as the desktop apps' setting does), the
	// cache is not looked at, and fetching refuses with the setting's name.
	t.Setenv(gitfs.DenyEnv, "1")
	code, out, _ = f.run("extends", "status")
	assert.Equal(t, ExitOK, code)
	assert.Contains(t, out, "cached: unknown (git access is turned off: UIJIG_DENY_GIT is set)")
	code, _, errOut = f.run("extends", "fetch")
	assert.NotEqual(t, ExitOK, code)
	assert.Contains(t, errOut, "git access is turned off")
	t.Setenv(gitfs.DenyEnv, "")

	// vendor, and vendor again with nothing to do.
	code, out, _ = f.run("extends", "vendor")
	assert.Equal(t, ExitOK, code)
	assert.Regexp(t, `^wrote starboard.lock.json\nvendored shell at `+head+` into .starboard/base/shell/ \(1 file, sha256:[0-9a-f]{64}\); commit it with starboard.lock.json\n$`, out)
	assert.Equal(t, shellOne, read(t, f.app, ".starboard/base/shell/screens.yaml"))
	code, out, _ = f.run("extends", "vendor")
	assert.Equal(t, ExitOK, code)
	assert.Contains(t, out, ".starboard/base/shell/ already holds shell at "+head+" (1 file, ")
	code, out, _ = f.run("extends", "status")
	assert.Equal(t, ExitOK, code)
	assert.Contains(t, out, "vendored: .starboard/base/shell/, current\n")

	// A stale copy, and a stray file in a subfolder, which vendor removes.
	write(t, f.app, map[string]string{
		".starboard/base/shell/screens.yaml":   shellTwo,
		".starboard/base/shell/extra/x.yaml":   "x\n",
		".starboard/base/shell/extra/y/z.yaml": "z\n",
	})
	code, out, _ = f.run("lint")
	assert.Equal(t, ExitFindings, code)
	assert.Contains(t, out, "error extends-vendor-stale")
	code, out, _ = f.run("extends", "status")
	assert.Equal(t, ExitOK, code)
	assert.Contains(t, out, "vendored: .starboard/base/shell/, stale")
	code, out, _ = f.run("extends", "vendor")
	assert.Equal(t, ExitOK, code, out)
	assert.NoDirExists(t, filepath.Join(f.app, ".starboard/base/shell/extra"))
	assert.Equal(t, shellOne, read(t, f.app, ".starboard/base/shell/screens.yaml"))

	// The base moves: the report, then the pin and the copy follow.
	write(t, f.base, map[string]string{"design/shell/screens.yaml": shellTwo})
	next := f.commit("two")
	code, out, _ = f.run("extends", "update")
	assert.Equal(t, ExitOK, code)
	assert.Equal(t, "shell: "+head[:12]+" → "+next[:12]+" (HEAD)\n"+
		"added:\n  tab-bar\n"+
		"removed:\n  app-footer (1 instance in this project will be widget-unknown)\n"+
		"changed:\n  app-header (1 instance in this project)\n"+
		"\nstarboard.yaml: extends.commit "+head+" → "+next+"\n", firstLines(out, 9))
	assert.Contains(t, out, "vendored shell at "+next)
	assert.Equal(t, shellTwo, read(t, f.app, ".starboard/base/shell/screens.yaml"))

	// Back to the first commit: only the label changed back and forth.
	code, out, _ = f.run("extends", "update", "--to", head, "--dry-run")
	assert.Equal(t, ExitOK, code)
	assert.Contains(t, out, "added:\n  app-footer\nremoved:\n  tab-bar\nchanged:\n  app-header (1 instance in this project)\n")

	// A ref that does not resolve, and a base that does not load there.
	code, _, errOut = f.run("extends", "update", "--to", "nope")
	assert.Equal(t, ExitUsage, code)
	assert.Contains(t, errOut, `no ref "nope"`)
	write(t, f.base, map[string]string{"design/shell/screens.yaml": "widgets: [\n"})
	broken := f.commit("broken")
	code, _, errOut = f.run("extends", "update")
	assert.Equal(t, ExitFindings, code)
	assert.Contains(t, errOut, "the base does not load at "+broken+" (HEAD); the pin is unchanged:\n")
	assert.Contains(t, errOut, "extends-invalid")
	assert.Contains(t, read(t, f.app, "starboard.yaml"), next)

	// A pin whose base does not load cannot be vendored.
	write(t, f.app, map[string]string{"starboard.yaml": f.config(broken, "")})
	code, out, errOut = f.run("extends", "vendor")
	assert.Equal(t, ExitFindings, code, out)
	assert.Contains(t, errOut, "the base does not load, so nothing was written")
}

// firstLines is s's first n lines.
func firstLines(s string, n int) string {
	lines := strings.SplitAfter(s, "\n")
	return strings.Join(lines[:min(n, len(lines))], "")
}

func TestExtendsUnchangedWidgets(t *testing.T) {
	f := newExtendsFixture(t)
	head := f.git("rev-parse", "HEAD")
	write(t, f.app, map[string]string{"starboard.yaml": f.config(head, "")})
	write(t, f.base, map[string]string{"design/shell/README.md": "the shell\n"})
	f.commit("readme")
	code, out, _ := f.run("extends", "update", "--dry-run")
	assert.Equal(t, ExitOK, code)
	assert.Contains(t, out, "the base's widgets are unchanged\n")
}

func TestExtendsLocalDir(t *testing.T) {
	f := newExtendsFixture(t)
	t.Setenv("STARBOARD_EXTENDS_DIR", f.base)
	code, out, _ := f.run("generate")
	require.Equal(t, ExitOK, code, out)
	code, out, _ = f.run("lint")
	assert.Equal(t, ExitOK, code, out)
	assert.Contains(t, out, "warn extends-local")
	code, out, _ = f.run("lint", "--strict")
	assert.Equal(t, ExitFindings, code, out)
	code, _, errOut := f.run("extends", "vendor")
	assert.Equal(t, ExitUsage, code)
	assert.Contains(t, errOut, "unset it to vendor the pin")
	code, _, errOut = f.run("extends", "update")
	assert.Equal(t, ExitUsage, code)
	assert.Contains(t, errOut, "unset it to update the pin")
	code, out, _ = f.run("extends", "status")
	assert.Equal(t, ExitOK, code)
	assert.Contains(t, out, "local: "+f.base+" (STARBOARD_EXTENDS_DIR")
}

func TestExtendsFetch(t *testing.T) {
	f := newExtendsFixture(t)
	head := f.git("rev-parse", "HEAD")
	write(t, f.app, map[string]string{"starboard.yaml": f.config(head, "")})
	code, out, _ := f.run("extends", "fetch")
	assert.Equal(t, ExitOK, code)
	assert.Regexp(t, regexp.MustCompile(`^fetched shell `+head+` into .*\.git\n$`), out)

	write(t, f.app, map[string]string{"starboard.yaml": f.config(noPin, "")})
	code, _, errOut := f.run("extends", "fetch")
	assert.Equal(t, ExitFindings, code)
	assert.Contains(t, errOut, "error extends-unavailable")

	t.Setenv("STARBOARD_CACHE", "")
	t.Setenv("HOME", "")
	t.Setenv("XDG_CACHE_HOME", "")
	if _, err := os.UserCacheDir(); err == nil {
		return
	}
	code, _, errOut = f.run("extends", "fetch")
	assert.Equal(t, ExitFindings, code)
	assert.Contains(t, errOut, "(cache (none))")
	code, out, _ = f.run("extends", "status")
	assert.Equal(t, ExitOK, code)
	assert.Contains(t, out, "cache: none (no cache directory")
}

func TestExtendsThisRepo(t *testing.T) {
	f := newExtendsFixture(t)
	write(t, f.app, map[string]string{"starboard.yaml": strings.Replace(f.config(noPin, ""), "repo: ../base", "repo: .", 1)})
	code, out, _ := f.run("extends", "fetch")
	assert.Equal(t, ExitOK, code)
	assert.Contains(t, out, "is in this repository (repo .)")
	code, out, _ = f.run("extends", "status")
	assert.Equal(t, ExitOK, code)
	assert.Contains(t, out, "cache: none (repo . is read from this repository's own objects)\ncached: -\n")
}

func TestExtendsRefusals(t *testing.T) {
	dir := t.TempDir()
	write(t, dir, map[string]string{"starboard.yaml": "version: 1\n"})
	for _, sub := range []string{"fetch", "status", "vendor", "update"} {
		code, _, errOut := run("--dir", dir, "extends", sub)
		assert.Equal(t, ExitUsage, code, sub)
		assert.Contains(t, errOut, "starboard.yaml has no extends block", sub)
		code, _, _ = run("--dir", dir, "extends", sub, "extra")
		assert.Equal(t, ExitUsage, code, sub)
	}
	write(t, dir, map[string]string{"starboard.yaml": "version: 1\nextends: {name: Shell}\n"})
	for _, sub := range []string{"fetch", "status", "vendor", "update"} {
		code, _, errOut := run("--dir", dir, "extends", sub)
		assert.Equal(t, ExitFindings, code, sub)
		assert.Contains(t, errOut, "extends-invalid", sub)
	}
	write(t, dir, map[string]string{"starboard.yaml": "version: [\n"})
	for _, sub := range []string{"fetch", "vendor", "update"} {
		code, _, _ := run("--dir", dir, "extends", sub)
		assert.Equal(t, ExitFindings, code, sub)
	}
	code, _, _ := run("--dir", filepath.Join(dir, "missing"), "extends", "status")
	assert.Equal(t, ExitUsage, code)
}

func TestInstanceCounts(t *testing.T) {
	reg, ds := registry.Parse([]byte(`screens:
  a.one:
    title: One
    area: a
    presentation: root
    layout:
      - {region: x, widget: card}
    layouts:
      phone:
        - {region: x, widget: card}
widgets:
  card:
    title: Card
    layout:
      - {region: c, kind: section, children: [{region: in, widget: chip}]}
  chip:
    title: Chip
    layout:
      - {region: c, kind: text, label: Chip}
`))
	require.Empty(t, ds)
	assert.Equal(t, map[string]int{"card": 2, "chip": 1}, instanceCounts(reg))
	assert.Equal(t, "abc", short("abc"))
}

// TestExtendsThisRepoShallow: with repo ., a pin this clone lacks is read
// from the working tree, which cannot be vendored; update pins HEAD.
func TestExtendsThisRepoShallow(t *testing.T) {
	f := newExtendsFixture(t)
	// The app lives in the base's repository, beside the shell.
	f.app = filepath.Join(f.base, "app")
	write(t, f.app, map[string]string{
		"starboard.yaml":          strings.Replace(f.config(noPin, ""), "repo: ../base", "repo: .", 1),
		"docs/flows/screens.yaml": appScreens,
	})
	head := f.commit("app")
	code, out, _ := f.run("generate")
	require.Equal(t, ExitOK, code, out)
	code, out, _ = f.run("lint")
	assert.Equal(t, ExitOK, code, out)
	assert.Contains(t, out, "this clone of the repository (repo .) does not have the pinned commit")
	code, _, errOut := f.run("extends", "vendor")
	assert.Equal(t, ExitUsage, code)
	assert.Contains(t, errOut, "so it cannot be vendored")

	code, out, errOut = f.run("extends", "update")
	assert.Equal(t, ExitOK, code, errOut)
	assert.Contains(t, out, "extends.commit "+noPin+" → "+head)
	code, out, _ = f.run("extends", "vendor")
	assert.Equal(t, ExitOK, code)
	assert.Contains(t, out, "vendored shell at "+head)
	assert.Equal(t, "s", plural(2))
}

func TestExtendsWriteErrors(t *testing.T) {
	f := newExtendsFixture(t)
	head := f.git("rev-parse", "HEAD")
	write(t, f.app, map[string]string{"starboard.yaml": f.config(head, ""), ".starboard/base/shell": "a file\n"})
	code, _, errOut := f.run("extends", "vendor")
	assert.Equal(t, ExitUsage, code)
	assert.NotEmpty(t, errOut)

	// repo . in a project that is in no git repository.
	dir := t.TempDir()
	write(t, dir, map[string]string{"starboard.yaml": strings.Replace(f.config(head, ""), "repo: ../base", "repo: .", 1)})
	code, _, errOut = run("--dir", dir, "extends", "update")
	assert.Equal(t, ExitUsage, code)
	assert.Contains(t, errOut, "repo . names the git repository the project is in")
}

// TestExtendsUnreadableCopy: a vendored file that links outside the
// project cannot be read, which every command reports.
func TestExtendsUnreadableCopy(t *testing.T) {
	f := newExtendsFixture(t)
	head := f.git("rev-parse", "HEAD")
	write(t, f.app, map[string]string{"starboard.yaml": f.config(head, "")})
	outside := filepath.Join(t.TempDir(), "outside.yaml")
	write(t, filepath.Dir(outside), map[string]string{"outside.yaml": shellOne})
	link := filepath.Join(f.app, ".starboard", "base", "shell", "screens.yaml")
	require.NoError(t, os.MkdirAll(filepath.Dir(link), 0o750))
	if err := os.Symlink(outside, link); err != nil {
		t.Skip("cannot make a symlink here:", err)
	}
	for _, args := range [][]string{{"extends", "status"}, {"extends", "vendor"}, {"lint"}} {
		code, _, errOut := f.run(args...)
		assert.Equal(t, ExitUsage, code, args)
		assert.NotEmpty(t, errOut, args)
	}
}
