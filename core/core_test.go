// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package core

import (
	"encoding/json"
	"maps"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"testing"

	"github.com/rogpeppe/go-internal/txtar"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/c65llc/starboard/internal/config"
	"github.com/c65llc/starboard/internal/design"
	"github.com/c65llc/starboard/internal/flows"
	"github.com/c65llc/starboard/internal/registry"
	"github.com/c65llc/starboard/internal/render"
)

// archive reads a txtar archive as Files.
func archive(t testing.TB, name string) Files {
	t.Helper()
	a, err := txtar.ParseFile(name)
	require.NoError(t, err)
	f := Files{}
	for _, file := range a.Files {
		f[file.Name] = string(file.Data)
	}
	return f
}

// trip is core/testdata/trip.txtar.
func trip(t *testing.T) Files {
	t.Helper()
	return archive(t, filepath.Join("testdata", "trip.txtar"))
}

// projects are every test project: each CLI script archive that holds a
// starboard.yaml, plus core/testdata.
func projects(t *testing.T) map[string]Files {
	t.Helper()
	names, err := filepath.Glob(filepath.Join("..", "cmd", "starboard", "testdata", "script", "*.txtar"))
	require.NoError(t, err)
	more, err := filepath.Glob(filepath.Join("testdata", "*.txtar"))
	require.NoError(t, err)
	out := map[string]Files{}
	for _, name := range append(names, more...) {
		if f := archive(t, name); f[config.FileName] != "" {
			out[filepath.Base(name)] = f
		}
	}
	require.GreaterOrEqual(t, len(out), 8, "the CLI scripts should give several projects")
	return out
}

func marshal(t *testing.T, v any) string {
	t.Helper()
	data, err := json.Marshal(v)
	require.NoError(t, err)
	return string(data)
}

func TestLintJSONShape(t *testing.T) {
	got, err := Lint(Files{config.FileName: "version: 1\n"}, false)
	require.NoError(t, err)
	assert.JSONEq(t, `{"diagnostics":[],"errors":0,"warnings":0,"passed":true}`, marshal(t, got))
}

func TestLintStrictFailsOnWarnings(t *testing.T) {
	f := trip(t) // browse.md has a step with no reference, a warning
	loose, err := Lint(f, false)
	require.NoError(t, err)
	strict, err := Lint(f, true)
	require.NoError(t, err)
	assert.Positive(t, strict.Warnings)
	assert.Equal(t, loose.Diagnostics, strict.Diagnostics)
	assert.Equal(t, loose.Errors == 0, loose.Passed)
	assert.False(t, strict.Passed)
}

func TestLintUnreadableConfig(t *testing.T) {
	got, err := Lint(Files{config.FileName: "version: [1\n"}, false)
	require.NoError(t, err)
	require.NotEmpty(t, got.Diagnostics)
	assert.Equal(t, "yaml-syntax", got.Diagnostics[0].Rule)
	assert.False(t, got.Passed)
}

func TestNoProject(t *testing.T) {
	f := Files{"README.md": "hello"}
	_, err := Lint(f, false)
	require.ErrorIs(t, err, ErrNoProject)
	_, err = Format(f)
	require.ErrorIs(t, err, ErrNoProject)
	_, err = Generate(f)
	require.ErrorIs(t, err, ErrNoProject)
	_, err = Fix(f)
	require.ErrorIs(t, err, ErrNoProject)
	_, err = Render(f, "trip.timeline", "phone", nil)
	require.ErrorIs(t, err, ErrNoProject)
	_, err = Model(f)
	require.ErrorIs(t, err, ErrNoProject)
	_, err = Walkthrough(f, "add-activity", "phone", nil)
	require.ErrorIs(t, err, ErrNoProject)
}

func TestInvalidPath(t *testing.T) {
	for _, name := range []string{"/abs.md", "../up.md", "a/../b.md", `back\slash.md`, "", ".", "dir/"} {
		f := trip(t)
		f[name] = "x"
		_, err := Lint(f, false)
		require.ErrorIs(t, err, ErrInvalidPath, "%q", name)
		assert.Contains(t, err.Error(), "project-relative", "%q", name)
	}
}

func TestNotLoaded(t *testing.T) {
	broken := Files{config.FileName: "version: [1\n"}
	_, err := Generate(broken)
	require.ErrorIs(t, err, ErrNotLoaded)
	_, err = Fix(broken)
	require.ErrorIs(t, err, ErrNotLoaded)
	_, err = Render(broken, "trip.timeline", "phone", nil)
	require.ErrorIs(t, err, ErrNotLoaded)
	_, err = Model(broken)
	require.ErrorIs(t, err, ErrNotLoaded)
	_, err = Walkthrough(broken, "add-activity", "phone", nil)
	require.ErrorIs(t, err, ErrNotLoaded)

	// A load error elsewhere refuses generate and fix too, as the CLI does.
	f := trip(t)
	f["docs/flows/screens.yaml"] = "screens:\n  home.main:\n    presentation: modal\n"
	_, err = Generate(f)
	require.ErrorIs(t, err, ErrNotLoaded)
	_, err = Fix(f)
	require.ErrorIs(t, err, ErrNotLoaded)
}

func TestFormatOnlyChanged(t *testing.T) {
	f := trip(t)
	first, err := Format(f)
	require.NoError(t, err)
	require.NotEmpty(t, first, "the fixture's screens.yaml is written in flow style")
	for name, data := range first {
		require.Contains(t, f, name)
		assert.NotEqual(t, f[name], data, name)
	}
	maps.Copy(f, first)

	again, err := Format(f)
	require.NoError(t, err)
	assert.Empty(t, again, "formatting is idempotent")
	assert.Equal(t, "{}", marshal(t, again), "an empty result is {} in JSON, not null")

	// Unformat one file: only it comes back, in its canonical form.
	canonical := f[config.FileName]
	f[config.FileName] = "areas:   [trip, activity]\n" + strings.Replace(canonical, "areas: [trip, activity]\n", "", 1)
	got, err := Format(f)
	require.NoError(t, err)
	assert.Equal(t, map[string]string{config.FileName: canonical}, got)
}

func TestFormatUnreadableConfig(t *testing.T) {
	got, err := Format(Files{config.FileName: "version: [1\n"})
	require.NoError(t, err)
	assert.Equal(t, map[string]string{}, got)
}

func TestGenerate(t *testing.T) {
	f := trip(t)
	got, err := Generate(f)
	require.NoError(t, err)
	for _, name := range []string{
		"docs/flows/generated/app-map.md",
		"docs/flows/generated/screens.md",
		"docs/flows/generated/wireframes/trip.timeline.phone.svg",
		"docs/flows/generated/wireframes/trip.timeline.web-wide.svg",
	} {
		assert.Contains(t, got, name)
	}
	// With the generated files in place, nothing is stale.
	maps.Copy(f, got)
	res, err := Lint(f, false)
	require.NoError(t, err)
	for _, d := range res.Diagnostics {
		assert.NotEqual(t, "generated-stale", d.Rule, d.Message)
	}
}

func TestFixRemovesObsoleteGenerated(t *testing.T) {
	f := trip(t)
	formatted, err := Format(f)
	require.NoError(t, err)
	maps.Copy(f, formatted)
	gen, err := Generate(f)
	require.NoError(t, err)
	maps.Copy(f, gen)
	f["docs/flows/generated/wireframes/gone.screen.phone.svg"] = "<svg/>"

	got, err := Fix(f)
	require.NoError(t, err)
	assert.Equal(t, FixResult{Write: map[string]string{}, Remove: []string{"docs/flows/generated/wireframes/gone.screen.phone.svg"}}, got)
	assert.JSONEq(t, `{"write":{},"remove":["docs/flows/generated/wireframes/gone.screen.phone.svg"]}`, marshal(t, got))
}

func TestRender(t *testing.T) {
	f := trip(t)
	timeline := screen(t, f, "trip.timeline")
	for _, ff := range []string{"phone", "web-wide", "desktop"} {
		got, err := Render(f, "trip.timeline", ff, nil)
		require.NoError(t, err)
		assert.Equal(t, string(render.Wireframe(timeline, ff, config.DefaultFormFactors[ff], render.NeutralStyle())), got, ff)
	}
	// No form factor is the screen's first, as the CLI chooses.
	def, err := Render(f, "trip.timeline", "", nil)
	require.NoError(t, err)
	phone, err := Render(f, "trip.timeline", "phone", nil)
	require.NoError(t, err)
	assert.Equal(t, phone, def)
}

// atof is s as a number, failing t when it is not one.
func atof(t *testing.T, s string) float64 {
	t.Helper()
	v, err := strconv.ParseFloat(s, 64)
	require.NoError(t, err)
	return v
}

func TestRenderLayout(t *testing.T) {
	f := trip(t)
	timeline := screen(t, f, "trip.timeline")
	for _, ff := range []string{"phone", "web-wide", "desktop"} {
		got, err := RenderLayout(f, "trip.timeline", ff, nil)
		require.NoError(t, err)
		svg, err := Render(f, "trip.timeline", ff, nil)
		require.NoError(t, err)
		assert.Equal(t, svg, got.SVG, ff)
		// The margin is read off the drawing, the frame's offset, not taken
		// from the constant the code under test uses too (#38).
		frame := regexp.MustCompile(`<rect class="frame" x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"`).FindStringSubmatch(got.SVG)
		require.NotNil(t, frame, ff)
		x, y, w, h := atof(t, frame[1]), atof(t, frame[2]), atof(t, frame[3]), atof(t, frame[4])
		size := config.DefaultFormFactors[ff]
		assert.Equal(t, float64(size.Width), w, ff)
		assert.Equal(t, float64(size.Height), h, ff)
		assert.Equal(t, x, y, "the same margin on every side")
		assert.Positive(t, x, ff)
		assert.Equal(t, w+2*x, got.Width, ff)
		assert.Equal(t, h+2*y, got.Height, ff)
		svgSize := regexp.MustCompile(`^<svg [^>]*width="([\d.]+)" height="([\d.]+)"`).FindStringSubmatch(got.SVG)
		require.NotNil(t, svgSize, ff)
		assert.Equal(t, got.Width, atof(t, svgSize[1]), ff)
		assert.Equal(t, got.Height, atof(t, svgSize[2]), ff)
		assert.Equal(t, timeline.LayoutPath(ff), got.Root.Path, ff)
		require.NotEmpty(t, got.Regions, ff)
		assert.Equal(t, timeline.LayoutPath(ff)+"[0]", got.Regions[0].Path, ff)
	}
	// No form factor is the screen's first, as Render chooses.
	def, err := RenderLayout(f, "trip.timeline", "", nil)
	require.NoError(t, err)
	phone, err := RenderLayout(f, "trip.timeline", "phone", nil)
	require.NoError(t, err)
	assert.Equal(t, phone, def)
	var keys map[string]json.RawMessage
	require.NoError(t, json.Unmarshal([]byte(marshal(t, phone)), &keys))
	for _, k := range []string{"svg", "width", "height", "root", "regions"} {
		assert.Contains(t, keys, k)
	}
}

// A screen with no regions has an empty, not a nil, Regions: it marshals as
// [], which the web canvas can iterate, never null.
func TestRenderLayoutEmptyScreen(t *testing.T) {
	f := trip(t)
	f["docs/flows/screens.yaml"] += "  trip.bare:\n    title: Bare\n    area: trip\n    presentation: root\n    layout: []\n"
	got, err := RenderLayout(f, "trip.bare", "phone", nil)
	require.NoError(t, err)
	assert.NotNil(t, got.Regions)
	assert.Empty(t, got.Regions)
	assert.Contains(t, marshal(t, got), `"regions":[]`)
}

func TestRenderLayoutErrors(t *testing.T) {
	f := trip(t)
	_, err := RenderLayout(f, "nope.screen", "phone", nil)
	require.ErrorIs(t, err, ErrUnknownScreen)
	_, err = RenderLayout(f, "trip.timeline", "watch", nil)
	require.ErrorIs(t, err, ErrUnknownFormFactor)
}

// RenderMany draws what Render draws, in request order, from one load.
func TestRenderManyMatchesRender(t *testing.T) {
	f := trip(t)
	m, err := Model(f)
	require.NoError(t, err)
	var reqs []RenderReq
	for _, s := range m.Screens {
		require.NotEmpty(t, s.FormFactors, s.ID)
		reqs = append(reqs, RenderReq{Screen: s.ID, FormFactor: s.FormFactors[0]})
	}
	reqs = append(reqs, RenderReq{Screen: "trip.timeline"}) // "" is the screen's first
	got, err := RenderMany(f, reqs, nil)
	require.NoError(t, err)
	require.Len(t, got, len(reqs))
	for i, r := range reqs {
		want, err := Render(f, r.Screen, r.FormFactor, nil)
		require.NoError(t, err)
		assert.Equal(t, RenderResult{Screen: r.Screen, FormFactor: r.FormFactor, SVG: want}, got[i])
	}
}

// A screen that fails to draw has its own Error; the others still draw.
func TestRenderManyKeepsGoingPastABrokenScreen(t *testing.T) {
	f := trip(t)
	got, err := RenderMany(f, []RenderReq{
		{Screen: "trip.timeline", FormFactor: "phone"},
		{Screen: "nope.screen", FormFactor: "phone"},
		{Screen: "trip.timeline", FormFactor: "watch"},
		{Screen: "activity.editor", FormFactor: "phone"},
	}, nil)
	require.NoError(t, err)
	require.Len(t, got, 4)
	_, werr := Render(f, "nope.screen", "phone", nil)
	assert.Equal(t, RenderResult{Screen: "nope.screen", FormFactor: "phone", Error: werr.Error()}, got[1])
	assert.NotEmpty(t, got[2].Error)
	assert.Empty(t, got[2].SVG)
	for _, i := range []int{0, 3} {
		assert.Empty(t, got[i].Error)
		assert.Contains(t, got[i].SVG, "<svg")
	}
	assert.JSONEq(t, `{"screen":"nope.screen","formFactor":"phone","svg":"","error":`+marshal(t, werr.Error())+`}`, marshal(t, got[1]))
}

func TestRenderManyFailsOnlyWhenTheProjectCannotLoad(t *testing.T) {
	_, err := RenderMany(Files{}, []RenderReq{{Screen: "a", FormFactor: "phone"}}, nil)
	require.Error(t, err)
	got, err := RenderMany(trip(t), nil, nil)
	require.NoError(t, err)
	assert.Empty(t, got)
}

// RenderHighlighted outlines the named region, as the editor shows the
// selected one, with no step badge; an empty region is Render.
func TestRenderHighlighted(t *testing.T) {
	f := trip(t)
	timeline := screen(t, f, "trip.timeline")
	got, err := RenderHighlighted(f, "trip.timeline", "phone", "add-activity", nil)
	require.NoError(t, err)
	assert.Equal(t, string(render.WireframeHighlighted(timeline, "phone", config.DefaultFormFactors["phone"], "add-activity", 0, render.NeutralStyle())), got)
	assert.Contains(t, got, `class="highlight"`)
	assert.NotContains(t, got, `class="badge"`)
	plain, err := RenderHighlighted(f, "trip.timeline", "", "", nil)
	require.NoError(t, err)
	want, err := Render(f, "trip.timeline", "", nil)
	require.NoError(t, err)
	assert.Equal(t, want, plain)
	_, err = RenderHighlighted(f, "nope.screen", "phone", "x", nil)
	require.ErrorIs(t, err, ErrUnknownScreen)
}

func TestRenderErrors(t *testing.T) {
	f := trip(t)
	_, err := Render(f, "nope.screen", "phone", nil)
	require.ErrorIs(t, err, ErrUnknownScreen)
	assert.EqualError(t, err, "unknown screen: nope.screen; use one of activity.editor, trip.timeline")

	_, err = Render(f, "trip.timeline", "watch", nil)
	require.ErrorIs(t, err, ErrUnknownFormFactor)
	assert.EqualError(t, err, "unknown form factor: watch; use one of desktop, phone, tablet, web-narrow, web-wide")

	f[config.FileName] = strings.Replace(f[config.FileName], "areas:", "  cli: {}\nareas:", 1)
	f["docs/flows/screens.yaml"] += "  cli.only:\n    title: CLI\n    area: trip\n    presentation: push\n    platforms: [cli]\n    platformNote: terminal only\n"
	_, err = Render(f, "cli.only", "", nil)
	require.ErrorIs(t, err, ErrNoFormFactor)
	assert.EqualError(t, err, "screen has no form factor: cli.only; pass a form factor")
}

// screen loads f and returns its screen id, for comparing with the
// internal packages.
func screen(t *testing.T, f Files, id string) *registry.Screen {
	t.Helper()
	_, p, _, err := load(f)
	require.NoError(t, err)
	s, ok := p.Registry.Screens[id]
	require.True(t, ok, id)
	return s
}

func TestModelTimeline(t *testing.T) {
	m, err := Model(trip(t))
	require.NoError(t, err)
	require.Len(t, m.Screens, 2)
	assert.Equal(t, []string{"trip.timeline", "activity.editor"}, []string{m.Screens[0].ID, m.Screens[1].ID}, "file order")

	tl := m.Screens[0]
	assert.Equal(t, "Timeline", tl.Title)
	assert.Equal(t, "trip", tl.Area)
	assert.Equal(t, "The trip's days in order.", tl.Purpose)
	assert.Equal(t, "root", tl.Presentation)
	assert.Equal(t, map[string]string{"ios": "shipped", "web": "shipped"}, tl.Status)
	assert.Equal(t, []string{"ios", "web"}, tl.Platforms)
	assert.Equal(t, []string{"phone", "web-wide"}, tl.FormFactors)
	assert.Equal(t, map[string][]string{"ios": {"phone"}, "web": {"web-wide"}}, tl.PlatformFormFactors)
	assert.Equal(t, 2, tl.Line)
	assert.Equal(t, map[string][]string{}, tl.Files, "trip.txtar names no screen files")

	require.Len(t, tl.Layout, 4)
	bar := tl.Layout[0]
	assert.Equal(t, "app-bar", bar.Name)
	assert.Equal(t, "bar", bar.Kind)
	assert.Equal(t, "layout[0]", bar.Path)
	require.Len(t, bar.Children, 1)
	assert.Equal(t, Region{
		Name: "title", Kind: "text", Label: "Trip name", Path: "layout[0].children[0]", Line: 11,
		Style: map[string]string{}, Set: map[string]SetFields{}, Children: []Region{}, Items: []NavItem{},
	}, bar.Children[0])

	list := tl.Layout[1]
	require.NotNil(t, list.Item)
	assert.Equal(t, "activity.editor", list.Item.To)
	assert.Equal(t, "layout[1].item", list.Item.Path)
	assert.Equal(t, &EmptyState{Label: "No activities yet"}, list.Empty)

	add := tl.Layout[2]
	assert.Equal(t, "editLogistics", add.Requires)
	assert.Equal(t, 16, add.Line)

	tabs := tl.Layout[3]
	assert.Equal(t, []NavItem{
		{Label: "Timeline", To: "trip.timeline", Path: "layout[3].items[0]", Line: 20},
		{Label: "Costs", To: "trip.timeline", Status: "proposed", Path: "layout[3].items[1]", Line: 21},
	}, tabs.Items)

	wide := tl.Layouts["web-wide"]
	require.Len(t, wide, 1)
	assert.Equal(t, "layouts.web-wide[0]", wide[0].Path)
	assert.Equal(t, "240", wide[0].Children[0].Width)
	assert.Equal(t, "1/3", wide[0].Children[1].Width)

	assert.Equal(t, []Edge{
		{From: "trip.timeline", To: "activity.editor", Region: "activities", Path: "layout[1].item", Line: 14},
		{From: "trip.timeline", To: "activity.editor", Region: "add-activity", Path: "layout[2]", Line: 16},
		// The web-wide override's own link counts too.
		{From: "trip.timeline", To: "activity.editor", Region: "add-activity", Path: "layouts.web-wide[0].children[1]", Line: 28},
		{From: "trip.timeline", To: "trip.timeline", Region: "tabs", Path: "layout[3].items[0]", Line: 20},
		{From: "trip.timeline", To: "trip.timeline", Region: "tabs", Path: "layout[3].items[1]", Line: 21},
	}, tl.Edges)

	ed := m.Screens[1]
	assert.Equal(t, map[string]string{"ios": "shipped", "web": "proposed"}, ed.Status)
	assert.Equal(t, map[string][]Region{}, ed.Layouts)

	require.Len(t, m.Flows, 2)
	af := m.Flows[0]
	assert.Equal(t, "add-activity", af.ID)
	assert.Equal(t, "docs/flows/flows/add-activity.md", af.File)
	assert.Equal(t, "Add an activity", af.Title)
	assert.Equal(t, "proposed", af.Status)
	assert.Equal(t, "trip.timeline", af.Entry)
	assert.Equal(t, "add-activity", af.FrontMatterID)
	assert.Equal(t, []string{}, m.Flows[1].Platforms)
	require.Len(t, af.Steps, 3)
	assert.Equal(t, FlowStep{
		Number: 1, Text: "Tap @trip.timeline#add-activity.", Screen: "trip.timeline", Region: "add-activity",
		Branches: []string{"If the trip is read-only, the button is hidden."}, Line: 10,
	}, af.Steps[0])
	assert.Equal(t, "browse", m.Flows[1].ID)
	assert.Equal(t, FlowStep{Number: 2, Text: "Scroll through the days.", Branches: []string{}, Line: 11}, m.Flows[1].Steps[1])
}

func TestModelJSONHasNoNulls(t *testing.T) {
	m, err := Model(trip(t))
	require.NoError(t, err)
	out := marshal(t, m)
	// Only the optional objects, a list's item and empty state, may be null.
	stripped := strings.NewReplacer(`"item":null`, "", `"empty":null`, "").Replace(out)
	assert.NotContains(t, stripped, "null")
	for _, key := range []string{`"screens":`, `"flows":`, `"formFactors":`, `"layouts":`, `"edges":`, `"platformNote":`, `"branches":`} {
		assert.Contains(t, out, key)
	}
}

// Platforms keep config order, and a form factor two of them name is listed once.
func TestModelConfiguredPlatforms(t *testing.T) {
	m, err := Model(Files{config.FileName: "version: 1\nplatforms:\n  web: {formFactors: [web-wide, phone]}\n  ios: {formFactors: [phone]}\n"})
	require.NoError(t, err)
	assert.Equal(t, []string{"web", "ios"}, m.Platforms)
	assert.Equal(t, []string{"web-wide", "phone"}, m.FormFactors)
}

func TestModelEmptyProject(t *testing.T) {
	m, err := Model(Files{config.FileName: "version: 1\n"})
	require.NoError(t, err)
	assert.JSONEq(t, `{"screens":[],"flows":[],"areas":[],"idPattern":`+marshal(t, m.IDPattern)+
		`,"refPattern":`+marshal(t, m.RefPattern)+`,"flowIdPattern":`+marshal(t, m.FlowIDPattern)+`,"flowKeys":`+marshal(t, m.FlowKeys)+`,"kinds":`+marshal(t, m.Kinds)+`,"presentations":`+marshal(t, m.Presentations)+`,"widgets":[],"styleRoles":`+marshal(t, m.StyleRoles)+`,"kindInfo":`+marshal(t, m.KindInfo)+
		`,"platforms":[],"formFactors":[],"triggers":`+marshal(t, m.Triggers)+`,"actions":`+marshal(t, m.Actions)+`}`, marshal(t, m))
}

// The vocabularies the app's inspector offers are the registry's, sorted.
func TestModelVocabularies(t *testing.T) {
	m, err := Model(Files{config.FileName: "version: 1\n"})
	require.NoError(t, err)
	assert.Equal(t, slices.Sorted(maps.Keys(registry.Kinds)), m.Kinds)
	assert.Equal(t, slices.Sorted(maps.Keys(registry.Presentations)), m.Presentations)
	assert.Contains(t, m.Kinds, "primary-action")
	assert.Contains(t, m.Presentations, "sheet")
	assert.Equal(t, registry.IDPattern.String(), m.IDPattern)
	assert.Equal(t, flows.RefPattern.String(), m.RefPattern)
	assert.Equal(t, flows.IDPattern.String(), m.FlowIDPattern)
	assert.Equal(t, []string{"id", "title", "status", "entry", "actors", "platforms"}, m.FlowKeys)
	assert.Equal(t, slices.Sorted(maps.Keys(registry.Triggers)), m.Triggers)
	assert.Contains(t, m.Actions, Action{Action: "navigate", Needs: "to"})
	assert.Contains(t, m.Actions, Action{Action: "back"})
	assert.Len(t, m.Actions, len(registry.Actions))

	// kindInfo has every kind once, grouped, with the registry's flags.
	require.Len(t, m.KindInfo, len(m.Kinds))
	byKind := map[string]KindInfo{}
	for _, k := range m.KindInfo {
		byKind[k.Kind] = k
	}
	assert.Equal(t, KindInfo{Kind: "column", Group: "layout", GroupLabel: "Layout", Summary: "A container that stacks its children top to bottom.", Container: true}, byKind["column"])
	assert.Equal(t, KindInfo{Kind: "tabs", Group: "navigation", GroupLabel: "Navigation", Summary: "A tab bar: its items side by side.", Nav: true}, byKind["tabs"])
	assert.Equal(t, "controls", byKind["primary-action"].Group)
	assert.Equal(t, KindInfo{Kind: "grid", Group: "layout", GroupLabel: "Layout", Summary: "A grid of cells, in rows and columns.", Container: true}, byKind["grid"])
	assert.Equal(t, KindInfo{Kind: "popover", Group: "content", GroupLabel: "Content", Summary: "Content shown over the screen, near what opened it.", Container: true}, byKind["popover"])
	assert.False(t, byKind["spacer"].Container, "a spacer holds nothing")
	assert.True(t, byKind["card"].Container, "a card may hold children")
	assert.Equal(t, "column", m.KindInfo[0].Kind, "in the reference's order")
}

// The web app derives every reference regular expression from RefPattern;
// its unit tests read this copy (web/app/test/unit/flow-refs.test.ts), so a
// change to the pattern fails here until the copy, and the app, follow.
func TestRefPatternCopy(t *testing.T) {
	file := filepath.Join("testdata", "refpattern.txt")
	if *update {
		require.NoError(t, os.WriteFile(file, []byte(flows.RefPattern.String()+"\n"), 0o600))
	}
	got, err := os.ReadFile(file) //nolint:gosec // a test fixture
	require.NoError(t, err)
	assert.Equal(t, flows.RefPattern.String()+"\n", string(got))
}

// Areas are the configured areas, in config order, for a new screen's area.
func TestModelAreas(t *testing.T) {
	m, err := Model(Files{config.FileName: "version: 1\nareas: [trip, account]\n"})
	require.NoError(t, err)
	assert.Equal(t, []string{"trip", "account"}, m.Areas)
}

// Files are the screen's implementation files by platform, as written.
func TestModelScreenFiles(t *testing.T) {
	f := trip(t)
	reg := "docs/flows/screens.yaml"
	f[reg] = strings.Replace(f[reg], "  trip.timeline:\n", "  trip.timeline:\n    files:\n      ios: [App/Timeline.swift]\n", 1)
	m, err := Model(f)
	require.NoError(t, err)
	assert.Equal(t, map[string][]string{"ios": {"App/Timeline.swift"}}, m.Screens[0].Files)
}

// Actors and platforms come from the front matter, as written.
func TestModelFlowLists(t *testing.T) {
	m, err := Model(Files{
		config.FileName:         "version: 1\nplatforms:\n  ios: {}\n",
		"docs/flows/flows/a.md": "---\nid: b\ntitle: A\nstatus: proposed\nentry: x.y\nactors: [organizer, member]\nplatforms: [ios]\n---\n",
	})
	require.NoError(t, err)
	require.Len(t, m.Flows, 1)
	assert.Equal(t, "b", m.Flows[0].FrontMatterID)
	assert.Equal(t, []string{"organizer", "member"}, m.Flows[0].Actors)
	assert.Equal(t, []string{"ios"}, m.Flows[0].Platforms)
}

// A flow's screens are what the CLI's catalog lists it under ("Used in
// flows"): the entry and every reference, prose and diagram included, not
// only each step's first.
func TestModelFlowScreens(t *testing.T) {
	m, err := Model(Files{
		config.FileName: "version: 1\nplatforms:\n  ios: {}\n",
		"docs/flows/flows/a.md": "---\nid: a\ntitle: A\nstatus: proposed\nentry: x.y\n---\n\nFrom @p.q.\n\n## Steps\n\n1. Open @x.y, then @s.t.\n   - Or @u.v.\n\n" +
			"```mermaid\nflowchart LR\n  n[\"@w.z\"]\n```\n",
	})
	require.NoError(t, err)
	require.Len(t, m.Flows, 1)
	assert.Equal(t, []string{"x.y", "p.q", "s.t", "u.v", "w.z"}, m.Flows[0].Screens)
}

// withDesign is trip plus a linked design system under brand/.
func withDesign(t *testing.T, extra string) Files {
	t.Helper()
	f := trip(t)
	f["starboard.yaml"] += "design:\n  path: brand\n" + extra
	f["brand/airframe.yaml"] = readFixture(t, "airframe.yaml")
	f["brand/design-system/generated/json/tokens.json"] = readFixture(t, "design-system/generated/json/tokens.json")
	return f
}

func TestModelSummarisesALinkedDesign(t *testing.T) {
	m, err := Model(withDesign(t, ""))
	require.NoError(t, err)
	require.NotNil(t, m.Design)
	assert.Equal(t, "brand", m.Design.Path)
	assert.Equal(t, "brand/design-system/generated/json/tokens.json", m.Design.Contract)
	assert.True(t, m.Design.Ok)
	assert.Equal(t, []design.Axis{
		{Name: "appearance", Values: []string{"light", "dark"}, Base: "light"},
		{Name: "density", Values: []string{"compact", "standard", "relaxed"}, Base: "standard"},
	}, m.Design.Axes, "in the file's order")
	assert.Regexp(t, `^[0-9a-f]{16}$`, m.Design.Hash)

	again, err := Model(withDesign(t, ""))
	require.NoError(t, err)
	assert.Equal(t, m.Design.Hash, again.Design.Hash, "stable")
	f := withDesign(t, "")
	f["brand/design-system/generated/json/tokens.json"] += " "
	changed, err := Model(f)
	require.NoError(t, err)
	assert.NotEqual(t, m.Design.Hash, changed.Design.Hash, "a change to the contract changes the hash")

	out, err := json.Marshal(m)
	require.NoError(t, err)
	var raw map[string]json.RawMessage
	require.NoError(t, json.Unmarshal(out, &raw))
	assert.JSONEq(t, `{"path":"brand","contract":"brand/design-system/generated/json/tokens.json","hash":"`+m.Design.Hash+`","axes":[{"name":"appearance","values":["light","dark"],"base":"light"},{"name":"density","values":["compact","standard","relaxed"],"base":"standard"}],"widgets":[],"ok":true}`, string(raw["design"]))
}

func TestModelListsTheWidgetsTheContractDeclared(t *testing.T) {
	f := withDesign(t, "")
	f["brand/design-system/generated/json/tokens.json"] = `{"version":1,"tokens":{` +
		`"surface":{"type":"color","value":"#fff"},` +
		`"row-root-surface":{"type":"color","value":"#fff","widget":"row"},` +
		`"price-card-name-text":{"type":"color","value":"#000","widget":"price-card"},` +
		`"price-card-card-surface":{"type":"color","value":"#fff","widget":"price-card"}}}`
	m, err := Model(f)
	require.NoError(t, err)
	assert.Equal(t, []string{"price-card", "row"}, m.Design.Widgets, "each once, sorted")

	f["brand/design-system/generated/json/tokens.json"] = "{"
	m, err = Model(f)
	require.NoError(t, err)
	assert.False(t, m.Design.Ok)
	assert.Equal(t, []string{}, m.Design.Widgets, "none when the contract cannot be used")
}

func TestModelAnAxisWithoutValuesIsAnEmptyAxis(t *testing.T) {
	for name, modes := range map[string]string{
		"missing": `{"motion":{"base":""}}`,
		"null":    `{"motion":{"values":null,"base":""}}`,
		"empty":   `{"motion":{"values":[],"base":""}}`,
	} {
		t.Run(name, func(t *testing.T) {
			f := withDesign(t, "")
			f["brand/design-system/generated/json/tokens.json"] = `{"version":1,"modes":` + modes + `,"tokens":{}}`
			m, err := Model(f)
			require.NoError(t, err)
			require.True(t, m.Design.Ok)
			out, err := json.Marshal(m)
			require.NoError(t, err)
			var raw map[string]json.RawMessage
			require.NoError(t, json.Unmarshal(out, &raw))
			assert.JSONEq(t, `[{"name":"motion","values":[],"base":""}]`, string(mustField(t, raw["design"], "axes")))
		})
	}
}

func mustField(t *testing.T, obj json.RawMessage, key string) json.RawMessage {
	t.Helper()
	var m map[string]json.RawMessage
	require.NoError(t, json.Unmarshal(obj, &m))
	return m[key]
}

func TestModelOfAnUnusableDesignIsNotOk(t *testing.T) {
	for name, tc := range map[string]struct {
		drop string
		hash bool
	}{
		"contract missing":      {drop: "brand/design-system/generated/json/tokens.json"},
		"airframe.yaml missing": {drop: "brand/airframe.yaml"},
	} {
		t.Run(name, func(t *testing.T) {
			f := withDesign(t, "")
			delete(f, tc.drop)
			m, err := Model(f)
			require.NoError(t, err)
			require.NotNil(t, m.Design)
			assert.False(t, m.Design.Ok)
			assert.Empty(t, m.Design.Hash)
			assert.NotNil(t, m.Design.Axes, "never null")
		})
	}
	t.Run("invalid JSON keeps the hash of what was read", func(t *testing.T) {
		f := withDesign(t, "")
		f["brand/design-system/generated/json/tokens.json"] = "{nope"
		m, err := Model(f)
		require.NoError(t, err)
		assert.False(t, m.Design.Ok)
		assert.NotEmpty(t, m.Design.Hash)
	})
}

func TestModelWithoutADesignHasNone(t *testing.T) {
	m, err := Model(trip(t))
	require.NoError(t, err)
	assert.Nil(t, m.Design)
	out, err := json.Marshal(m)
	require.NoError(t, err)
	var raw map[string]json.RawMessage
	require.NoError(t, json.Unmarshal(out, &raw))
	assert.NotContains(t, raw, "design")
}

func dark() *Theme {
	return &Theme{Modes: map[string]string{"appearance": "dark", "density": "compact"}}
}

func TestRenderThemedUsesTheDesignsTokens(t *testing.T) {
	f := withDesign(t, "")
	plain, err := Render(f, "trip.timeline", "phone", nil)
	require.NoError(t, err)
	light, err := Render(f, "trip.timeline", "phone", &Theme{})
	require.NoError(t, err)
	assert.NotEqual(t, plain, light)
	assert.Contains(t, light, `fill="#fcfcfc"`)
	assert.NotContains(t, strings.ToLower(light), "#ffffff")

	night, err := Render(f, "trip.timeline", "phone", dark())
	require.NoError(t, err)
	assert.Contains(t, night, `fill="#121212"`)
	assert.NotEqual(t, light, night)

	hi, err := RenderHighlighted(f, "trip.timeline", "phone", "add-activity", dark())
	require.NoError(t, err)
	assert.Contains(t, hi, `stroke="#d48e00" stroke-width="2"`)
}

func TestRenderNilThemeIsTodaysBytes(t *testing.T) {
	// A linked design changes nothing until a theme is asked for.
	neutral, err := Render(trip(t), "trip.timeline", "phone", nil)
	require.NoError(t, err)
	linked, err := Render(withDesign(t, ""), "trip.timeline", "phone", nil)
	require.NoError(t, err)
	assert.Equal(t, neutral, linked)
	assert.Equal(t, neutral, string(render.Wireframe(screen(t, trip(t), "trip.timeline"), "phone",
		config.DefaultFormFactors["phone"], render.NeutralStyle())))
}

func TestRenderThemeWithoutAUsableDesignIsNeutral(t *testing.T) {
	neutral, err := Render(trip(t), "trip.timeline", "phone", nil)
	require.NoError(t, err)
	for name, f := range map[string]Files{
		"no design": trip(t),
		"contract missing": func() Files {
			f := withDesign(t, "")
			delete(f, "brand/design-system/generated/json/tokens.json")
			return f
		}(),
		"contract invalid": func() Files {
			f := withDesign(t, "")
			f["brand/design-system/generated/json/tokens.json"] = "{nope"
			return f
		}(),
		"path missing": func() Files {
			f := trip(t)
			f["starboard.yaml"] += "design:\n  path: nowhere\n"
			return f
		}(),
		"path escapes": func() Files {
			f := trip(t)
			f["starboard.yaml"] += "design:\n  path: ../out\n"
			return f
		}(),
	} {
		got, err := Render(f, "trip.timeline", "phone", dark())
		require.NoError(t, err, name)
		assert.Equal(t, neutral, got, name)
		l, err := RenderLayout(f, "trip.timeline", "phone", dark())
		require.NoError(t, err, name)
		assert.Equal(t, neutral, l.SVG, name)
		assert.Equal(t, "#ffffff", l.Surface, name)
	}
}

func TestRenderThemeFallsBackToBaseForAStaleChoice(t *testing.T) {
	f := withDesign(t, "")
	base, err := Render(f, "trip.timeline", "phone", &Theme{})
	require.NoError(t, err)
	for name, modes := range map[string]map[string]string{
		"unknown axis":  {"contrast": "high"},
		"unknown value": {"appearance": "sepia"},
		"both":          {"contrast": "high", "appearance": "sepia", "density": "tiny"},
		"nil modes":     nil,
	} {
		got, err := Render(f, "trip.timeline", "phone", &Theme{Modes: modes})
		require.NoError(t, err, name)
		assert.Equal(t, base, got, name)
	}
	// A valid axis next to a stale one still applies.
	got, err := Render(f, "trip.timeline", "phone", &Theme{Modes: map[string]string{"contrast": "high", "appearance": "dark"}})
	require.NoError(t, err)
	assert.Contains(t, got, `fill="#121212"`)
}

func TestRenderLayoutThemed(t *testing.T) {
	f := withDesign(t, "")
	plain, err := RenderLayout(f, "trip.timeline", "phone", nil)
	require.NoError(t, err)
	assert.Equal(t, "#ffffff", plain.Surface)

	light, err := RenderLayout(f, "trip.timeline", "phone", &Theme{})
	require.NoError(t, err)
	assert.Equal(t, "#fcfcfc", light.Surface)
	night, err := RenderLayout(f, "trip.timeline", "phone", dark())
	require.NoError(t, err)
	assert.Equal(t, "#121212", night.Surface)
	want, err := Render(f, "trip.timeline", "phone", dark())
	require.NoError(t, err)
	assert.Equal(t, want, night.SVG, "the layout's SVG is Render's")
	assert.Len(t, night.Regions, len(plain.Regions), "the same regions")
	for i := range plain.Regions {
		assert.Equal(t, plain.Regions[i].Path, night.Regions[i].Path)
	}

	raw, err := json.Marshal(night)
	require.NoError(t, err)
	assert.Contains(t, string(raw), `"surface":"#121212"`)
}

func TestRenderManyThemed(t *testing.T) {
	f := withDesign(t, "")
	reqs := []RenderReq{{Screen: "trip.timeline", FormFactor: "phone"}, {Screen: "nope", FormFactor: "phone"}}
	got, err := RenderMany(f, reqs, dark())
	require.NoError(t, err)
	want, err := Render(f, "trip.timeline", "phone", dark())
	require.NoError(t, err)
	assert.Equal(t, want, got[0].SVG)
	assert.NotEmpty(t, got[1].Error)
	plain, err := RenderMany(f, reqs, nil)
	require.NoError(t, err)
	assert.NotEqual(t, plain[0].SVG, got[0].SVG)
}

// A design whose radius and spacing tokens are 0 draws square corners and no
// gaps; 0 is a value, not "no token".
func TestRenderThemeAppliesZeroTokens(t *testing.T) {
	f := withDesign(t, "")
	var c map[string]any
	require.NoError(t, json.Unmarshal([]byte(f["brand/design-system/generated/json/tokens.json"]), &c))
	toks := c["tokens"].(map[string]any)
	zero := map[string]any{"type": "dimension", "value": map[string]any{"value": 0, "unit": "px"}}
	toks["radius-sm"], toks["gap-sm"] = zero, zero
	b, err := json.Marshal(c)
	require.NoError(t, err)
	f["brand/design-system/generated/json/tokens.json"] = string(b)

	svg, err := Render(f, "trip.timeline", "phone", &Theme{})
	require.NoError(t, err)
	assert.NotContains(t, svg, `rx="4"`)
	assert.Contains(t, svg, `rx="0"`)
	l, err := RenderLayout(f, "trip.timeline", "phone", &Theme{})
	require.NoError(t, err)
	assert.Equal(t, strings.ToLower(l.Surface), l.Surface)
	// No gap between the pinned bar and the next region.
	assert.InDelta(t, l.Regions[0].Y+l.Regions[0].H, l.Regions[2].Y, 0.01)
}

func TestModelKeepsAnExplicitContractBeforeItsFolderExists(t *testing.T) {
	f := trip(t)
	f["starboard.yaml"] += "design:\n  path: brand\n  contract: build/tokens.json\n"
	m, err := Model(f)
	require.NoError(t, err)
	require.NotNil(t, m.Design)
	assert.Equal(t, "brand/build/tokens.json", m.Design.Contract)
	assert.False(t, m.Design.Ok)
	assert.Empty(t, m.Design.Hash)

	// An escaping contract is still never echoed.
	f = trip(t)
	f["starboard.yaml"] += "design:\n  path: brand\n  contract: ../x.json\n"
	m, err = Model(f)
	require.NoError(t, err)
	assert.Empty(t, m.Design.Contract)

	// No explicit contract and no folder: nothing is known, as before.
	f = trip(t)
	f["starboard.yaml"] += "design:\n  path: brand\n"
	m, err = Model(f)
	require.NoError(t, err)
	assert.Empty(t, m.Design.Contract)
}

func TestModelExposesEditableScreenPropertiesWithoutLosingPlatformVariants(t *testing.T) {
	files := Files{
		"starboard.yaml": "version: 1\nplatforms:\n  macos: {formFactors: [desktop]}\n  android: {formFactors: [phone]}\nareas: [outline]\n",
		"docs/flows/screens.yaml": `screens:
  outline.editor:
    title: Outline
    area: outline
    presentation: root
    status: {macos: proposed, android: proposed}
    formFactors: [desktop, phone]
    states: [empty, editing]
    platformNote: Native input on both targets
    layout:
      - {region: rows, kind: list, item: {kind: field, label: Row text}}
`,
	}
	model, err := Model(files)
	require.NoError(t, err)
	require.Len(t, model.Screens, 1)
	assert.Equal(t, []string{"empty", "editing"}, model.Screens[0].Properties["states"])
	assert.Equal(t, []string{"desktop", "phone"}, model.Screens[0].Properties["formFactors"])
	assert.Equal(t, "Native input on both targets", model.Screens[0].Properties["platformNote"])
	assert.Equal(t, map[string]string{"macos": "proposed", "android": "proposed"}, model.Screens[0].Properties["status"])
	assert.NotContains(t, model.Screens[0].Properties, "screenshots", "unset fields stay distinguishable from explicit values")
}

func TestModelSeparatesAuthoredWidgetInstanceOverrides(t *testing.T) {
	model, err := Model(Files{
		"starboard.yaml": "version: 1\nplatforms:\n  macos: {formFactors: [desktop]}\n  android: {formFactors: [phone, tablet]}\nareas: [outline]\n",
		"docs/flows/screens.yaml": `widgets:
  row:
    title: Row
    layout:
      - region: row
        kind: action
        label: Inherited row
        status: proposed
        requires: base-capability
        width: 180
        on: [{trigger: tap, to: outline.editor}]
screens:
  outline.editor:
    title: Outline
    area: outline
    presentation: root
    states: [empty, editing]
    layout:
      - {region: inherited, widget: row}
      - region: overridden
        widget: row
        width: 240
        requires: touch
        status: shipped
        platformNote: Touch actions
        in: [editing]
        on: [{trigger: long-press, action: set-state, state: editing}]
      - region: stage
        kind: freeform
        children:
          - {region: floating, widget: row, position: {x: 5, y: 6, width: 20, height: 30}}
`,
	})
	require.NoError(t, err)
	require.Len(t, model.Screens, 1)
	screen := model.Screens[0]
	assert.NotContains(t, screen.Properties, "formFactors", "the computed form factors are not authored metadata")
	require.Len(t, screen.Layout, 3)
	inherited, overridden := screen.Layout[0], screen.Layout[1]
	assert.Equal(t, "180", inherited.Width)
	assert.Equal(t, "base-capability", inherited.Requires)
	assert.Equal(t, "proposed", inherited.Status)
	require.Len(t, inherited.On, 1)
	require.NotNil(t, inherited.InstanceProperties)
	assert.Empty(t, inherited.InstanceProperties.Width)
	assert.Empty(t, inherited.InstanceProperties.Requires)
	assert.Empty(t, inherited.InstanceProperties.Status)
	assert.Empty(t, inherited.InstanceProperties.On)
	require.NotNil(t, overridden.InstanceProperties)
	assert.Equal(t, "240", overridden.InstanceProperties.Width)
	assert.Equal(t, "touch", overridden.InstanceProperties.Requires)
	assert.Equal(t, "shipped", overridden.InstanceProperties.Status)
	assert.Equal(t, "Touch actions", overridden.InstanceProperties.PlatformNote)
	assert.Equal(t, []string{"editing"}, overridden.InstanceProperties.In)
	require.Len(t, overridden.On, 2, "the effective model includes definition and instance actions")
	require.Len(t, overridden.InstanceProperties.On, 1, "only the authored instance action may be edited or copied")
	assert.Equal(t, "long-press", overridden.InstanceProperties.On[0].Trigger)
	assert.Nil(t, screen.Layout[2].InstanceProperties)
	require.Len(t, screen.Layout[2].Children, 1)
	require.NotNil(t, screen.Layout[2].Children[0].InstanceProperties)
	assert.Equal(t, &Position{X: 5, Y: 6, Width: 20, Height: 30}, screen.Layout[2].Children[0].InstanceProperties.Position)
}

func TestModelPreservesPendingCompSentinel(t *testing.T) {
	files := trip(t)
	files["docs/flows/screens.yaml"] = "screens:\n  outline.editor:\n    title: Outline\n    area: trip\n    comp: pending\n"
	model, err := Model(files)
	require.NoError(t, err)
	require.Len(t, model.Screens, 1)
	assert.Equal(t, "pending", model.Screens[0].Properties["comp"])
}

// A region's in reaches the model as written; a region without one has none.
func TestModelRegionIn(t *testing.T) {
	m, err := Model(Files{
		config.FileName: "version: 1\nplatforms:\n  ios:\n    formFactors: [phone]\nareas: [shop]\n",
		"docs/flows/screens.yaml": "screens:\n  shop.cart:\n    title: Cart\n    area: shop\n    presentation: root\n    states: [empty, filled]\n" +
			"    layout:\n      - {region: note, kind: text, in: [empty]}\n      - {region: title, kind: header}\n",
	})
	require.NoError(t, err)
	require.Len(t, m.Screens, 1)
	assert.Equal(t, []string{"empty"}, m.Screens[0].Layout[0].In)
	assert.Nil(t, m.Screens[0].Layout[1].In)
	assert.Equal(t, []string{"empty", "filled"}, m.Screens[0].Properties["states"])
}

// A region's and a nav item's on reach the model, navigate filled in for an
// entry with a to and no action.
func TestModelInteractions(t *testing.T) {
	m, err := Model(Files{
		config.FileName: "version: 1\nplatforms:\n  ios:\n    formFactors: [phone]\nareas: [shop]\n",
		"docs/flows/screens.yaml": "screens:\n  shop.cart:\n    title: Cart\n    area: shop\n    presentation: root\n    states: [empty, filled]\n" +
			"    layout:\n      - region: note\n        kind: text\n        on:\n          - {trigger: tap, action: set-state, state: filled}\n          - {trigger: long-press, to: shop.cart}\n" +
			"      - region: tabs\n        kind: tabs\n        items:\n          - {label: X, on: [{trigger: hover, action: reveal, target: note}]}\n",
	})
	require.NoError(t, err)
	l := m.Screens[0].Layout
	assert.Equal(t, []Interaction{
		{Trigger: "tap", Action: "set-state", State: "filled", Line: 11},
		{Trigger: "long-press", Action: "navigate", To: "shop.cart", Line: 12},
	}, l[0].On)
	assert.Equal(t, []Interaction{{Trigger: "hover", Action: "reveal", Target: "note", Line: 16}}, l[1].Items[0].On)
	assert.Nil(t, l[1].On)
}

// transition reaches the model as written on regions, nav items and on entries.
func TestModelTransitions(t *testing.T) {
	m, err := Model(Files{
		config.FileName: "version: 1\nplatforms:\n  ios:\n    formFactors: [phone]\nareas: [shop]\n",
		"docs/flows/screens.yaml": "screens:\n  shop.cart:\n    title: Cart\n    area: shop\n    presentation: root\n    layout:\n" +
			"      - {region: go, kind: action, to: shop.cart, transition: \"@token:push-in\"}\n" +
			"      - region: tabs\n        kind: tabs\n        items:\n          - {label: X, to: shop.cart, transition: \"@token:fade\", on: [{trigger: hover, action: toggle, transition: \"@token:pop\"}]}\n",
	})
	require.NoError(t, err)
	l := m.Screens[0].Layout
	assert.Equal(t, "@token:push-in", l[0].Transition)
	assert.Equal(t, "@token:fade", l[1].Items[0].Transition)
	assert.Equal(t, "@token:pop", l[1].Items[0].On[0].Transition)
}
