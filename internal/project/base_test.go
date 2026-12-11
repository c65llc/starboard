// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package project

import (
	"encoding/json"
	"errors"
	"io/fs"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/c65llc/starboard/internal/config"
	"github.com/c65llc/starboard/internal/diag"
)

const (
	pinA = "0123456789abcdef0123456789abcdef01234567"

	shellYAML = `widgets:
  app-header:
    title: App header
    tokens: app-header
    layout:
      - region: header
        kind: bar
        children:
          - {region: title, kind: header, label: Title}
  app-footer:
    title: App footer
    layout:
      - {region: footer, kind: footer, label: Footer}
`
	appScreens = `screens:
  trip.home:
    title: Home
    area: trip
    presentation: root
    layout:
      - {region: top, widget: app-header}
`
)

// extendsConfig is a starboard.yaml extending base shell at path, with
// more appended to the extends block.
func extendsConfig(path, more string) string {
	s := "version: 1\nareas: [trip]\nextends:\n  name: shell\n  repo: ../shell\n  commit: " + pinA + "\n"
	if path != "" {
		s += "  path: " + path + "\n"
	}
	return s + more
}

// repoSource serves repo as the base's repository, as the git source does,
// with info and ds.
type repoSource struct {
	repo fs.FS
	info BaseInfo
	ds   []diag.Diagnostic
}

func (s repoSource) Base(_ fs.FS, _ *config.Extends, _ string) (fs.FS, BaseInfo, []diag.Diagnostic) {
	return s.repo, s.info, s.ds
}

// closingFS is an fs.FS that records being closed.
type closingFS struct {
	fs.FS
	closed *bool
}

func (c closingFS) Close() error { *c.closed = true; return nil }

func app(cfg string, more map[string]string) MemFS {
	m := MemFS{"starboard.yaml": []byte(cfg), "docs/flows/screens.yaml": []byte(appScreens)}
	for k, v := range more {
		m[k] = []byte(v)
	}
	return m
}

func rules(ds []diag.Diagnostic) []string {
	var out []string
	for _, d := range ds {
		out = append(out, d.Rule)
	}
	return out
}

// vendored is app's files with a vendored copy of shell and its lock.
func vendored(t *testing.T, cfg string) MemFS {
	t.Helper()
	files := map[string][]byte{"screens.yaml": []byte(shellYAML)}
	lock := LockFor(BaseInfo{Name: "shell", Repo: "../shell", Commit: pinA, Path: "design/shell", Digest: BaseDigest(files)})
	return app(cfg, map[string]string{".starboard/base/shell/screens.yaml": shellYAML, LockFile: string(lock)})
}

func TestLoadBaseFromRepo(t *testing.T) {
	closed := false
	repo := closingFS{fstest.MapFS{"design/shell/screens.yaml": {Data: []byte(shellYAML)}}, &closed}
	p, ds, err := LoadWith(app(extendsConfig("design/shell", ""), nil), repoSource{repo: repo}, "/abs/app")
	require.NoError(t, err)
	assert.Empty(t, ds)
	assert.True(t, closed, "the loader closes the base's FS")
	require.NotNil(t, p.Base)
	assert.Equal(t, "shell", p.Base.Name)
	assert.Equal(t, pinA, p.Base.Commit)
	assert.Equal(t, "design/shell", p.Base.Path)
	assert.Equal(t, []string{"app-header", "app-footer"}, p.Base.Widgets)
	assert.Equal(t, BaseDigest(map[string][]byte{"screens.yaml": []byte(shellYAML)}), p.Base.Digest)
	assert.Equal(t, map[string][]byte{"screens.yaml": []byte(shellYAML)}, p.BaseFiles)
	assert.Equal(t, "bar", p.Registry.Screens["trip.home"].Layout[0].Kind)
	assert.Equal(t, "shell", p.Registry.Widgets["app-footer"].Base)
	_, inSources := p.Sources["design/shell/screens.yaml"]
	assert.False(t, inSources, "the base's files are not the project's sources")

	host := p.HostFiles()
	assert.Equal(t, shellYAML, string(host[".starboard/base/shell/screens.yaml"]))
	var lock Lock
	require.NoError(t, json.Unmarshal(host[LockFile], &lock))
	assert.Equal(t, 1, lock.Version)
	assert.Equal(t, LockPin{Name: "shell", Repo: "../shell", Commit: pinA, Path: "design/shell", Digest: p.Base.Digest}, lock.Extends)
	assert.Equal(t, []string{"app-header", "app-footer"}, lock.Widgets)

	// What core is handed loads the same base from the vendored copy.
	hp, hds, err := Load(MemFS(host))
	require.NoError(t, err)
	assert.Empty(t, hds)
	assert.Equal(t, p.Base.Digest, hp.Base.Digest)
	assert.Equal(t, ".starboard/base/shell", hp.Base.Vendored)
}

func TestLoadBaseAtRoot(t *testing.T) {
	repo := fstest.MapFS{"screens.yaml": {Data: []byte(shellYAML)}}
	p, ds, err := LoadWith(app(extendsConfig("", ""), nil), repoSource{repo: repo}, "")
	require.NoError(t, err)
	assert.Empty(t, ds)
	assert.Equal(t, []string{"app-header", "app-footer"}, p.Registry.BaseWidgetOrder)
	assert.Equal(t, MemFS(p.Sources), MemFS(func() map[string][]byte {
		m := p.HostFiles()
		delete(m, ".starboard/base/shell/screens.yaml")
		delete(m, LockFile)
		return m
	}()))
}

func TestLoadBaseUnavailable(t *testing.T) {
	cfg := extendsConfig("design/shell", "")
	repo := fstest.MapFS{"design/shell/screens.yaml": {Data: []byte(shellYAML)}}
	bad := diag.Diagnostic{Rule: "extends-unavailable", Severity: diag.Error, File: "starboard.yaml", Line: 3, Message: "gone"}
	warn := diag.Diagnostic{Rule: "extends-local", Severity: diag.Warn, File: "starboard.yaml", Line: 3, Message: "local"}
	for name, tc := range map[string]struct {
		src  BaseSource
		want string
	}{
		"source error":       {repoSource{ds: []diag.Diagnostic{bad}}, "gone"},
		"no fs":              {repoSource{}, "could not be read"},
		"no folder":          {repoSource{repo: fstest.MapFS{"other/screens.yaml": {Data: []byte(shellYAML)}}}, "no folder design/shell in ../shell at commit " + pinA},
		"folder is a file":   {repoSource{repo: fstest.MapFS{"design/shell": {Data: []byte("x")}}}, "no folder design/shell"},
		"no screens":         {repoSource{repo: fstest.MapFS{"design/shell/readme.md": {Data: []byte("x")}}}, "no screens.yaml in design/shell/ of"},
		"broken screens":     {repoSource{repo: fstest.MapFS{"design/shell/screens.yaml": {Data: []byte("widgets: [\n")}}}, "screens.yaml:1 of"},
		"bad widget":         {repoSource{repo: fstest.MapFS{"design/shell/screens.yaml": {Data: []byte("widgets:\n  x: {layout: [{region: a, kind: text}]}\n")}}}, "x.title is required (schema-invalid)"},
		"self":               {repoSource{repo: repo, info: BaseInfo{SelfKnown: true, Self: "design/shell/.."}}, "own content folder"},
		"working tree read":  {repoSource{repo: fstest.MapFS{}, info: BaseInfo{Local: "/work/shell"}}, "the working tree at /work/shell"},
		"warning then error": {repoSource{repo: fstest.MapFS{}, ds: []diag.Diagnostic{warn}}, "no folder"},
	} {
		t.Run(name, func(t *testing.T) {
			conf := cfg
			if name == "self" {
				conf = strings.Replace(cfg, "path: design/shell", "path: design/docs/flows", 1)
				tc.src = repoSource{repo: fstest.MapFS{"design/docs/flows/screens.yaml": {Data: []byte(shellYAML)}}, info: BaseInfo{SelfKnown: true, Self: "design"}}
			}
			p, ds, err := LoadWith(app(conf, nil), tc.src, "")
			require.NoError(t, err)
			require.NotNil(t, p)
			assert.Nil(t, p.Base)
			require.NotEmpty(t, ds)
			var msgs []string
			for _, d := range ds {
				msgs = append(msgs, d.Message)
				assert.True(t, strings.HasPrefix(d.Rule, "extends-"), d.Rule)
			}
			assert.Contains(t, strings.Join(msgs, "\n"), tc.want)
			assert.Equal(t, "app-header", p.Registry.Screens["trip.home"].Layout[0].Widget)
			assert.NotContains(t, rules(ds), "widget-unknown", "the base's own finding stands for its widgets")
		})
	}
}

// TestLoadBrokenExtends: an extends block with an error is reported once,
// as extends-invalid, not as widget-unknown for each base instance.
func TestLoadBrokenExtends(t *testing.T) {
	conf := strings.Replace(extendsConfig("", ""), pinA, "main", 1)
	p, ds, err := Load(app(conf, nil))
	require.NoError(t, err)
	require.NotNil(t, p)
	assert.Nil(t, p.Base)
	assert.Equal(t, []string{"extends-invalid"}, rules(ds))
}

func TestLoadBaseReadErrors(t *testing.T) {
	cfg := extendsConfig("design/shell", "")
	boom := errors.New("disk on fire")
	_, _, err := LoadWith(app(cfg, nil), repoSource{repo: errFS{stat: boom}}, "")
	assert.ErrorIs(t, err, boom)
	_, _, err = LoadWith(app(extendsConfig("", ""), nil), repoSource{repo: errFS{read: boom}}, "")
	assert.ErrorIs(t, err, boom)
}

// errFS fails Stat or Open with its errors.
type errFS struct{ stat, read error }

func (e errFS) Open(_ string) (fs.File, error) {
	if e.read != nil {
		return nil, e.read
	}
	return nil, e.stat
}

func (e errFS) Stat(string) (fs.FileInfo, error) { return nil, e.stat }

func TestLoadOverrides(t *testing.T) {
	repo := fstest.MapFS{"screens.yaml": {Data: []byte(shellYAML)}}
	own := appScreens + "widgets:\n  app-footer:\n    title: My footer\n    layout:\n      - {region: f, kind: footer}\n"
	files := app(extendsConfig("", "  overrides:\n    - {widget: app-footer, reason: Ours has links.}\n"), nil)
	files["docs/flows/screens.yaml"] = []byte(own)
	p, ds, err := LoadWith(files, repoSource{repo: repo}, "")
	require.NoError(t, err)
	assert.Empty(t, ds)
	assert.Equal(t, "My footer", p.Registry.Widgets["app-footer"].Title)

	// An override of a widget the base lacks, and of one the project does
	// not redefine.
	files = app(extendsConfig("", "  overrides:\n    - {widget: nav, reason: r}\n    - {widget: app-header, reason: r}\n"), nil)
	_, ds, err = LoadWith(files, repoSource{repo: repo}, "")
	require.NoError(t, err)
	require.Len(t, ds, 2)
	assert.Equal(t, []string{"extends-invalid", "extends-invalid"}, rules(ds))
	assert.Equal(t, 8, ds[0].Line)
	assert.Contains(t, ds[0].Message, "names widget nav, which the base does not define")
	assert.Equal(t, 9, ds[1].Line)
	assert.Contains(t, ds[1].Message, "defines no widget app-header of its own")
}

func TestLoadVendored(t *testing.T) {
	cfg := extendsConfig("design/shell", "")
	p, ds, err := Load(vendored(t, cfg))
	require.NoError(t, err)
	assert.Empty(t, ds)
	assert.Equal(t, ".starboard/base/shell", p.Base.Vendored)
	assert.Equal(t, "bar", p.Registry.Screens["trip.home"].Layout[0].Kind)

	// No copy: this build cannot fetch the base.
	p, ds, err = Load(app(cfg, nil))
	require.NoError(t, err)
	require.Len(t, ds, 1)
	assert.Equal(t, "extends-unsupported", ds[0].Rule)
	assert.Equal(t, 3, ds[0].Line)
	assert.Contains(t, ds[0].Message, "run starboard extends vendor")
	assert.Nil(t, p.Base)
}

func TestVendorStale(t *testing.T) {
	cfg := extendsConfig("design/shell", "")
	for name, tc := range map[string]struct {
		edit func(m MemFS)
		want string
	}{
		"edited":   {func(m MemFS) { m[".starboard/base/shell/screens.yaml"] = []byte(shellYAML + "# edited\n") }, "a file there was edited, added or removed"},
		"added":    {func(m MemFS) { m[".starboard/base/shell/notes.md"] = []byte("x") }, "a file there was edited"},
		"no lock":  {func(m MemFS) { delete(m, LockFile) }, "there is no starboard.lock.json"},
		"bad lock": {func(m MemFS) { m[LockFile] = []byte("{") }, "does not parse"},
		"no digest": {func(m MemFS) {
			m[LockFile] = []byte(`{"extends":{"name":"shell","repo":"../shell","commit":"` + pinA + `","path":"design/shell"}}`)
		}, "records no digest"},
		"other pin":     {func(m MemFS) { m["starboard.yaml"] = []byte(strings.Replace(cfg, pinA, strings.Repeat("a", 40), 1)) }, "not the pin starboard.yaml names"},
		"other path":    {func(m MemFS) { m["starboard.yaml"] = []byte(extendsConfig("", "")) }, "path design/shell), not the pin"},
		"lock is a dir": {func(m MemFS) { delete(m, LockFile); m[LockFile+"/x"] = []byte("x") }, "read starboard.lock.json"},
	} {
		t.Run(name, func(t *testing.T) {
			m := vendored(t, cfg)
			tc.edit(m)
			p, ds, err := Load(m)
			if name == "lock is a dir" {
				require.Error(t, err)
				assert.Contains(t, err.Error(), tc.want)
				return
			}
			require.NoError(t, err)
			require.Len(t, ds, 1)
			assert.Equal(t, "extends-vendor-stale", ds[0].Rule)
			assert.Contains(t, ds[0].Message, tc.want)
			assert.Contains(t, ds[0].Message, "run starboard extends vendor")
			require.NotNil(t, p.Base, "the project still loads from the copy")
		})
	}

	// Read from git at the pin, the copy is checked against what was read.
	repo := fstest.MapFS{"design/shell/screens.yaml": {Data: []byte(shellYAML)}}
	m := vendored(t, cfg)
	_, ds, err := LoadWith(m, repoSource{repo: repo}, "")
	require.NoError(t, err)
	assert.Empty(t, ds)
	m[".starboard/base/shell/screens.yaml"] = []byte("widgets:\n")
	_, ds, err = LoadWith(m, repoSource{repo: repo}, "")
	require.NoError(t, err)
	require.Len(t, ds, 1)
	assert.Contains(t, ds[0].Message, "is not the base at the pinned commit "+pinA)

	// A working tree read in place of the pin checks nothing.
	_, ds, err = LoadWith(m, repoSource{repo: repo, info: BaseInfo{Local: "/w"}}, "")
	require.NoError(t, err)
	assert.Empty(t, ds)
}

func TestVendorHelpers(t *testing.T) {
	assert.Equal(t, ".starboard/base/shell", VendorPath("shell"))
	assert.True(t, InVendor(".starboard/base/shell/screens.yaml"))
	assert.True(t, InVendor("./.starboard/base"))
	assert.False(t, InVendor(".starboard/captures/a.png"))
	assert.False(t, InVendor(".starboard/basement/a"))

	lf := BaseDigest(map[string][]byte{"a": []byte("x\ny\n")})
	assert.Equal(t, lf, BaseDigest(map[string][]byte{"a": []byte("x\r\ny\r\n")}), "CRLF counts as LF")
	assert.NotEqual(t, lf, BaseDigest(map[string][]byte{"b": []byte("x\ny\n")}), "the path counts")
	assert.Regexp(t, `^sha256:[0-9a-f]{64}$`, lf)

	files, err := VendoredFiles(MemFS{"a": []byte("x")}, "shell")
	require.NoError(t, err)
	assert.Nil(t, files)
	files, err = VendoredFiles(MemFS{".starboard/base/shell": []byte("a file")}, "shell")
	require.NoError(t, err)
	assert.Nil(t, files)
	_, err = VendoredFiles(errFS{stat: errors.New("boom")}, "shell")
	assert.Error(t, err)

	// Without a project of its own, the vendored source has nothing to read.
	_, _, ds := Vendored{}.Base(MemFS{".starboard/base/shell/screens.yaml/x": []byte("")}, &config.Extends{Name: "shell", Line: 4}, "")
	require.Len(t, ds, 1)
	assert.Equal(t, "extends-unsupported", ds[0].Rule)
	assert.Equal(t, 4, ds[0].Line)
	assert.Equal(t, diag.DocsURL("extends-unsupported"), ds[0].Docs)

	p := &Project{Sources: map[string][]byte{"a": []byte("b")}}
	assert.Equal(t, map[string][]byte{"a": []byte("b")}, p.HostFiles())
	assert.Equal(t, "", pathSuffix(""))
}
