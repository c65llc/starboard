// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package lint

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/c65llc/starboard/internal/diag"
	"github.com/c65llc/starboard/internal/project"
)

const basePin = "0123456789abcdef0123456789abcdef01234567"

// shellWidgets is a base's screens.yaml: one widget linked to its tokens,
// with a style pick and an instance of the other.
const shellWidgets = `widgets:
  app-header:
    title: App header
    tokens: app-header
    layout:
      - region: header
        kind: bar
        style: {surface: header-bg}
        children:
          - {region: back, widget: crumb}
  crumb:
    title: Crumb
    layout:
      - {region: back, kind: action, label: Back, style: {accent: accent}}
`

// withBase is files with a vendored copy of base shell (shellWidgets) and
// its lock, and an extends block appended to starboard.yaml.
func withBase(files map[string]string, overrides string) (map[string]string, int) {
	out := map[string]string{}
	for k, v := range files {
		out[k] = v
	}
	line := strings.Count(out[cfgFile], "\n") + 1
	out[cfgFile] += "extends:\n  name: shell\n  repo: ../shell\n  commit: " + basePin + "\n" + overrides
	out[".starboard/base/shell/screens.yaml"] = shellWidgets
	digest := project.BaseDigest(map[string][]byte{"screens.yaml": []byte(shellWidgets)})
	out[project.LockFile] = string(project.LockFor(project.BaseInfo{Name: "shell", Repo: "../shell", Commit: basePin, Digest: digest}))
	return out, line
}

func TestBaseWidgetTokens(t *testing.T) {
	files, line := withBase(designFiles(t, designConfig(""), nil), "")
	onExtends := []at{{cfgFile, line, "extends"}}

	// The fixture contract has accent but no header-bg, and declares no
	// tokens for app-header.
	assert.Equal(t, onExtends, runDesign(t, "style-token-missing", files))
	assert.Equal(t, onExtends, runDesign(t, "widget-tokens-missing", files))

	p := mkProject(t, with(files))
	ds := rule(t, "style-token-missing").Run(p, &Context{Limits: p.Config.Limits})
	require.Len(t, ds, 1)
	assert.Contains(t, ds[0].Message, `base widget app-header (base "shell") has a style surface naming token header-bg`)
	ds = rule(t, "widget-tokens-missing").Run(p, &Context{Limits: p.Config.Limits})
	require.Len(t, ds, 1)
	assert.Contains(t, ds[0].Message, "airframe widget declare app-header")
}

func TestBaseWidgetsInScreens(t *testing.T) {
	files, _ := withBase(base(), "")
	files[screensYML] = strings.Replace(baseScreens, "    layout:\n", "    layout:\n      - {region: shell-top, widget: app-header}\n", 1)
	p := mkProject(t, files)
	res := Run(p, nil, Options{})
	for _, d := range res.Diagnostics {
		assert.NotEqual(t, diag.Error, d.Severity, "%s: %s", d.Rule, d.Message)
	}
	assert.Equal(t, "bar", p.Registry.Screens[p.Registry.Order[0]].Layout[0].Kind)
}

func TestExtendsLocalSeverity(t *testing.T) {
	local := diag.Diagnostic{Rule: "extends-local", Severity: diag.Warn, File: cfgFile, Line: 3, Message: "read from a working tree"}
	severityOf := func(cfg string) []diag.Severity {
		p := mkProject(t, with(map[string]string{cfgFile: cfg}))
		var out []diag.Severity
		for _, d := range Run(p, []diag.Diagnostic{local}, Options{}).Diagnostics {
			if d.Rule == "extends-local" {
				out = append(out, d.Severity)
			}
		}
		return out
	}
	assert.Equal(t, []diag.Severity{diag.Warn}, severityOf(baseConfig))
	assert.Empty(t, severityOf(baseConfig+"lint:\n  rules:\n    extends-local: off\n"))
	assert.Equal(t, []diag.Severity{diag.Error}, severityOf(baseConfig+"lint:\n  rules:\n    extends-local: error\n"))
}

func TestVendorCopyIsNotAScreenFile(t *testing.T) {
	cfg := "version: 1\nplatforms:\n  ios:\n    formFactors: [phone]\n    roots: [.]\n    screenFiles: ['**/screens.yaml']\nareas: [trip]\n"
	files, _ := withBase(map[string]string{cfgFile: cfg, screensYML: "unmapped:\n  - {path: docs/flows/screens.yaml, reason: the registry}\n"}, "")
	p := mkProject(t, files)
	assert.Empty(t, rule(t, "unregistered-screen-file").Run(p, &Context{}))
}
