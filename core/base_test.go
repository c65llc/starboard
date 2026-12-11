// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package core

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/c65llc/starboard/internal/config"
	"github.com/c65llc/starboard/internal/project"
)

const (
	basePin    = "0123456789abcdef0123456789abcdef01234567"
	baseShell  = "widgets:\n  app-header:\n    title: App header\n    layout:\n      - {region: header, kind: header, label: Trip planner}\n"
	baseConfig = "version: 1\nplatforms:\n  web:\n    formFactors: [web-wide]\nareas: [plans]\nextends:\n  name: shell\n  repo: ../shell\n  commit: " + basePin + "\n"
)

// baseProject is widgetProject extending base shell through a vendored
// copy, with its lock, and placing the base's app-header.
func baseProject(more string) Files {
	f := widgetProject()
	f[config.FileName] = baseConfig + more
	f[screensFile] = strings.Replace(widgetScreens, "    layout:\n      - region: pro\n", "    layout:\n      - {region: top, widget: app-header}\n      - region: pro\n", 1)
	f[".starboard/base/shell/screens.yaml"] = baseShell
	f[project.LockFile] = string(project.LockFor(project.BaseInfo{
		Name: "shell", Repo: "../shell", Commit: basePin,
		Digest:  project.BaseDigest(map[string][]byte{"screens.yaml": []byte(baseShell)}),
		Widgets: []string{"app-header"},
	}))
	return f
}

func TestModelBaseWidgets(t *testing.T) {
	m, err := Model(baseProject(""))
	require.NoError(t, err)
	require.Len(t, m.Widgets, 2)
	assert.Equal(t, "price-card", m.Widgets[0].ID)
	assert.Empty(t, m.Widgets[0].Base)
	assert.Equal(t, "app-header", m.Widgets[1].ID)
	assert.Equal(t, "shell", m.Widgets[1].Base)
	assert.Equal(t, 2, m.Widgets[1].Line, "the line in the base's screens.yaml")
	require.NotNil(t, m.Base)
	assert.Equal(t, "shell", m.Base.Name)
	assert.Equal(t, "../shell", m.Base.Repo)
	assert.Equal(t, basePin, m.Base.Commit)
	assert.Equal(t, ".starboard/base/shell", m.Base.Vendored)
	assert.True(t, strings.HasPrefix(m.Base.Digest, "sha256:"))

	res, err := Lint(baseProject(""), false)
	require.NoError(t, err)
	for _, d := range res.Diagnostics {
		if d.Rule != "generated-stale" {
			assert.NotEqual(t, "error", string(d.Severity), "%s: %s", d.Rule, d.Message)
		}
	}

	m, err = Model(widgetProject())
	require.NoError(t, err)
	assert.Nil(t, m.Base)
}

func TestModelWithoutVendoredCopy(t *testing.T) {
	f := baseProject("")
	delete(f, ".starboard/base/shell/screens.yaml")
	m, err := Model(f)
	require.NoError(t, err)
	assert.Nil(t, m.Base)
	require.Len(t, m.Widgets, 1)
	res, err := Lint(f, false)
	require.NoError(t, err)
	var rules []string
	for _, d := range res.Diagnostics {
		if string(d.Severity) == "error" {
			rules = append(rules, d.Rule)
		}
	}
	assert.Equal(t, []string{"extends-unsupported"}, rules)
}

func TestRenderBaseWidget(t *testing.T) {
	svg, err := RenderWidget(baseProject(""), "app-header", nil)
	require.NoError(t, err)
	assert.Contains(t, svg, "<title>App header — widget</title>")
	assert.Contains(t, svg, "Trip planner")
	svg, err = Render(baseProject(""), "plans.home", "web-wide", nil)
	require.NoError(t, err)
	assert.Contains(t, svg, "Trip planner")
}

func TestEditRefusesBaseWidgets(t *testing.T) {
	for name, op := range map[string]EditOp{
		"set":        {Op: "set", Widget: "app-header", Path: "layout[0]", Key: "label", Value: "Mine"},
		"remove":     {Op: "removeWidget", Widget: "app-header"},
		"insert":     {Op: "insertRegion", Widget: "app-header", Path: "layout[0]", Index: 0, Value: map[string]any{"region": "x", "kind": "text", "label": "X"}},
		"redefine":   {Op: "addWidget", Value: map[string]any{"id": "app-header", "title": "Mine", "layout": []any{map[string]any{"region": "r", "kind": "text", "label": "R"}}}},
		"removeRgn":  {Op: "removeRegion", Widget: "app-header", Path: "layout[0]"},
		"moveRegion": {Op: "moveRegion", Widget: "app-header", Path: "layout[0]", Index: 0},
	} {
		t.Run(name, func(t *testing.T) {
			_, err := Edit(baseProject(""), []EditOp{op})
			require.ErrorIs(t, err, ErrBaseWidget)
			assert.Contains(t, err.Error(), `base "shell"`)
		})
	}
	// The project's own widgets, and its screens' instances of base
	// widgets, stay editable.
	res, err := Edit(baseProject(""), []EditOp{
		{Op: "set", Widget: "price-card", Path: "layout[0].children[0]", Key: "label", Value: "Name"},
		{Op: "set", Screen: "plans.home", Path: "layout[0]", Key: "region", Value: "header"},
	})
	require.NoError(t, err)
	assert.Contains(t, res.Files[screensFile], "{region: header, widget: app-header}")
}

func TestEditRedefinesOverriddenBaseWidget(t *testing.T) {
	f := baseProject("  overrides:\n    - widget: app-header\n      reason: Ours carries a switcher.\n")
	res, err := Edit(f, []EditOp{{Op: "addWidget", Value: map[string]any{
		"id": "app-header", "title": "Our header",
		"layout": []any{map[string]any{"region": "r", "kind": "header", "label": "Ours"}},
	}}})
	require.NoError(t, err)
	assert.Contains(t, res.Files[screensFile], "Our header")
	for k, v := range res.Files {
		f[k] = v
	}
	m, err := Model(f)
	require.NoError(t, err)
	for _, w := range m.Widgets {
		if w.ID == "app-header" {
			assert.Empty(t, w.Base, "the project's own widget replaces the base's")
		}
	}
	// Now the project's own, it is editable.
	_, err = Edit(f, []EditOp{{Op: "set", Widget: "app-header", Path: "layout[0]", Key: "label", Value: "Ours again"}})
	require.NoError(t, err)
}

func TestLinkRefusesBaseWidget(t *testing.T) {
	_, err := LinkWidget(baseProject(""), "app-header")
	require.ErrorIs(t, err, ErrBaseWidget)
}

func TestScopeReadsTheVendoredCopy(t *testing.T) {
	f := baseProject("")
	f[".starboard/captures/plan.json"] = "{}"
	f[".starboard/base/other/screens.yaml"] = baseShell
	s, err := Scope(f)
	require.NoError(t, err)
	assert.Contains(t, s.Walk, ".starboard/base/shell")
	assert.Contains(t, s.Named, project.LockFile)
	assert.Contains(t, s.Read, ".starboard/base/shell/screens.yaml")
	assert.Contains(t, s.Read, project.LockFile)
	assert.NotContains(t, s.Read, ".starboard/captures/plan.json")
	assert.NotContains(t, s.Read, ".starboard/base/other/screens.yaml")

	s, err = Scope(widgetProject())
	require.NoError(t, err)
	assert.NotContains(t, s.Named, project.LockFile)
}

func TestAddWalk(t *testing.T) {
	assert.Equal(t, []string{"."}, addWalk([]string{"."}, "a/b"))
	assert.Equal(t, []string{"a"}, addWalk([]string{"a"}, "a/b"))
	assert.Equal(t, []string{"a/b", "z"}, addWalk([]string{"a/b/c", "z"}, "a/b"))
	assert.Equal(t, []string{"a/b", "c"}, addWalk([]string{"c"}, "a/b"))
}
