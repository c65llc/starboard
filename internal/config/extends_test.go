// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package config

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const pin = "0123456789abcdef0123456789abcdef01234567"

func TestParseExtends(t *testing.T) {
	src := "version: 1\nextends:\n  name: app-shell\n  repo: https://example.invalid/shell.git\n  commit: " + pin +
		"\n  path: design/shell\n  overrides:\n    - {widget: app-header, reason: The app's header has a search field.}\n"
	cfg, ds := Parse([]byte(src))
	require.Empty(t, ds)
	require.NotNil(t, cfg.Extends)
	e := cfg.Extends
	assert.Equal(t, "app-shell", e.Name)
	assert.Equal(t, "https://example.invalid/shell.git", e.Repo)
	assert.Equal(t, pin, e.Commit)
	assert.Equal(t, "design/shell", e.Path)
	assert.Equal(t, 2, e.Line)
	assert.Equal(t, []Override{{Widget: "app-header", Reason: "The app's header has a search field.", Line: 8}}, e.Overrides)
	assert.True(t, e.Overridden("app-header"))
	assert.False(t, e.Overridden("app-footer"))
	assert.Equal(t, `base "app-shell" (path design/shell)`, e.Label())

	cfg, ds = Parse([]byte("version: 1\nextends: {name: shell, repo: ., commit: " + pin + ", overrides: }\n"))
	require.Empty(t, ds)
	assert.Equal(t, `base "shell"`, cfg.Extends.Label())
	assert.Empty(t, cfg.Extends.Path)
	assert.Empty(t, cfg.Extends.Overrides)

	cfg, ds = Parse([]byte(minimal))
	require.Empty(t, ds)
	assert.Nil(t, cfg.Extends)
}

func TestParseExtendsInvalid(t *testing.T) {
	head := "version: 1\nextends:\n"
	ok := "  name: shell\n  repo: ../shell\n  commit: " + pin + "\n"
	for name, tc := range map[string]struct{ src, want string }{
		"null":              {"version: 1\nextends:\n", "extends must be a mapping"},
		"list":              {"version: 1\nextends: [a]\n", "extends must be a mapping"},
		"unknown key":       {head + ok + "  branch: main\n", "unknown key branch"},
		"no name":           {head + "  repo: ../shell\n  commit: " + pin + "\n", "extends.name is required"},
		"no repo":           {head + "  name: shell\n  commit: " + pin + "\n", "extends.repo is required"},
		"no commit":         {head + "  name: shell\n  repo: ../shell\n", "extends.commit is required"},
		"bad name":          {head + "  name: Shell\n  repo: ../shell\n  commit: " + pin + "\n", "lowercase letters and digits"},
		"short commit":      {head + "  name: shell\n  repo: ../shell\n  commit: abc1234\n", "full 40-character"},
		"numeric commit":    {head + "  name: shell\n  repo: ../shell\n  commit: 1234567890123456789012345678901234567890\n", "read as a number; quote it"},
		"empty repo":        {head + "  name: shell\n  repo: \"\"\n  commit: " + pin + "\n", "must not be empty"},
		"root path":         {head + ok + "  path: .\n", "leave path out"},
		"climbing path":     {head + ok + "  path: ../x\n", "clean slash path"},
		"absolute path":     {head + ok + "  path: /x\n", "clean slash path"},
		"unclean path":      {head + ok + "  path: a//b\n", "clean slash path"},
		"backslash path":    {head + ok + "  path: a\\b\n", "clean slash path"},
		"drive path":        {head + ok + "  path: C:/x\n", "clean slash path"},
		"overrides map":     {head + ok + "  overrides: {a: b}\n", "must be a list"},
		"override null":     {head + ok + "  overrides:\n    -\n", "must be a mapping with widget and reason"},
		"override scalar":   {head + ok + "  overrides: [a]\n", "must be a mapping"},
		"override unknown":  {head + ok + "  overrides:\n    - {widget: a, reason: r, why: x}\n", "unknown key why"},
		"override reason":   {head + ok + "  overrides:\n    - {widget: a}\n", "reason is required"},
		"override widget":   {head + ok + "  overrides:\n    - {reason: r}\n", "widget is required"},
		"override blank":    {head + ok + "  overrides:\n    - {widget: a, reason: \" \"}\n", "must say why"},
		"override repeated": {head + ok + "  overrides:\n    - {widget: a, reason: r}\n    - {widget: a, reason: s}\n", "already overridden on line 7"},
	} {
		t.Run(name, func(t *testing.T) {
			cfg, ds := Parse([]byte(tc.src))
			require.NotNil(t, cfg)
			assert.Nil(t, cfg.Extends, "a block with a problem is left out")
			assert.True(t, cfg.ExtendsBroken)
			require.NotEmpty(t, ds)
			for _, d := range ds {
				assert.Equal(t, "extends-invalid", d.Rule, d.Message)
				assert.True(t, d.Path == "extends" || strings.HasPrefix(d.Path, "extends."), d.Path)
			}
			assert.Contains(t, ds[0].Message, tc.want)
		})
	}
}

func TestContentOutsideVendor(t *testing.T) {
	for _, content := range []string{".starboard", ".starboard/base", ".starboard/base/shell/", "./.starboard/base/x"} {
		_, ds := Parse([]byte("version: 1\ncontent: " + content + "\n"))
		require.Len(t, ds, 1, content)
		assert.Equal(t, "config-invalid", ds[0].Rule)
		assert.Equal(t, "content", ds[0].Path)
		assert.Contains(t, ds[0].Message, ".starboard/base/")
	}
	_, ds := Parse([]byte("version: 1\ncontent: .starboard-docs\n"))
	assert.Empty(t, ds)
}

func TestRepin(t *testing.T) {
	to := strings.Repeat("f", 40)
	src := "version: 1 # pinned\r\nextends:\r\n  name: shell\r\n  commit: \"" + pin + "\" # " + pin + "\r\n"
	out, err := Repin([]byte(src), pin, to)
	require.NoError(t, err)
	assert.Equal(t, "version: 1 # pinned\r\nextends:\r\n  name: shell\r\n  commit: \""+to+"\" # "+pin+"\r\n", string(out))

	flow := "version: 1\nextends: {name: shell, repo: ., commit: " + pin + "}"
	out, err = Repin([]byte(flow), pin, to)
	require.NoError(t, err)
	assert.Equal(t, strings.Replace(flow, pin, to, 1), string(out))

	for name, tc := range map[string]struct{ src, from string }{
		"not yaml":      {"a: [", pin},
		"no extends":    {"version: 1\n", pin},
		"commit a list": {"extends:\n  commit: [a]\n", pin},
		"other commit":  {"extends:\n  commit: " + pin + "\n", to},
		"empty":         {"", pin},
	} {
		_, err := Repin([]byte(tc.src), tc.from, to)
		assert.Error(t, err, name)
	}
}
