// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package lint

import (
	"os"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/c65llc/starboard/internal/diag"
)

// designLine is the line of the design key when designConfig appends it to
// baseConfig.
var designLine = strings.Count(baseConfig, "\n") + 1

func fixtureFile(t *testing.T, name string) string {
	t.Helper()
	data, err := os.ReadFile("../design/testdata/" + name) //nolint:gosec // G304: a fixture of the design package
	require.NoError(t, err)
	return string(data)
}

// designConfig is baseConfig linking brand/ with extra under design:.
func designConfig(extra string) string {
	return baseConfig + "design:\n  path: brand\n" + extra
}

// designFiles is a project with the fixture design system under brand/, and
// the starboard.yaml given.
func designFiles(t *testing.T, config string, over map[string]string) map[string]string {
	t.Helper()
	files := map[string]string{
		cfgFile:               config,
		"brand/airframe.yaml": fixtureFile(t, "airframe.yaml"),
		contractPath:          fixtureFile(t, "design-system/generated/json/tokens.json"),
	}
	for k, v := range over {
		if v == "" {
			delete(files, k)
			continue
		}
		files[k] = v
	}
	return files
}

const contractPath = "brand/design-system/generated/json/tokens.json"

// contractWith is a version 1 contract with one token, name, of type typ
// holding value (raw JSON).
func contractWith(name, typ, value string) string {
	return `{"version":1,"modes":{},"tokens":{"` + name + `":{"type":"` + typ + `","value":` + value + `}}}`
}

// runDesign runs rule id over a project of files and returns where each
// finding lands; the base project is not used, so only design findings show.
func runDesign(t *testing.T, id string, files map[string]string) []at {
	t.Helper()
	p := mkProject(t, with(files))
	ds := rule(t, id).Run(p, &Context{Limits: p.Config.Limits})
	diag.Sort(ds)
	var got []at
	for _, d := range ds {
		assert.Equal(t, id, d.Rule)
		assert.NotEmpty(t, d.Message)
		got = append(got, at{d.File, d.Line, d.Path})
	}
	return got
}

func TestRule_design_missing(t *testing.T) {
	const noJSON = "version: 1\ncontent: design-system\nplatforms:\n  web: {emit: css}\n"
	onDesign := []at{{cfgFile, designLine, "design"}}
	for name, tc := range map[string]struct {
		files map[string]string
		cfg   string
		want  []at
	}{
		"fixture is fine": {},
		"no design key":   {cfg: baseConfig},
		"airframe.yaml missing": {
			files: map[string]string{"brand/airframe.yaml": ""}, want: onDesign,
		},
		"no platform emits json": {
			files: map[string]string{"brand/airframe.yaml": noJSON}, want: onDesign,
		},
		"contract missing": {
			files: map[string]string{contractPath: ""}, want: onDesign,
		},
		"invalid JSON": {
			files: map[string]string{contractPath: "{not json"}, want: onDesign,
		},
		"version 2": {
			files: map[string]string{contractPath: `{"version":2,"tokens":{}}`}, want: onDesign,
		},
		"explicit contract missing": {
			cfg: designConfig("  contract: nope.json\n"), want: onDesign,
		},
		"explicit contract is used and airframe.yaml is not needed": {
			cfg:   designConfig("  contract: design-system/generated/json/tokens.json\n"),
			files: map[string]string{"brand/airframe.yaml": ""},
		},
		"path missing is file-missing's finding": {
			files: map[string]string{"brand/airframe.yaml": "", contractPath: ""},
			cfg:   baseConfig + "design:\n  path: nowhere\n",
		},
		"path escaping is path-invalid's finding": {
			cfg: baseConfig + "design:\n  path: ../x\n",
		},
		"absolute path is path-invalid's finding": {
			cfg: baseConfig + "design:\n  path: /abs\n",
		},
		"contract escaping is path-invalid's finding": {
			cfg: designConfig("  contract: ../outside.json\n"),
		},
	} {
		t.Run(name, func(t *testing.T) {
			cfg := tc.cfg
			if cfg == "" {
				cfg = designConfig("")
			}
			assert.Equal(t, tc.want, runDesign(t, "design-missing", designFiles(t, cfg, tc.files)))
		})
	}
}

func TestRule_design_token_missing(t *testing.T) {
	const tokensLine = "  tokens:\n"
	for name, tc := range map[string]struct {
		cfg  string
		want []at
	}{
		"nothing mapped":       {cfg: designConfig("")},
		"mapped token present": {cfg: designConfig(tokensLine + "    text: ink\n")},
		"mapped token absent": {
			cfg:  designConfig(tokensLine + "    text: brand-ink\n"),
			want: []at{{cfgFile, designLine + 3, "design.tokens.text"}},
		},
		"two absent are two findings": {
			cfg: designConfig(tokensLine + "    text: brand-ink\n    surface: paper\n"),
			want: []at{
				{cfgFile, designLine + 3, "design.tokens.text"},
				{cfgFile, designLine + 4, "design.tokens.surface"},
			},
		},
	} {
		t.Run(name, func(t *testing.T) {
			assert.Equal(t, tc.want, runDesign(t, "design-token-missing", designFiles(t, tc.cfg, nil)))
		})
	}

	t.Run("a default-named token that is absent reports nothing", func(t *testing.T) {
		files := designFiles(t, designConfig(""), map[string]string{contractPath: contractWith("unrelated", "color",
			`{"colorSpace":"srgb","components":[1,0,0]}`)})
		assert.Empty(t, runDesign(t, "design-token-missing", files))
	})
	t.Run("an unusable contract is design-missing's finding", func(t *testing.T) {
		files := designFiles(t, designConfig(tokensLine+"    text: brand-ink\n"), map[string]string{contractPath: ""})
		assert.Empty(t, runDesign(t, "design-token-missing", files))
	})
}

func TestRule_design_token_invalid(t *testing.T) {
	const srgb = `{"colorSpace":"srgb","components":[1,0,0]}`
	for name, tc := range map[string]struct {
		cfg      string
		contract string
		want     []at
	}{
		"fixture is fine": {cfg: designConfig("")},
		"a colour for spacing": {
			cfg:  designConfig("  tokens:\n    spacing: accent\n"),
			want: []at{{cfgFile, designLine + 3, "design.tokens.spacing"}},
		},
		"vh spacing": {
			cfg:      designConfig("  tokens:\n    spacing: gap\n"),
			contract: contractWith("gap", "dimension", `{"value":5,"unit":"vh"}`),
			want:     []at{{cfgFile, designLine + 3, "design.tokens.spacing"}},
		},
		"display-p3 accent": {
			cfg:      designConfig("  tokens:\n    accent: glow\n"),
			contract: contractWith("glow", "color", `{"colorSpace":"display-p3","components":[1,0,0]}`),
			want:     []at{{cfgFile, designLine + 3, "design.tokens.accent"}},
		},
		"an unmapped default token that is unusable is still reported at design": {
			cfg:      designConfig(""),
			contract: contractWith("gap-sm", "dimension", `{"value":5,"unit":"vh"}`),
			want:     []at{{cfgFile, designLine, "design"}},
		},
		"a bad value only a combined mode key sets is found": {
			cfg: designConfig("  tokens:\n    accent: glow\n"),
			contract: `{"version":1,"modes":{"appearance":{"values":["light","dark"],"base":"light"},"density":{"values":["compact","standard"],"base":"standard"}},"tokens":{"glow":{"type":"color","value":` +
				srgb + `,"modes":{"appearance:dark+density:compact":{"colorSpace":"display-p3","components":[1,0,0]}}}}}`,
			want: []at{{cfgFile, designLine + 3, "design.tokens.accent"}},
		},
		"a bad value in another mode is found": {
			cfg: designConfig("  tokens:\n    accent: glow\n"),
			contract: `{"version":1,"modes":{"appearance":{"values":["light","dark"],"base":"light"}},"tokens":{"glow":{"type":"color","value":` +
				srgb + `,"modes":{"appearance:dark":{"colorSpace":"display-p3","components":[1,0,0]}}}}}`,
			want: []at{{cfgFile, designLine + 3, "design.tokens.accent"}},
		},
	} {
		t.Run(name, func(t *testing.T) {
			over := map[string]string{}
			if tc.contract != "" {
				over[contractPath] = tc.contract
			}
			assert.Equal(t, tc.want, runDesign(t, "design-token-invalid", designFiles(t, tc.cfg, over)))
		})
	}
}

func TestRule_design_path(t *testing.T) {
	for name, cfg := range map[string]string{
		"..":                    baseConfig + "design:\n  path: ../x\n",
		"absolute":              baseConfig + "design:\n  path: /abs\n",
		"dot dot in the middle": baseConfig + "design:\n  path: a/../b\n",
	} {
		t.Run("path-invalid "+name, func(t *testing.T) {
			got := runDesign(t, "path-invalid", designFiles(t, cfg, nil))
			assert.Equal(t, []at{{cfgFile, designLine + 1, "design.path"}}, got)
		})
	}
	t.Run("path-invalid contract", func(t *testing.T) {
		got := runDesign(t, "path-invalid", designFiles(t, designConfig("  contract: ../outside.json\n"), nil))
		assert.Equal(t, []at{{cfgFile, designLine + 2, "design.contract"}}, got)
	})
	t.Run("a ./ contract is fine, as core takes it", func(t *testing.T) {
		files := designFiles(t, designConfig("  contract: ./design-system/generated/json/tokens.json\n"), nil)
		assert.Empty(t, runDesign(t, "path-invalid", files))
		assert.Empty(t, runDesign(t, "design-missing", files), "core finds the contract too")
		assert.Empty(t, runDesign(t, "file-missing", files))
	})
	t.Run("a ./ contract that is missing is one design-missing finding", func(t *testing.T) {
		files := designFiles(t, designConfig("  contract: ./design-system/generated/json/tokens.json\n"), map[string]string{contractPath: ""})
		assert.Empty(t, runDesign(t, "path-invalid", files))
		assert.Equal(t, []at{{cfgFile, designLine, "design"}}, runDesign(t, "design-missing", files))
	})
	t.Run("a backslash contract is path-invalid", func(t *testing.T) {
		got := runDesign(t, "path-invalid", designFiles(t, designConfig("  contract: 'a\\b.json'\n"), nil))
		assert.Equal(t, []at{{cfgFile, designLine + 2, "design.contract"}}, got)
	})
	t.Run("a valid path and contract are fine", func(t *testing.T) {
		got := runDesign(t, "path-invalid", designFiles(t, designConfig("  contract: design-system/generated/json/tokens.json\n"), nil))
		assert.Empty(t, got)
	})
	t.Run("file-missing: path does not exist", func(t *testing.T) {
		cfg := baseConfig + "design:\n  path: nowhere\n"
		got := runDesign(t, "file-missing", designFiles(t, cfg, nil))
		assert.Equal(t, []at{{cfgFile, designLine + 1, "design.path"}}, got)
	})
	t.Run("file-missing: path is a file", func(t *testing.T) {
		cfg := baseConfig + "design:\n  path: caps.json\n"
		got := runDesign(t, "file-missing", designFiles(t, cfg, map[string]string{"caps.json": "{}"}))
		assert.Equal(t, []at{{cfgFile, designLine + 1, "design.path"}}, got)
	})
	t.Run("file-missing: an existing path is fine", func(t *testing.T) {
		assert.Empty(t, runDesign(t, "file-missing", designFiles(t, designConfig(""), nil)))
	})
}
