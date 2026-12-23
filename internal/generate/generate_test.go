// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package generate

import (
	"errors"
	"flag"
	"fmt"
	"io/fs"
	"maps"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/c65llc/starboard/internal/project"
	"github.com/c65llc/starboard/internal/render"
)

var update = flag.Bool("update", false, "rewrite testdata/golden from the valid fixture project")

const goldenDir = "testdata/golden"

// load loads files as a project and fails the test on load diagnostics.
func load(t *testing.T, fsys fs.FS) *project.Project {
	t.Helper()
	p, ds, err := project.Load(fsys)
	require.NoError(t, err)
	require.Empty(t, ds, "fixture should load cleanly")
	require.NotNil(t, p)
	return p
}

func memProject(t *testing.T, files map[string]string) (*project.Project, project.MemFS) {
	t.Helper()
	m := project.MemFS{}
	for k, v := range files {
		m[k] = []byte(v)
	}
	return load(t, m), m
}

// TestGenerateGolden pins every file All writes for the valid fixture
// project. Keys are project-relative; the golden tree holds them under
// testdata/golden at the same paths.
func TestGenerateGolden(t *testing.T) {
	p := load(t, os.DirFS("../testdata/projects/valid"))
	got := All(p)
	if *update {
		require.NoError(t, os.RemoveAll(goldenDir))
		for name, data := range got {
			file := filepath.Join(goldenDir, filepath.FromSlash(name))
			require.NoError(t, os.MkdirAll(filepath.Dir(file), 0o750))
			require.NoError(t, os.WriteFile(file, data, 0o600))
		}
	}
	want := map[string]string{}
	require.NoError(t, fs.WalkDir(os.DirFS(goldenDir), ".", func(name string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		data, err := fs.ReadFile(os.DirFS(goldenDir), name)
		want[name] = string(data)
		return err
	}))
	assert.Equal(t, []string{
		"docs/flows/generated/app-map.md",
		"docs/flows/generated/flows.md",
		"docs/flows/generated/flows/add-activity.svg",
		"docs/flows/generated/screens.md",
		"docs/flows/generated/wireframes/activity.editor.phone.svg",
		"docs/flows/generated/wireframes/trip.timeline.phone.svg",
	}, slices.Sorted(maps.Keys(got)))
	for name, data := range got {
		assert.Equal(t, want[name], string(data), name)
	}
	assert.Len(t, want, len(got))
}

func TestGenerateDeterministic(t *testing.T) {
	first, _ := memProject(t, rich())
	again, _ := memProject(t, rich())
	a, b := All(first), All(again)
	require.NotEmpty(t, a)
	assert.Equal(t, a, b)
	for range 5 {
		assert.Equal(t, a, All(first))
	}
	for name, data := range a {
		assert.True(t, strings.HasSuffix(string(data), "\n"), name)
		assert.NotContains(t, string(data), "\r", name)
	}
}

func TestMermaidIDs(t *testing.T) {
	for id, want := range map[string]string{
		"trip.timeline":         "trip_timeline",
		"trip.day-detail":       "trip_day__detail",
		"a-b.c-d.e":             "a__b_c__d_e",
		"settings.notification": "settings_notification",
		"a.b-c":                 "a_b__c",
		"a-b.c":                 "a__b_c",
		"a--b.c":                "a____b_c",
		"a-.b":                  "a___b",
	} {
		assert.Equal(t, want, MermaidID(id), id)
	}
	// The IDs a "."-and-"-" for "_" encoding would merge stay apart.
	seen := map[string]string{}
	for _, id := range []string{"a.b-c", "a-b.c", "a--b.c", "a-.b", "a.b--c", "a-b-c.d", "a.b.c-d", "a--.b"} {
		m := MermaidID(id)
		assert.NotContains(t, seen, m, "%s and %s collide", seen[m], id)
		seen[m] = id
	}
}

// screenIDPattern is the registry's screen ID form: segments of a letter
// then letters, digits and hyphens, joined by dots, at least two.
var screenIDPattern = regexp.MustCompile(`^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+$`)

// TestMermaidIDsInjective enumerates every valid screen ID up to six
// characters over a small alphabet and checks that no two share a
// Mermaid ID, and that every Mermaid ID is a plain identifier.
func TestMermaidIDsInjective(t *testing.T) {
	alphabet := []byte("ab1.-")
	seen := map[string]string{}
	var ids []string
	var gen func(prefix []byte)
	gen = func(prefix []byte) {
		if screenIDPattern.Match(prefix) {
			ids = append(ids, string(prefix))
		}
		if len(prefix) == 6 {
			return
		}
		for _, c := range alphabet {
			gen(append(slices.Clone(prefix), c))
		}
	}
	gen(nil)
	require.Greater(t, len(ids), 1000)
	ident := regexp.MustCompile(`^[a-z0-9_]+$`)
	for _, id := range ids {
		m := MermaidID(id)
		require.Regexp(t, ident, m, id)
		if other, ok := seen[m]; ok {
			t.Fatalf("%s and %s both map to %s", other, id, m)
		}
		seen[m] = id
	}
}

func FuzzMermaidIDInjective(f *testing.F) {
	f.Add("a.b-c", "a-b.c")
	f.Add("a--b.c", "a-.b")
	f.Fuzz(func(t *testing.T, x, y string) {
		if x == y || !screenIDPattern.MatchString(x) || !screenIDPattern.MatchString(y) {
			return
		}
		if MermaidID(x) == MermaidID(y) {
			t.Fatalf("%s and %s both map to %s", x, y, MermaidID(x))
		}
	})
}

// TestEscaping: titles, purposes, flow titles, file names and area names
// are escaped for Markdown, and area names for Mermaid.
func TestEscaping(t *testing.T) {
	p, _ := memProject(t, map[string]string{
		"starboard.yaml": "version: 1\nplatforms:\n  ios: {}\nareas: ['Trip \"plans\" [beta]']\n",
		"docs/flows/screens.yaml": "screens:\n  trip.main:\n    title: 'A [b] <c> `d` \\e'\n" +
			"    area: 'Trip \"plans\" [beta]'\n    purpose: 'Use <b>bold</b> [x](y)'\n    presentation: root\n" +
			"    files:\n      ios: ['App/[x] (y).swift']\n",
		"docs/flows/flows/f.md":          "---\nid: f\ntitle: 'F [one]'\nstatus: proposed\nactors: [a]\nentry: trip.main\n---\n\n# F\n",
		"docs/flows/flows/my (draft).md": "---\nid: my (draft)\ntitle: Draft\nstatus: proposed\nactors: [a]\nentry: trip.main\n---\n\n# D\n",
	})
	gen := All(p)
	m := string(gen["docs/flows/generated/app-map.md"])
	assert.Contains(t, m, "  subgraph area1[\"Trip #quot;plans#quot; [beta]\"]\n")
	sc := string(gen["docs/flows/generated/screens.md"])
	assert.Contains(t, sc, "\n## Trip \"plans\" \\[beta\\]\n")
	assert.Contains(t, sc, "\n### A \\[b\\] \\<c\\> \\`d\\` \\\\e (`trip.main`)\n")
	assert.Contains(t, sc, "- Purpose: Use \\<b\\>bold\\</b\\> \\[x\\](y)\n")
	assert.Contains(t, sc, "- ios: [App/\\[x\\] (y).swift](<../../../App/[x] (y).swift>)\n")
	assert.Contains(t, sc, "- [F \\[one\\]](../flows/f.md)\n")
	assert.Contains(t, sc, "- [Draft](<../flows/my (draft).md>)\n", "a flow link is escaped like any other")
}

func TestMermaidLabelOneLine(t *testing.T) {
	assert.Equal(t, "a b #quot;c#quot;", mermaidLabel("a\nb\r\n \"c\""))
}

// rich is a project with two platforms, per-platform status, files,
// screenshots, an area outside the config, a screen with no form factor,
// edges to an unknown screen and duplicate edges.
func rich() map[string]string {
	return map[string]string{
		"starboard.yaml": `version: 1
content: ref
platforms:
  ios:
    formFactors: [phone, tablet]
  web:
    formFactors: [web-wide, phone]
  cli: {}
areas: [trip, activity, empty]
`,
		"ref/screens.yaml": `screens:
  trip.timeline:
    title: Timeline
    area: trip
    purpose: |
      The trip's days
      in order.
    presentation: root
    status: {ios: shipped, web: proposed}
    platforms: [web, ios]
    platformNote: not on the command line
    files:
      ios: [App/Timeline View.swift, App/TimelineModel.swift]
      web: [web/src/timeline.tsx]
    screenshots:
      ios: shots/timeline.png
    layout:
      - {region: add, kind: primary-action, label: Add, to: activity.editor}
      - {region: again, kind: action, label: Again, to: activity.editor}
      - {region: lost, kind: action, label: Lost, to: nowhere.at-all}
  activity.editor:
    title: Activity editor
    area: activity
    presentation: sheet
    status: proposed
    layout:
      - {region: save, kind: primary-action, label: Save, to: trip.timeline}
  odd.one:
    title: Odd
    area: zzz
    presentation: push
    platforms: [cli]
    platformNote: terminal only
    layout:
      - {region: x, kind: text, label: X}
`,
		"ref/flows/plan.md": `---
id: plan
title: Plan a day
status: proposed
actors: [traveler]
entry: trip.timeline
platforms: [ios]
---

# Plan a day

## Steps

1. Open @trip.timeline.
2. Tap @activity.editor#save.
`,
		"ref/flows/browse.md": `---
id: browse
title: Browse
status: proposed
actors: [traveler]
entry: trip.timeline
platforms: [ios]
---

# Browse

## Steps

1. Open @trip.timeline.
`,
		"ref/generated/app-map.md": "stale\n",
		"ref/other.md":             "not generated\n",
	}
}

func TestAll_richPaths(t *testing.T) {
	p, _ := memProject(t, rich())
	got := All(p)
	assert.Equal(t, []string{
		"ref/generated/app-map.md",
		"ref/generated/screens.md",
		"ref/generated/wireframes/activity.editor.phone.svg",
		"ref/generated/wireframes/activity.editor.tablet.svg",
		"ref/generated/wireframes/activity.editor.web-wide.svg",
		"ref/generated/wireframes/trip.timeline.phone.svg",
		"ref/generated/wireframes/trip.timeline.tablet.svg",
		"ref/generated/wireframes/trip.timeline.web-wide.svg",
	}, slices.Sorted(maps.Keys(got)))
	s := p.Registry.Screens["trip.timeline"]
	assert.Equal(t, string(render.Wireframe(s, "tablet", p.Config.FormFactors["tablet"], render.NeutralStyle())),
		string(got["ref/generated/wireframes/trip.timeline.tablet.svg"]))
}

func TestFormFactors(t *testing.T) {
	p, _ := memProject(t, rich())
	assert.Equal(t, []string{"phone", "tablet", "web-wide"}, FormFactors(p, p.Registry.Screens["trip.timeline"]))
	assert.Equal(t, []string{"phone", "tablet", "web-wide"}, FormFactors(p, p.Registry.Screens["activity.editor"]))
	assert.Empty(t, FormFactors(p, p.Registry.Screens["odd.one"]))

	// A screen's own formFactors narrows them, in platform order.
	s := p.Registry.Screens["trip.timeline"]
	s.FormFactors = []string{"web-wide", "phone"}
	assert.Equal(t, []string{"phone", "web-wide"}, FormFactors(p, s))
}

func TestAppMap(t *testing.T) {
	p, _ := memProject(t, rich())
	assert.Equal(t, `<!-- Generated by starboard. Do not edit. -->

# App map

`+"```mermaid"+`
flowchart LR
  subgraph area1["trip"]
    trip_timeline["trip.timeline"]
  end
  subgraph area2["activity"]
    activity_editor["activity.editor"]
  end
  subgraph area3["zzz"]
    odd_one["odd.one"]
  end
  activity_editor --> trip_timeline
  trip_timeline --> activity_editor
`+"```"+`
`, string(All(p)["ref/generated/app-map.md"]))
}

func TestScreens(t *testing.T) {
	p, _ := memProject(t, rich())
	assert.Equal(t, `<!-- Generated by starboard. Do not edit. -->

# Screens

## trip

### Timeline (`+"`trip.timeline`"+`)

- Purpose: The trip's days in order.
- Presentation: root
- Status: ios: shipped, web: proposed
- Platforms: ios, web

![trip.timeline on phone](wireframes/trip.timeline.phone.svg)
![trip.timeline on tablet](wireframes/trip.timeline.tablet.svg)
![trip.timeline on web-wide](wireframes/trip.timeline.web-wide.svg)

Files:

- ios: [App/Timeline View.swift](<../../App/Timeline View.swift>)
- ios: [App/TimelineModel.swift](../../App/TimelineModel.swift)
- web: [web/src/timeline.tsx](../../web/src/timeline.tsx)

Screenshots:

- ios: ![trip.timeline on ios](../../shots/timeline.png)

Navigates to:

- `+"`activity.editor`"+`
- `+"`nowhere.at-all`"+`

Reached from:

- `+"`activity.editor`"+`

Used in flows:

- [Browse](../flows/browse.md)
- [Plan a day](../flows/plan.md)

## activity

### Activity editor (`+"`activity.editor`"+`)

- Purpose: none
- Presentation: sheet
- Status: proposed
- Platforms: ios, web, cli

![activity.editor on phone](wireframes/activity.editor.phone.svg)
![activity.editor on tablet](wireframes/activity.editor.tablet.svg)
![activity.editor on web-wide](wireframes/activity.editor.web-wide.svg)

Files: none.

Screenshots: none.

Navigates to:

- `+"`trip.timeline`"+`

Reached from:

- `+"`trip.timeline`"+`

Used in flows:

- [Plan a day](../flows/plan.md)

## zzz

### Odd (`+"`odd.one`"+`)

- Purpose: none
- Presentation: push
- Status: shipped
- Platforms: cli

No form factor configured.

Files: none.

Screenshots: none.

Navigates to: none.

Reached from: none.

Used in flows: none.
`, string(All(p)["ref/generated/screens.md"]))
}

// TestAppMapLarge: past 60 screens, a per-area section follows the full
// map, each holding that area's screens and their direct targets.
func TestAppMapLarge(t *testing.T) {
	for _, n := range []int{60, 61} {
		var b strings.Builder
		b.WriteString("screens:\n")
		for i := range n {
			area := "a"
			if i%2 == 1 {
				area = "b"
			}
			fmt.Fprintf(&b, "  %s.s%02d:\n    title: S%d\n    area: %s\n    presentation: push\n", area, i, i, area)
			if i == 0 {
				b.WriteString("    layout:\n      - {region: go, kind: action, label: Go, to: b.s01}\n")
			}
		}
		p, _ := memProject(t, map[string]string{
			"starboard.yaml":          "version: 1\nareas: [a, b]\n",
			"docs/flows/screens.yaml": b.String(),
		})
		got := string(All(p)["docs/flows/generated/app-map.md"])
		if n == 60 {
			assert.NotContains(t, got, "## ")
			continue
		}
		head, rest, ok := strings.Cut(got, "\n## a\n")
		require.True(t, ok, got)
		assert.Contains(t, head, "  a_s00 --> b_s01\n")
		a, bSection, ok := strings.Cut(rest, "\n## b\n")
		require.True(t, ok)
		assert.Equal(t, "\n```mermaid\nflowchart LR\n", a[:len("\n```mermaid\nflowchart LR\n")])
		assert.Contains(t, a, "  subgraph area1[\"a\"]\n    a_s00[\"a.s00\"]\n")
		assert.Contains(t, a, "  b_s01[\"b.s01\"]\n", "a direct target outside the area")
		assert.Contains(t, a, "  a_s00 --> b_s01\n")
		assert.NotContains(t, a, "b_s03")
		assert.Contains(t, bSection, "  subgraph area2[\"b\"]\n    b_s01[\"b.s01\"]\n")
		assert.NotContains(t, bSection, "a_s00")
		assert.NotContains(t, bSection, "-->")
		assert.True(t, strings.HasSuffix(got, "```\n"))
	}
}

func TestAll_emptyAndInvalid(t *testing.T) {
	p, _ := memProject(t, map[string]string{"starboard.yaml": "version: 1\n"})
	got := All(p)
	assert.NotNil(t, got, "a valid content root gives a non-nil map")
	assert.Empty(t, got, "no screens, nothing to generate")

	m := project.MemFS{"starboard.yaml": []byte("version: 1\ncontent: ../out\n")}
	bad, _, err := project.Load(m)
	require.NoError(t, err)
	require.NotNil(t, bad)
	assert.Nil(t, All(bad))
	_, ok := Dir(bad)
	assert.False(t, ok)
	changes, err := Diff(bad, nil)
	assert.NoError(t, err)
	assert.Empty(t, changes)
}

func TestDir(t *testing.T) {
	p, _ := memProject(t, map[string]string{"starboard.yaml": "version: 1\ncontent: ./a/b/\n"})
	d, ok := Dir(p)
	assert.True(t, ok)
	assert.Equal(t, "a/b/generated", d)
	p, _ = memProject(t, map[string]string{"starboard.yaml": "version: 1\ncontent: .\n"})
	d, _ = Dir(p)
	assert.Equal(t, "generated", d)
}

func TestDiff(t *testing.T) {
	files := rich()
	files["ref/generated/extra.md"] = "x\n"
	files["ref/generated/api/types.pb.go"] = "package api\n"
	files["ref/generated/wireframes/notes.txt"] = "mine\n"
	files["ref/generated/wireframes/deep/x.svg"] = "<svg/>\n"
	files["ref/generated/wireframes/gone.phone.svg"] = "<svg/>\n"
	p, m := memProject(t, files)
	want := All(p)
	m["ref/generated/screens.md"] = want["ref/generated/screens.md"] // already fresh
	got, err := Diff(p, want)
	require.NoError(t, err)
	assert.Equal(t, []Change{
		{Path: "ref/generated/app-map.md", Kind: Changed},
		{Path: "ref/generated/wireframes/activity.editor.phone.svg", Kind: Missing},
		{Path: "ref/generated/wireframes/activity.editor.tablet.svg", Kind: Missing},
		{Path: "ref/generated/wireframes/activity.editor.web-wide.svg", Kind: Missing},
		{Path: "ref/generated/wireframes/gone.phone.svg", Kind: Extra},
		{Path: "ref/generated/wireframes/trip.timeline.phone.svg", Kind: Missing},
		{Path: "ref/generated/wireframes/trip.timeline.tablet.svg", Kind: Missing},
		{Path: "ref/generated/wireframes/trip.timeline.web-wide.svg", Kind: Missing},
	}, got)

	for name, data := range want {
		m[name] = data
	}
	delete(m, "ref/generated/wireframes/gone.phone.svg")
	got, err = Diff(p, want)
	require.NoError(t, err)
	assert.Empty(t, got, "fresh; files generate never writes are not starboard's, inside generated/ or out")
}

// TestDiffOwnsOnlyItsOutputs: with content ".", generated/ is a common
// directory name, so only the files generate can write are ever compared:
// app-map.md, screens.md and wireframes/*.svg.
func TestDiffOwnsOnlyItsOutputs(t *testing.T) {
	p, m := memProject(t, map[string]string{"starboard.yaml": "version: 1\ncontent: .\n"})
	m["generated/api/types.pb.go"] = []byte("package api\n")
	m["generated/README.md"] = []byte("mine\n")
	m["generated/wireframes/old.phone.svg"] = []byte("<svg/>\n")
	m["generated/app-map.md"] = []byte("old\n")
	got, err := Diff(p, All(p))
	require.NoError(t, err)
	assert.Equal(t, []Change{
		{Path: "generated/app-map.md", Kind: Extra},
		{Path: "generated/wireframes/old.phone.svg", Kind: Extra},
	}, got)
	assert.True(t, Owned(p, "generated/screens.md"))
	assert.True(t, Owned(p, "generated/wireframes/a.b.phone.svg"))
	assert.False(t, Owned(p, "generated/wireframes/a/b.svg"))
	assert.False(t, Owned(p, "generated/wireframes/a.png"))
	assert.False(t, Owned(p, "generated/api/types.pb.go"))
	assert.False(t, Owned(p, "generated/wireframes"))
	assert.False(t, Owned(p, "screens.md"))
}

// failFS fails reads of one name.
type failFS struct {
	project.MemFS
	fail string
}

var errBoom = errors.New("boom")

func (f failFS) Open(name string) (fs.File, error) {
	if name == f.fail {
		return nil, errBoom
	}
	return f.MemFS.Open(name)
}

func TestDiffErrors(t *testing.T) {
	p, m := memProject(t, rich())
	want := All(p)
	p.FS = failFS{MemFS: m, fail: "ref/generated/wireframes"}
	_, err := Diff(p, want)
	assert.ErrorIs(t, err, errBoom)

	p.FS = failFS{MemFS: m, fail: "ref/generated"}
	_, err = Diff(p, want)
	assert.ErrorIs(t, err, errBoom)

	p.FS = failFS{MemFS: m, fail: "ref/generated/app-map.md"}
	_, err = Diff(p, want)
	assert.ErrorIs(t, err, errBoom)

	p.FS = failFS{MemFS: m, fail: "ref/generated/screens.md"} // missing, then read when wanted
	_, err = Diff(p, want)
	assert.ErrorIs(t, err, errBoom)
}

func TestRel(t *testing.T) {
	for _, tc := range []struct{ from, to, want string }{
		{"docs/flows/generated", "App/A.swift", "../../../App/A.swift"},
		{"docs/flows/generated", "docs/flows/x.png", "../x.png"},
		{"generated", "a.png", "../a.png"},
		{"a/generated", "a/generated/b.svg", "b.svg"},
		{"a/generated", "./a/../b/c.png", "../../b/c.png"},
	} {
		assert.Equal(t, tc.want, rel(tc.from, tc.to), "%s -> %s", tc.from, tc.to)
	}
	assert.Equal(t, "x", path.Clean("x"))
}

func TestScreensShowComps(t *testing.T) {
	files := rich()
	reg := files["ref/screens.yaml"]
	reg = strings.Replace(reg, "    layout:\n      - {region: add,",
		"    comp: {web-wide: comps/timeline.html, phone: comps/timeline.png}\n    fidelity: drifted\n    layout:\n      - {region: add,", 1)
	reg = strings.Replace(reg, "    status: proposed\n",
		"    status: proposed\n    comp: comps/editor.png\n    fidelity: waived\n    fidelityNote: Uses live data.\n", 1)
	files["ref/screens.yaml"] = reg
	p, _ := memProject(t, files)
	sc := string(All(p)["ref/generated/screens.md"])
	assert.Contains(t, sc, `
Comp:

- phone: ![trip.timeline comp on phone](../../comps/timeline.png)
- web-wide: [trip.timeline comp on web-wide](../../comps/timeline.html)

Fidelity: drifted
`)
	assert.Contains(t, sc, `
Comp:

- every form factor: ![activity.editor comp](../../comps/editor.png)

Fidelity: waived: Uses live data.
`)
	assert.Equal(t, 2, strings.Count(sc, "\nComp:"), "odd.one has no comp, so no Comp section")
}

func TestScreensShowAPendingComp(t *testing.T) {
	files := rich()
	files["ref/screens.yaml"] = strings.Replace(files["ref/screens.yaml"], "    status: proposed\n", "    status: proposed\n    comp: pending\n", 1)
	p, _ := memProject(t, files)
	sc := string(All(p)["ref/generated/screens.md"])
	assert.Contains(t, sc, "\nComp: pending.\n")
	assert.NotContains(t, sc, "Fidelity:", "nothing to judge yet")
}

func TestScreensCompNotJudged(t *testing.T) {
	files := rich()
	files["ref/screens.yaml"] = strings.Replace(files["ref/screens.yaml"], "    status: proposed\n", "    status: proposed\n    comp: comps/editor.png\n", 1)
	p, _ := memProject(t, files)
	assert.Contains(t, string(All(p)["ref/generated/screens.md"]), "\nFidelity: not judged\n")
}

// A link that only a form factor's layout override has is still a link of
// the screen: the app map draws it and the catalog lists both ends.
func TestOverrideOnlyLinksAreEdges(t *testing.T) {
	p, _ := memProject(t, map[string]string{
		"starboard.yaml": `version: 1
content: ref
platforms:
  ios:
    formFactors: [iphone]
  android:
    formFactors: [android-phone]
formFactors:
  iphone: {width: 393, height: 852}
  android-phone: {width: 412, height: 915}
areas: [auth]
`,
		"ref/screens.yaml": `screens:
  auth.password:
    title: Password
    area: auth
    presentation: push
    layout:
      - {region: form, kind: form, label: Email and password}
    layouts:
      iphone:
        - {region: form, kind: form, label: Email and password}
        - {region: forgot, kind: action, label: Forgot, to: auth.reset}
      android-phone:
        - {region: form, kind: form, label: Email and password}
        - {region: forgot, kind: action, label: Send a reset email}
  auth.reset:
    title: Reset
    area: auth
    presentation: sheet
    platforms: [ios]
    platformNote: Android resets inline
    layout:
      - {region: email, kind: form, label: Email}
`,
	})
	got := All(p)
	assert.Contains(t, string(got["ref/generated/app-map.md"]), "auth_password --> auth_reset")
	screens := string(got["ref/generated/screens.md"])
	assert.Contains(t, screens, "Navigates to:\n\n- `auth.reset`")
	assert.Contains(t, screens, "Reached from:\n\n- `auth.password`")
}

func TestAllDrawsEveryState(t *testing.T) {
	files := rich()
	files["ref/screens.yaml"] = strings.Replace(files["ref/screens.yaml"], `    presentation: sheet
    status: proposed
    layout:
      - {region: save, kind: primary-action, label: Save, to: trip.timeline}`, `    presentation: sheet
    status: proposed
    states: [blank, saving, failed]
    layout:
      - {region: save, kind: primary-action, label: Save, to: trip.timeline, in: [blank, failed]}
      - {region: spinner, kind: text, label: Saving, in: [saving]}`, 1)
	// A screen whose states change nothing keeps one wireframe per form factor.
	files["ref/screens.yaml"] = strings.Replace(files["ref/screens.yaml"], "    presentation: root\n", "    presentation: root\n    states: [loaded, empty]\n", 1)
	p, _ := memProject(t, files)
	got := All(p)
	var editor []string
	for name := range got {
		if strings.Contains(name, "activity.editor") {
			editor = append(editor, path.Base(name))
		}
	}
	slices.Sort(editor)
	assert.Equal(t, []string{
		"activity.editor.phone.svg", "activity.editor.tablet.svg", "activity.editor.web-wide.svg",
		"activity.editor~failed.phone.svg", "activity.editor~failed.tablet.svg", "activity.editor~failed.web-wide.svg",
		"activity.editor~saving.phone.svg", "activity.editor~saving.tablet.svg", "activity.editor~saving.web-wide.svg",
	}, editor)
	assert.NotContains(t, got, "ref/generated/wireframes/trip.timeline~empty.phone.svg")

	s := p.Registry.Screens["activity.editor"]
	saving := string(got["ref/generated/wireframes/activity.editor~saving.phone.svg"])
	assert.Equal(t, string(render.WireframeIn(s, "saving", "phone", p.Config.FormFactors["phone"], "", 0, render.NeutralStyle())), saving)
	assert.Contains(t, saving, "<title>Activity editor (saving) — phone</title>")
	assert.Contains(t, string(got["ref/generated/wireframes/activity.editor.phone.svg"]), "<title>Activity editor (blank) — phone</title>")
	assert.True(t, Owned(p, "ref/generated/wireframes/activity.editor~saving.phone.svg"))

	sc := string(got["ref/generated/screens.md"])
	assert.Contains(t, sc, "![activity.editor on phone in blank](wireframes/activity.editor.phone.svg)\n"+
		"![activity.editor on phone in saving](wireframes/activity.editor~saving.phone.svg)\n"+
		"![activity.editor on phone in failed](wireframes/activity.editor~failed.phone.svg)\n")
	assert.Contains(t, sc, "![trip.timeline on phone](wireframes/trip.timeline.phone.svg)\n")
}

func TestGeneratedScreenAndWidgetCatalogsLinkStorybookImplementations(t *testing.T) {
	files := map[string]string{
		"starboard.yaml": "version: 1\nplatforms:\n  web: {formFactors: [phone]}\nareas: [plans]\nstorybook:\n  stories: ['src/**/*.stories.tsx']\n  url: https://design.example.test/storybook/\n",
		"docs/flows/screens.yaml": `widgets:
  summary:
    title: Summary
    story: components-summary--default
    layout:
      - region: summary
        kind: column
        children:
          - region: caption
            kind: text
            story: components-text--caption
screens:
  plans.home:
    title: Plans
    area: plans
    presentation: root
    layout:
      - region: first
        widget: summary
      - region: second
        widget: summary
        story: components-summary--compact
      - region: standalone
        kind: text
        story: components-text--default
    layouts:
      phone:
        - region: compact-only
          kind: text
          story: components-text--phone
`,
	}
	p, _ := memProject(t, files)
	outputs := All(p)
	screens := string(outputs["docs/flows/generated/screens.md"])
	widgets := string(outputs["docs/flows/generated/widgets.md"])
	for _, story := range []string{"components-summary--default", "components-summary--compact", "components-text--caption", "components-text--default", "components-text--phone"} {
		assert.Contains(t, screens, "["+story+"](https://design.example.test/storybook/?path=%2Fstory%2F"+story+")")
	}
	assert.Contains(t, screens, "phone · compact-only")
	assert.Contains(t, widgets, "[components-summary--default](https://design.example.test/storybook/?path=%2Fstory%2Fcomponents-summary--default)")
	assert.Contains(t, widgets, "[components-text--caption](https://design.example.test/storybook/?path=%2Fstory%2Fcomponents-text--caption)")
	assert.True(t, Owned(p, "docs/flows/generated/widgets.md"))
	files["starboard.yaml"] = strings.ReplaceAll(files["starboard.yaml"], "  url: https://design.example.test/storybook/\n", "")
	noURL, _ := memProject(t, files)
	without := All(noURL)
	assert.NotContains(t, string(without["docs/flows/generated/screens.md"]), "https://design.example.test")
	assert.NotContains(t, without, "docs/flows/generated/widgets.md")
}

func TestOptionalWidgetCatalogDoesNotClaimUnrelatedFiles(t *testing.T) {
	const name = "docs/flows/generated/widgets.md"
	data := map[string]string{"starboard.yaml": "version: 1\n", name: "A hand-authored generated document\n"}
	p, _ := memProject(t, data)
	assert.False(t, Owned(p, name))
	data[name] = header + "\n# Widgets\n"
	p, _ = memProject(t, data)
	assert.True(t, Owned(p, name))
}
