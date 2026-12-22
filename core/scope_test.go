// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package core

import (
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// folder is a project folder as a host lists it: starboard.yaml and the
// registry read, every other file listed with no contents.
func folder(config, registry string, listed ...string) Files {
	f := Files{"starboard.yaml": config}
	if registry != "" {
		f["design/screens.yaml"] = registry
	}
	for _, name := range listed {
		f[name] = ""
	}
	return f
}

const scopeConfig = `version: 1
content: design
platforms:
  ios:
    formFactors: [phone]
    roots: [ios]
    screenFiles: ['**/*View.swift']
  web:
    formFactors: [web-wide]
    roots: [web/src]
    screenFiles: ['**/*.tsx']
vocabularies:
  requires:
    file: caps.json
    select: .capabilities[].name
areas: [home]
`

const scopeRegistry = `screens:
  home.main:
    title: Home
    area: home
    purpose: Start here.
    files:
      ios: [ios/HomeView.swift]
    screenshots:
      web: shots/home.png
    layout:
      - {region: title, kind: text, label: Home}
`

func TestScopeSaysWhatToReadAndWhatOnlyExists(t *testing.T) {
	f := folder(scopeConfig, scopeRegistry,
		"caps.json", "design/flows/a.md", "ios/HomeView.swift", "ios/Package.swift",
		"web/src/App.tsx", "web/README.md", "shots/home.png", "other/notes.txt")
	got, err := Scope(f)
	require.NoError(t, err)
	assert.Equal(t, "design", got.Content)
	assert.Equal(t, []string{"caps.json"}, got.Read)
	// Everything under a root (so a root with no matches still exists) and
	// every screenshot; nothing under the content root, nothing else.
	assert.Equal(t, []string{"ios/HomeView.swift", "ios/Package.swift", "shots/home.png", "web/src/App.tsx"}, got.Present)
}

func TestScopeOfAFirstPassWithoutTheRegistry(t *testing.T) {
	got, err := Scope(folder(scopeConfig, "", "ios/HomeView.swift", "shots/home.png"))
	require.NoError(t, err)
	assert.Equal(t, "design", got.Content)
	assert.Empty(t, got.Read, "caps.json is not in the folder")
	assert.Equal(t, []string{"ios/HomeView.swift"}, got.Present, "the screenshot is known only once the registry is read")
}

func TestScopeWithRootDotIsTheWholeFolder(t *testing.T) {
	cfg := "version: 1\nplatforms:\n  web:\n    roots: ['.']\n    screenFiles: ['**/*.tsx']\n"
	got, err := Scope(folder(cfg, "", "a.tsx", "docs/flows/screens.yaml", "b/c.txt"))
	require.NoError(t, err)
	assert.Equal(t, "docs/flows", got.Content)
	assert.Equal(t, []string{"a.tsx", "b/c.txt"}, got.Present)
	assert.NotNil(t, got.Read)
}

func TestScopeOfAnUnreadableConfigIsTheDefaultContentRoot(t *testing.T) {
	got, err := Scope(Files{"starboard.yaml": "version: [1\n", "x.txt": ""})
	require.NoError(t, err)
	// The CLI reads nothing but starboard.yaml then, so neither does a host.
	assert.Equal(t, ScopeResult{Content: "docs/flows", Read: []string{}, Present: []string{}, Walk: []string{}, Named: []string{}}, got)
}

func TestScopeIgnoresInvalidRootsAndVocabularies(t *testing.T) {
	cfg := "version: 1\ncontent: ../out\nplatforms:\n  web:\n    roots: ['../up']\nvocabularies:\n  requires:\n    file: ../caps.json\n    select: .x[]\n"
	got, err := Scope(folder(cfg, "", "docs/flows/x.md"))
	require.NoError(t, err)
	// An invalid content root is not walked, nor is anything else here.
	assert.Equal(t, ScopeResult{Content: "docs/flows", Read: []string{}, Present: []string{}, Walk: []string{}, Named: []string{"gantry.yaml"}}, got)

	cfg = "version: 1\nplatforms:\n  web:\n    roots: ['../up', 'a/', 'b\\\\c']\n    screenFiles: ['**/*.tsx']\nvocabularies:\n  requires:\n    file: ../caps.json\n    select: .x[]\n"
	got, err = Scope(folder(cfg, ""))
	require.NoError(t, err)
	assert.Equal(t, []string{"docs/flows"}, got.Walk, "the CLI globs no invalid root")
	assert.Equal(t, []string{"gantry.yaml"}, got.Named, "nor reads an invalid vocabulary file")
}

func TestScopeErrors(t *testing.T) {
	_, err := Scope(Files{"x.txt": ""})
	require.ErrorIs(t, err, ErrNoProject)
	_, err = Scope(Files{"starboard.yaml": "version: 1\n", "../x": ""})
	require.ErrorIs(t, err, ErrInvalidPath)
}

func TestScopeWithContentDotIsTheProjectRoot(t *testing.T) {
	cfg := "version: 1\ncontent: .\nplatforms:\n  web:\n    roots: ['.']\n    screenFiles: ['**/*.tsx']\nvocabularies:\n  requires:\n    file: caps.json\n    select: .x[]\n"
	f := Files{"starboard.yaml": cfg, "screens.yaml": scopeRegistry}
	for _, name := range []string{"caps.json", "flows/a.md", "generated/screens.md", "ios/HomeView.swift", "shots/home.png", "src/App.tsx"} {
		f[name] = ""
	}
	got, err := Scope(f)
	require.NoError(t, err)
	assert.Equal(t, ".", got.Content)
	assert.Equal(t, []string{"caps.json"}, got.Read)
	// The content root's own files (screens.yaml, flows/, generated/) are
	// not listed: a host reads them as the content root.
	assert.Equal(t, []string{"ios/HomeView.swift", "shots/home.png", "src/App.tsx"}, got.Present)
}

func TestScopeWithAnInvalidContentRootStillWalksTheRootsAndReadsTheVocabularies(t *testing.T) {
	// lint still globs the roots and reads the vocabularies (Load stops only
	// before the registry), so a host lists those and nothing more.
	cfg := "version: 1\ncontent: ../out\nplatforms:\n  web:\n    roots: [web]\n    screenFiles: ['**/*.tsx']\nvocabularies:\n  requires:\n    file: caps.json\n    select: .x[]\n"
	got, err := Scope(folder(cfg, "", "caps.json", "web/App.tsx", "docs/flows/screens.yaml", "dist/x.tsx"))
	require.NoError(t, err)
	assert.Equal(t, ScopeResult{
		Content: "docs/flows",
		Read:    []string{"caps.json"},
		Present: []string{"web/App.tsx"},
		Walk:    []string{"web"},
		Named:   []string{"caps.json", "gantry.yaml"},
	}, got)
}

func TestScopeWithAnEscapingOrBackslashContentIsTheDefault(t *testing.T) {
	for _, content := range []string{"..", "a/../..", `a\b`} {
		got, err := Scope(Files{"starboard.yaml": "version: 1\ncontent: '" + content + "'\n"})
		require.NoError(t, err)
		assert.Equal(t, "docs/flows", got.Content, content)
	}
}

func TestScopeWalksTheContentRootAndEachRoot(t *testing.T) {
	// Only the configuration: the first call a host makes.
	got, err := Scope(Files{"starboard.yaml": scopeConfig})
	require.NoError(t, err)
	assert.Equal(t, []string{"design", "ios", "web/src"}, got.Walk)
	assert.Equal(t, []string{"caps.json", "gantry.yaml"}, got.Named, "named whether or not the folder holds it")
}

func TestScopeNamesEachScreensFilesAndScreenshotsOutsideTheWalk(t *testing.T) {
	reg := `screens:
  home.main:
    title: Home
    area: home
    purpose: Start here.
    files:
      ios: [ios/HomeView.swift, dist/Home.swift, ../out.swift]
      web: [web/src/App.tsx]
    screenshots:
      web: shots/home.png
      ios: ../shot.png
    layout:
      - {region: title, kind: text, label: Home}
`
	got, err := Scope(folder(scopeConfig, reg))
	require.NoError(t, err)
	assert.Equal(t, []string{"design", "ios", "web/src"}, got.Walk)
	// ios/ and web/src/ are walked anyway; invalid paths are never opened.
	assert.Equal(t, []string{"caps.json", "dist/Home.swift", "gantry.yaml", "shots/home.png"}, got.Named)
}

func TestScopeKnowsEachComp(t *testing.T) {
	reg := `screens:
  home.main:
    title: Home
    area: home
    purpose: Start here.
    comp: {phone: comps/home.png, web-wide: ../out.html}
  home.more:
    title: More
    area: home
    purpose: Start here.
    comp: comps/more.html
`
	got, err := Scope(folder(scopeConfig, reg, "comps/home.png", "comps/more.html", "comps/other.png"))
	require.NoError(t, err)
	assert.Equal(t, []string{"caps.json", "comps/home.png", "comps/more.html", "gantry.yaml"}, got.Named)
	assert.Equal(t, []string{"comps/home.png", "comps/more.html"}, got.Present)
}

func TestScopeWalksRootDotOnlyWhereItsPatternsCanReach(t *testing.T) {
	for _, tc := range []struct {
		name     string
		patterns string
		want     []string
	}{
		{"a literal directory prefix", `['src/**/*.tsx', 'lib/ui/*.vue']`, []string{"docs/flows", "lib/ui", "src"}},
		{"one literal file", `['app/Main.tsx']`, []string{"app", "docs/flows"}},
		{"a prefix under another", `['src/**/*.tsx', 'src/views/*.vue']`, []string{"docs/flows", "src"}},
		{"** from the root", `['src/*.tsx', '**/*.tsx']`, []string{"."}},
		{"a wildcard at the top", `['*.tsx']`, []string{"."}},
		{"a wildcard in the first directory", `['s*/x.tsx']`, []string{"."}},
		{"a brace group in the first directory", `['{src,lib}/x.tsx']`, []string{"."}},
		{"a character class in the first directory", `['[sl]rc/x.tsx']`, []string{"."}},
		{"an absolute glob", `['/src/**/*.tsx']`, []string{"."}},
		{"a pattern climbing out", `['../src/*.tsx']`, []string{"."}},
		{"a backslash", `['src\\x/*.tsx']`, []string{"."}},
		{"a dot element", `['./src/*.tsx']`, []string{"."}},
		{"no patterns", `[]`, []string{"docs/flows"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			cfg := "version: 1\nplatforms:\n  web:\n    roots: ['.']\n    screenFiles: " + tc.patterns + "\n"
			got, err := Scope(Files{"starboard.yaml": cfg})
			require.NoError(t, err)
			assert.Equal(t, tc.want, got.Walk)
		})
	}
}

func TestScopeWithAWholeWalkNamesNothing(t *testing.T) {
	cfg := "version: 1\nplatforms:\n  web:\n    roots: ['.']\n    screenFiles: ['**/*.tsx']\nvocabularies:\n  requires:\n    file: caps.json\n    select: .x[]\n"
	got, err := Scope(Files{"starboard.yaml": cfg})
	require.NoError(t, err)
	assert.Equal(t, []string{"."}, got.Walk)
	assert.Equal(t, []string{}, got.Named, "every file is listed already")
}

func TestScopeWalksARootHoldingTheContentRootOnce(t *testing.T) {
	cfg := "version: 1\ncontent: app/design\nplatforms:\n  web:\n    roots: [app, app/src]\n    screenFiles: ['**/*.tsx']\n"
	got, err := Scope(Files{"starboard.yaml": cfg})
	require.NoError(t, err)
	assert.Equal(t, []string{"app"}, got.Walk)
}

func TestScopeWithContentDotWalksFlowsAndGeneratedAndNamesTheRegistry(t *testing.T) {
	got, err := Scope(Files{"starboard.yaml": "version: 1\ncontent: .\n"})
	require.NoError(t, err)
	assert.Equal(t, []string{"flows", "generated"}, got.Walk)
	assert.Equal(t, []string{"gantry.yaml", "screens.yaml"}, got.Named)
}

// hostView is what a host lists of f by following Scope: starboard.yaml,
// every file under Walk and each file in Named, asked again once the
// content root is in, as its screens name more files.
func hostView(t *testing.T, f Files) Files {
	t.Helper()
	out := Files{"starboard.yaml": f["starboard.yaml"]}
	for range 2 {
		res, err := Scope(out)
		require.NoError(t, err)
		for name, data := range f {
			if slices.ContainsFunc(res.Walk, func(w string) bool { return w == "." || under(name, w) }) ||
				slices.Contains(res.Named, name) {
				out[name] = data
			}
		}
	}
	return out
}

// buildOutput is what a project folder holds besides the project: build
// output, a virtual environment, installed packages and version control.
var buildOutput = Files{
	"dist/bundle.tsx":               "x",
	"target/debug/MainView.swift":   "x",
	".venv/lib/site.py":             "x",
	"node_modules/pkg/Button.tsx":   "x",
	"app/node_modules/pkg/Card.tsx": "x",
	".git/HEAD":                     "ref: refs/heads/main\n",
}

const scopedConfig = `version: 1
platforms:
  web:
    formFactors: [web-wide]
    roots: ['.']
    screenFiles: ['src/**/*.tsx']
  kit:
    formFactors: [web-wide]
    roots: [app]
    screenFiles: ['**/*.tsx']
  ios:
    formFactors: [phone]
    roots: ['.']
    screenFiles: ['ios/**/*View.swift']
vocabularies:
  requires:
    file: caps.json
    select: .capabilities[].name
areas: [home]
`

const scopedRegistry = `screens:
  home.main:
    title: Home
    area: home
    purpose: Start here.
    files:
      web: [src/Home.tsx, dist/Home.tsx, dist/Gone.tsx]
      ios: [ios/HomeView.swift]
    screenshots:
      web: shots/home.png
      ios: shots/gone.png
    layout:
      - {region: title, kind: text, label: Home, requires: edit}
`

// TestScopedListingLintsAsTheWholeFolder pins lint parity: linting only
// what a host lists by Scope finds what linting the whole folder (as the
// CLI does) finds, on every test project with build output added and on
// a project whose roots and named files reach in and out of it.
func TestScopedListingLintsAsTheWholeFolder(t *testing.T) {
	all := projects(t)
	all["scoped"] = Files{
		"starboard.yaml":           scopedConfig,
		"docs/flows/screens.yaml":  scopedRegistry,
		"caps.json":                `{"capabilities": [{"name": "edit"}]}`,
		"src/Home.tsx":             "x",
		"src/Other.tsx":            "x",
		"app/Card.tsx":             "x",
		"ios/HomeView.swift":       "x",
		"dist/Home.tsx":            "x",
		"shots/home.png":           "x",
		"docs/flows/flows/home.md": "---\ntitle: Home\n---\n\n1. Open @home.main.\n",
	}
	// The fallback: a root of "." globbed with ** reaches build output too.
	all["whole"] = Files{
		"starboard.yaml":          strings.Replace(scopedConfig, "['src/**/*.tsx']", "['**/*.tsx']", 1),
		"docs/flows/screens.yaml": scopedRegistry,
		"src/Home.tsx":            "x",
	}
	// starboard.yaml that does not parse, and one naming an invalid content root.
	all["unparsable"] = Files{"starboard.yaml": "version: [1\n", "src/App.tsx": "x"}
	all["bad-content"] = Files{
		"starboard.yaml": strings.Replace(scopedConfig, "version: 1\n", "version: 1\ncontent: ../out\n", 1),
		"caps.json":      `{"capabilities": [{"name": "edit"}]}`,
		"src/Other.tsx":  "x",
		"app/Card.tsx":   "x",
	}
	pruned := 0
	for name, f := range all {
		t.Run(name, func(t *testing.T) {
			full := Files{}
			maps.Copy(full, f)
			maps.Copy(full, buildOutput)
			view := hostView(t, full)
			if _, ok := view["dist/bundle.tsx"]; !ok {
				pruned++
			}
			want, err := Lint(full, true)
			require.NoError(t, err)
			got, err := Lint(view, true)
			require.NoError(t, err)
			assert.Equal(t, want, got)
			if name == "scoped" {
				var found []string
				for _, d := range got.Diagnostics {
					found = append(found, d.Rule+" "+d.File+" "+d.Path)
				}
				// Not vacuous: the named files outside the walk count, and
				// so do installed packages under a root, as the CLI globs them.
				assert.Subset(t, found, []string{
					"file-missing docs/flows/screens.yaml screens.home.main.files.web[2]",
					"screenshot-missing docs/flows/screens.yaml screens.home.main.screenshots.ios",
					"unregistered-screen-file app/node_modules/pkg/Card.tsx ",
					"unregistered-screen-file src/Other.tsx ",
				})
			}
		})
	}
	assert.Equal(t, len(all)-1, pruned, "every project but the whole one prunes dist/")

	f := hostView(t, Files{"starboard.yaml": scopedConfig, "docs/flows/screens.yaml": scopedRegistry, "dist/Home.tsx": "x", "dist/bundle.tsx": "x"})
	assert.Contains(t, f, "dist/Home.tsx", "a screen's file outside the walk is listed by name")
	assert.NotContains(t, f, "dist/bundle.tsx")
}

// designFolder is a project folder as a host lists it with a design system
// under brand/: both of its files read.
func designFolder(t *testing.T, config string) Files {
	t.Helper()
	f := folder(config, "")
	f["brand/airframe.yaml"] = readFixture(t, "airframe.yaml")
	f["brand/design-system/generated/json/tokens.json"] = readFixture(t, "design-system/generated/json/tokens.json")
	return f
}

func readFixture(t *testing.T, name string) string {
	t.Helper()
	data, err := os.ReadFile(filepath.Join("..", "internal", "design", "testdata", name)) //nolint:gosec // G304: a fixture of the design package
	require.NoError(t, err)
	return string(data)
}

func TestScopeReadsALinkedDesignSystem(t *testing.T) {
	cfg := "version: 1\nplatforms:\n  ios:\n    roots: [ios]\n    screenFiles: ['**/*View.swift']\ndesign:\n  path: brand\n"
	got, err := Scope(designFolder(t, cfg))
	require.NoError(t, err)
	assert.Equal(t, []string{"brand/airframe.yaml", "brand/design-system/generated/json/tokens.json"}, got.Read)
	assert.Contains(t, got.Named, "brand/airframe.yaml")
	assert.Contains(t, got.Named, "brand/design-system/generated/json/tokens.json")
}

// TestScopeReachesTheContractOverSeveralPasses drives Scope as a host does:
// list what it names (empty), read what it says to read, ask again, until a
// pass names nothing new. The contract is read from an empty start.
func TestScopeReachesTheContractOverSeveralPasses(t *testing.T) {
	disk := designFolder(t, "version: 1\ndesign:\n  path: brand\n")
	f := Files{"starboard.yaml": disk["starboard.yaml"]}
	read := map[string]bool{}
	for pass := 0; pass < 4; pass++ {
		got, err := Scope(f)
		require.NoError(t, err)
		changed := false
		for _, name := range got.Named {
			if _, ok := disk[name]; ok {
				if _, listed := f[name]; !listed {
					f[name], changed = "", true
				}
			}
		}
		for _, name := range got.Read {
			if !read[name] {
				read[name], f[name], changed = true, disk[name], true
			}
		}
		if !changed {
			break
		}
	}
	assert.Equal(t, disk["brand/design-system/generated/json/tokens.json"], f["brand/design-system/generated/json/tokens.json"])
	assert.Equal(t, disk["brand/airframe.yaml"], f["brand/airframe.yaml"])
	m, err := Model(f)
	require.NoError(t, err)
	assert.True(t, m.Design.Ok)
}

func TestScopeWithAnExplicitContractNeedsNoAirframeYaml(t *testing.T) {
	cfg := "version: 1\ndesign:\n  path: brand\n  contract: out/tokens.json\n"
	f := Files{"starboard.yaml": cfg, "brand/out/tokens.json": ""}
	got, err := Scope(f)
	require.NoError(t, err)
	assert.Equal(t, []string{"brand/out/tokens.json"}, got.Read)
	assert.Equal(t, []string{"brand/out/tokens.json", "gantry.yaml"}, got.Named)
}

func TestScopeNamesNothingOutsideTheRootForADesign(t *testing.T) {
	for _, design := range []string{"  path: ../x\n", "  path: /abs\n", "  path: brand\n  contract: ../../etc/x.json\n"} {
		got, err := Scope(designFolder(t, "version: 1\ndesign:\n"+design))
		require.NoError(t, err, design)
		var names []string
		names = append(append(append(names, got.Read...), got.Named...), got.Present...)
		for _, name := range names {
			assert.NotContains(t, name, "..", design)
			assert.False(t, strings.HasPrefix(name, "/"), design)
			assert.NotContains(t, name, "etc/x.json", design)
		}
	}
}

func TestScopeReadsTheGantryRulingsBesideTheProject(t *testing.T) {
	f := folder("version: 1\n", "", "ledger/rulings/a.md", "ledger/rulings/notes.txt", "ledger/passes/001.md")
	got, err := Scope(f)
	require.NoError(t, err)
	assert.Equal(t, []string{"docs/flows"}, got.Walk)
	assert.Contains(t, got.Named, "gantry.yaml", "named whether or not the folder holds it")

	f["gantry.yaml"] = "content: ledger\n"
	got, err = Scope(f)
	require.NoError(t, err)
	assert.Equal(t, []string{"docs/flows", "ledger/rulings"}, got.Walk)
	assert.Equal(t, []string{"gantry.yaml", "ledger/rulings/a.md"}, got.Read)
	assert.Equal(t, []string{"gantry.yaml", "ledger/rulings", "ledger/rulings/a.md"}, got.Optional, "a host goes on without them")

	f["starboard.yaml"] = strings.Replace(scopeConfig, "content: design\n", "", 1)
	got, err = Scope(f)
	require.NoError(t, err)
	assert.Equal(t, []string{"docs/flows", "ios", "ledger/rulings", "web/src"}, got.Walk)
	assert.Contains(t, got.Optional, "ledger/rulings", "among a project's own folders too")
	f["starboard.yaml"] = "version: 1\n"

	f["gantry.yaml"] = "content: ../out\n"
	got, err = Scope(f)
	require.NoError(t, err)
	assert.Equal(t, []string{"docs/flows"}, got.Walk, "a folder outside the project is not walked")
}

func TestModelListsTheRulingsThatCiteAScreen(t *testing.T) {
	f := folder("version: 1\n", "")
	f["gantry.yaml"] = "version: 1\n"
	f["docs/design/rulings/pay.md"] = "---\nid: pay\nnoun: Pay button\nstatus: ruled\n---\nOn @screen:cart.main#pay and @screen:cart.review.\n"
	m, err := Model(f)
	require.NoError(t, err)
	assert.Equal(t, []Ruling{{ID: "pay", Noun: "Pay button", Status: "ruled", Cites: []RulingCitation{
		{Screen: "cart.main", Regions: []string{"pay"}}, {Screen: "cart.review", Regions: []string{}},
	}}}, m.Rulings)
}
