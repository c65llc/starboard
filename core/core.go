// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Package core is Starboard's public, pure API: project operations take a
// project as Files, a map from project-relative slash path to contents,
// and returns values that marshal to JSON with lowerCamelCase field names,
// lists and maps never null. The field names are part of the API: the
// WebAssembly bundle and the web app read them. core never touches the
// operating system, so it compiles to js/wasm.
//
// Init instead returns a new project plan without requiring existing files.
// Project operations return ErrInvalidPath for a key that is not a
// project-relative slash path and ErrNoProject when Files has no
// starboard.yaml.
package core

import (
	"errors"
	"fmt"
	"io/fs"
	"maps"
	"path"
	"slices"
	"strconv"
	"strings"

	"github.com/c65llc/starboard/internal/config"
	"github.com/c65llc/starboard/internal/design"
	"github.com/c65llc/starboard/internal/diag"
	"github.com/c65llc/starboard/internal/flows"
	"github.com/c65llc/starboard/internal/format"
	"github.com/c65llc/starboard/internal/generate"
	"github.com/c65llc/starboard/internal/lint"
	"github.com/c65llc/starboard/internal/project"
	"github.com/c65llc/starboard/internal/registry"
	"github.com/c65llc/starboard/internal/render"
	"github.com/c65llc/starboard/internal/rulings"
)

// Files is a project: file contents keyed by project-relative slash path,
// such as "starboard.yaml" or "docs/flows/screens.yaml".
type Files map[string]string

// The errors core returns, each wrapped with the name it is about. Test
// for them with errors.Is.
var (
	// ErrNoProject: Files has no starboard.yaml.
	ErrNoProject = project.ErrNoProject
	// ErrInvalidPath: a key of Files is not a project-relative slash path.
	ErrInvalidPath = errors.New("file name must be a project-relative path written with /")
	// ErrNotLoaded: the project did not load cleanly enough for the
	// operation. Lint reports why.
	ErrNotLoaded = errors.New("the project has load errors; fix the errors lint reports, then retry")
	// ErrUnknownScreen: no screen has the ID asked for.
	ErrUnknownScreen = errors.New("unknown screen")
	// ErrUnknownWidget: no widget has the ID asked for.
	ErrUnknownWidget = errors.New("unknown widget")
	// ErrUnknownFormFactor: no form factor has the name asked for.
	ErrUnknownFormFactor = errors.New("unknown form factor")
	// ErrNoFormFactor: no form factor was asked for and the screen has
	// none of its own.
	ErrNoFormFactor = errors.New("screen has no form factor")
	// ErrUnknownFlow: no flow has the ID asked for.
	ErrUnknownFlow = errors.New("unknown flow")
	// ErrUnknownState: the screen does not declare the state asked for.
	ErrUnknownState = errors.New("unknown state")
)

// load checks f's names and loads it as a project. p is nil when
// starboard.yaml does not parse; ds then says why.
func load(f Files) (project.MemFS, *project.Project, []diag.Diagnostic, error) {
	fsys := project.MemFS{}
	for name, data := range f {
		if !fs.ValidPath(name) || name == "." || strings.Contains(name, `\`) {
			return nil, nil, nil, fmt.Errorf("%w: %q", ErrInvalidPath, name)
		}
		fsys[name] = []byte(data)
	}
	p, ds, err := project.Load(fsys)
	return fsys, p, ds, err
}

// loadClean is load, refusing a project with any load error, as the CLI's
// generate and lint --fix do: generating from a partly read project would
// drop the pages of whatever was not read.
func loadClean(f Files) (project.MemFS, *project.Project, error) {
	fsys, p, ds, err := load(f)
	if err != nil {
		return nil, nil, err
	}
	if p == nil || hasErrors(ds) {
		return nil, nil, ErrNotLoaded
	}
	return fsys, p, nil
}

// loadAny is load, refusing only a project whose starboard.yaml does not
// parse.
func loadAny(f Files) (*project.Project, error) {
	_, p, _, err := load(f)
	if err != nil {
		return nil, err
	}
	if p == nil {
		return nil, ErrNotLoaded
	}
	return p, nil
}

func hasErrors(ds []diag.Diagnostic) bool {
	return slices.ContainsFunc(ds, func(d diag.Diagnostic) bool { return d.Severity == diag.Error })
}

func strs(m map[string][]byte) map[string]string {
	out := make(map[string]string, len(m))
	for k, v := range m {
		out[k] = string(v)
	}
	return out
}

// unknown wraps err with name and the sorted choices.
func unknown(err error, name string, choices []string) error {
	return fmt.Errorf("%w: %s; use one of %s", err, name, strings.Join(choices, ", "))
}

// LintResult is a lint run: the sorted findings, how many are errors and
// warnings, and whether the run passed, which is what the CLI's exit
// status says: no errors and, when strict, no warnings.
type LintResult struct {
	Diagnostics []diag.Diagnostic `json:"diagnostics"`
	Errors      int               `json:"errors"`
	Warnings    int               `json:"warnings"`
	Passed      bool              `json:"passed"`
}

// Lint lints f as `starboard lint` does. Freshness of the generated files
// is checked only when the project loads without errors. A starboard.yaml
// that does not parse is a finding, not an error.
func Lint(f Files, strict bool) (LintResult, error) {
	_, p, ds, err := load(f)
	if err != nil {
		return LintResult{}, err
	}
	var generated map[string][]byte
	if p != nil && !hasErrors(ds) {
		generated = generate.All(p)
	}
	res := lint.Run(p, ds, lint.Options{Strict: strict, Generated: generated})
	return LintResult{
		Diagnostics: res.Diagnostics,
		Errors:      res.Errors,
		Warnings:    res.Warnings,
		Passed:      res.Errors == 0 && (!strict || res.Warnings == 0),
	}, nil
}

// Format returns the files `starboard fmt` would rewrite, in their
// canonical form; files already canonical are left out. A file that cannot
// be formatted is left out too, and lint reports it as not-formatted. When
// starboard.yaml does not parse, nothing is formatted.
func Format(f Files) (map[string]string, error) {
	_, p, _, err := load(f)
	if err != nil {
		return nil, err
	}
	if p == nil {
		return map[string]string{}, nil
	}
	changed, _ := format.Project(p)
	return strs(changed), nil
}

// Generate returns every file `starboard generate` writes, keyed by
// project-relative path. It returns ErrNotLoaded for a project with load
// errors, as the CLI refuses one.
func Generate(f Files) (map[string]string, error) {
	_, p, err := loadClean(f)
	if err != nil {
		return nil, err
	}
	return strs(generate.All(p)), nil
}

// FixResult is what `starboard lint --fix` would do: the files to write,
// keyed by project-relative path, and the sorted files to remove.
type FixResult struct {
	Write  map[string]string `json:"write"`
	Remove []string          `json:"remove"`
}

// Fix returns the changes `starboard lint --fix` makes: the sources
// formatted, then the generated files written from the formatted sources,
// and every obsolete generated file removed. It returns ErrNotLoaded for a
// project with load errors, as the CLI refuses one.
func Fix(f Files) (FixResult, error) {
	fsys, p, err := loadClean(f)
	if err != nil {
		return FixResult{}, err
	}
	formatted, _ := format.Project(p) // what cannot be formatted stays a not-formatted finding
	maps.Copy(fsys, formatted)
	res := FixResult{Write: strs(formatted), Remove: []string{}}
	// Generate from the formatted sources, as the CLI does after writing them.
	// Load cannot fail here: its only errors are a missing starboard.yaml
	// and a failed read, and fsys is the MemFS loadClean just read it from.
	p, ds, _ := project.Load(fsys)
	if p != nil && !hasErrors(ds) { // formatting never breaks a project, but never generate from one
		ch := lint.Fix(p)
		maps.Copy(res.Write, strs(ch.Write))
		res.Remove = append(res.Remove, ch.Remove...)
	}
	return res, nil
}

// Theme asks for a wireframe drawn in the linked design system's token
// values. Modes maps a mode axis to a value, such as appearance to dark; an
// axis it omits takes its base, and so does one it names with an axis or value
// the contract lacks, because a stale choice must not break rendering.
type Theme struct {
	Modes map[string]string `json:"modes"`
}

// style is the style a wireframe of p is drawn in for theme: neutral when
// theme is nil, when the project links no design system, or when the linked
// one has no usable token contract. A role the contract cannot give stays
// neutral; lint reports why.
func style(p *project.Project, theme *Theme) render.Style {
	st, _ := resolvedStyle(p, theme)
	return st
}

// resolvedStyle keeps scene provenance on the same parsed contract and mode
// policy as the existing rendering API, without loading the design twice.
func resolvedStyle(p *project.Project, theme *Theme) (render.Style, *design.Contract) {
	if theme == nil || p.Config.Design == nil {
		return render.NeutralStyle(), nil
	}
	d := p.Config.Design
	// Unlike the CLI's --mode, a mode the contract lacks is an app's stale
	// choice: it falls back to the axis's base, so the error is not used.
	o, _ := openDesign(p.FS, *d)
	st, _ := render.ForDesign(d, o.Contract, theme.Modes)
	return st, o.Contract
}

// Render returns the SVG wireframe of the screen screenID on formFactor,
// the same bytes `starboard render` prints, or, with a theme, drawn in the
// linked design system's tokens. An empty formFactor is the screen's first,
// as the CLI chooses; a nil theme is the neutral wireframe.
func Render(f Files, screenID, formFactor string, theme *Theme) (string, error) {
	return RenderHighlighted(f, screenID, formFactor, "", theme)
}

// RenderHighlighted is Render with the region named region outlined, as
// the web app's editor shows the selected region: a walkthrough step's
// outline without its numbered badge. An empty region is Render.
func RenderHighlighted(f Files, screenID, formFactor, region string, theme *Theme) (string, error) {
	return RenderInState(f, screenID, formFactor, region, "", theme)
}

// RenderInState is RenderHighlighted with the screen drawn in state, one of
// its states: only the regions that show in it. An empty state is the
// screen's first, the one Render draws; a state the screen does not declare
// is ErrUnknownState.
func RenderInState(f Files, screenID, formFactor, region, state string, theme *Theme) (string, error) {
	p, err := loadAny(f)
	if err != nil {
		return "", err
	}
	return renderOne(p, screenID, formFactor, region, state, style(p, theme))
}

// renderOne draws one screen of the loaded project p in style st, as
// RenderInState does.
func renderOne(p *project.Project, screenID, formFactor, region, state string, st render.Style) (string, error) {
	s, formFactor, size, err := resolveScreen(p, screenID, formFactor)
	if err != nil {
		return "", err
	}
	if err := checkState(s, state); err != nil {
		return "", err
	}
	return string(render.WireframeIn(s, state, formFactor, size, region, 0, st)), nil
}

// checkState refuses a state s does not declare. An empty state is s's
// first.
func checkState(s *registry.Screen, state string) error {
	switch {
	case state == "" || slices.Contains(s.States, state):
		return nil
	case len(s.States) == 0:
		return fmt.Errorf("%w: %s; %s declares no states, so leave the state out", ErrUnknownState, state, s.ID)
	}
	return unknown(ErrUnknownState, state, s.States)
}

// resolveScreen finds the screen screenID of p and the form factor to draw
// it on, "" being its first, with that form factor's size.
func resolveScreen(p *project.Project, screenID, formFactor string) (*registry.Screen, string, config.FormFactor, error) {
	s, ok := p.Registry.Screens[screenID]
	if !ok {
		return nil, "", config.FormFactor{}, unknown(ErrUnknownScreen, screenID, slices.Sorted(maps.Keys(p.Registry.Screens)))
	}
	if formFactor == "" {
		ffs := generate.FormFactors(p, s)
		if len(ffs) == 0 {
			return nil, "", config.FormFactor{}, fmt.Errorf("%w: %s; pass a form factor", ErrNoFormFactor, screenID)
		}
		formFactor = ffs[0]
	}
	size, err := formFactorSize(p, formFactor)
	if err != nil {
		return nil, "", config.FormFactor{}, err
	}
	return s, formFactor, size, nil
}

// Layout is a wireframe and where it drew each region: Width and Height are
// the SVG's size, Root the area the layout is laid out in, and Regions one
// box per region in the screen's layout order, each with its YAML path.
type Layout struct {
	SVG     string       `json:"svg"`
	Width   float64      `json:"width"`
	Height  float64      `json:"height"`
	Root    render.Box   `json:"root"`
	Regions []render.Box `json:"regions"`
	// Surface is the colour the wireframe is filled with, in lower case:
	// #rrggbb or #rrggbbaa, for a canvas drawn over it to pick colours that
	// show. The SVG writes the neutral white as #FFFFFF; Surface is #ffffff.
	Surface string `json:"surface"`
}

// RenderLayout is Render, plus each region's path and bounds, for a canvas
// laid over the wireframe. Its SVG is Render's, byte for byte.
func RenderLayout(f Files, screenID, formFactor string, theme *Theme) (Layout, error) {
	return RenderLayoutInState(f, screenID, formFactor, "", theme)
}

// RenderLayoutInState is RenderLayout with the screen drawn in state, as
// RenderInState draws it. A region the state hides keeps its path, with
// Shown false.
func RenderLayoutInState(f Files, screenID, formFactor, state string, theme *Theme) (Layout, error) {
	p, err := loadAny(f)
	if err != nil {
		return Layout{}, err
	}
	s, formFactor, size, err := resolveScreen(p, screenID, formFactor)
	if err != nil {
		return Layout{}, err
	}
	if err := checkState(s, state); err != nil {
		return Layout{}, err
	}
	st := style(p, theme)
	svg, root, regions := render.WireframeBoxesIn(s, state, formFactor, size, st)
	return Layout{
		SVG: string(svg), Width: float64(size.Width) + 2*render.Margin, Height: float64(size.Height) + 2*render.Margin,
		Root: root, Regions: regions, Surface: strings.ToLower(st.Surface),
	}, nil
}

// RenderReq asks for one wireframe: the screen on the form factor, "" being
// the screen's first, in State, "" being its first.
type RenderReq struct {
	Screen     string `json:"screen"`
	FormFactor string `json:"formFactor"`
	State      string `json:"state,omitempty"`
}

// RenderResult answers a RenderReq: the request's own Screen, FormFactor
// and State, and either the SVG or, when the screen could not be drawn,
// the message RenderInState would have returned, with an empty SVG.
type RenderResult struct {
	Screen     string `json:"screen"`
	FormFactor string `json:"formFactor"`
	State      string `json:"state,omitempty"`
	SVG        string `json:"svg"`
	Error      string `json:"error"`
}

// RenderMany draws every request from one load of the project, in request
// order, all in the same theme (nil is neutral). A screen that fails sets its
// result's Error and the rest still draw; the call itself fails only when the
// project cannot load.
func RenderMany(f Files, reqs []RenderReq, theme *Theme) ([]RenderResult, error) {
	p, err := loadAny(f)
	if err != nil {
		return nil, err
	}
	st := style(p, theme)
	out := make([]RenderResult, len(reqs))
	for i, r := range reqs {
		out[i] = RenderResult{Screen: r.Screen, FormFactor: r.FormFactor, State: r.State}
		svg, err := renderOne(p, r.Screen, r.FormFactor, "", r.State, st)
		if err != nil {
			out[i].Error = err.Error()
			continue
		}
		out[i].SVG = svg
	}
	return out, nil
}

// RenderWidget returns the SVG of the widget widgetID drawn on its own, as
// `starboard render --widget` prints it: its root region render.WidgetWidth
// wide and as tall as it needs, with no device frame, in the same style
// Render draws a screen in for theme (nil is the neutral wireframe). An
// instance inside the widget is drawn expanded, as it is on a screen.
func RenderWidget(f Files, widgetID string, theme *Theme) (string, error) {
	p, w, err := loadWidget(f, widgetID)
	if err != nil {
		return "", err
	}
	return string(render.Widget(w, render.WidgetWidth, style(p, theme))), nil
}

// RenderWidgetLayout returns RenderWidget's identical SVG and canonical region
// bounds for editing its standalone layout. Width and Height include its margin;
// Root is the single-root layout area. A nil theme selects neutral wireframes.
// Errors match RenderWidget: malformed projects and unknown widget IDs are refused.
func RenderWidgetLayout(f Files, widgetID string, theme *Theme) (Layout, error) {
	p, w, err := loadWidget(f, widgetID)
	if err != nil {
		return Layout{}, err
	}
	st := style(p, theme)
	svg, root, regions := render.WidgetBoxes(w, render.WidgetWidth, st)
	return Layout{SVG: string(svg), Width: root.W + 2*root.X, Height: root.H + 2*root.Y, Root: root, Regions: regions, Surface: strings.ToLower(st.Surface)}, nil
}

func loadWidget(f Files, widgetID string) (*project.Project, *registry.Widget, error) {
	p, err := loadAny(f)
	if err != nil {
		return nil, nil, err
	}
	w, ok := p.Registry.Widgets[widgetID]
	if !ok && len(p.Registry.Widgets) == 0 {
		return nil, nil, fmt.Errorf("%w: %s; there are no widgets yet, so define one under widgets: in screens.yaml", ErrUnknownWidget, widgetID)
	}
	if !ok {
		return nil, nil, unknown(ErrUnknownWidget, widgetID, slices.Sorted(maps.Keys(p.Registry.Widgets)))
	}
	return p, w, nil
}

// formFactorSize is the configured size of the form factor name.
func formFactorSize(p *project.Project, name string) (config.FormFactor, error) {
	size, ok := p.Config.FormFactors[name]
	if !ok {
		return config.FormFactor{}, unknown(ErrUnknownFormFactor, name, slices.Sorted(maps.Keys(p.Config.FormFactors)))
	}
	return size, nil
}

// ModelResult is everything the web app lists: the screens in registry
// order and the flows in file order, and what its editor offers: the
// configured areas in config order, the form a screen ID must have (a
// regular expression), and every region kind and screen presentation,
// sorted.
type ModelResult struct {
	Screens   []Screen `json:"screens"`
	Flows     []Flow   `json:"flows"`
	Areas     []string `json:"areas"`
	IDPattern string   `json:"idPattern"`
	// RefPattern finds @screen.id#region references (internal/flows.RefPattern):
	// group 1 is what precedes the @, 2 the screen, 3 the region.
	RefPattern string `json:"refPattern"`
	// FlowIDPattern is the form of a new flow's ID, its file's stem.
	FlowIDPattern string `json:"flowIdPattern"`
	// FlowKeys are the front matter keys a flow may set.
	FlowKeys      []string `json:"flowKeys"`
	Kinds         []string `json:"kinds"`
	Presentations []string `json:"presentations"`
	// Widgets are the registry's widgets: the project's own in file order,
	// then the extended base's, read-only, in the base's order.
	Widgets []Widget `json:"widgets"`
	// Rulings are the live Gantry rulings that cite a screen, by noun; absent
	// with none, as with no gantry.yaml beside starboard.yaml.
	Rulings []Ruling `json:"rulings,omitempty"`
	// Base is the base the project extends, absent when it extends none or
	// the base did not load.
	Base *BaseInfo `json:"base,omitempty"`
	// StyleRoles are the keys a region's style may set, sorted.
	StyleRoles []string `json:"styleRoles"`
	// KindInfo describes every region kind, grouped, in the reference's
	// order (registry.KindGroups).
	KindInfo []KindInfo `json:"kindInfo"`
	// Design summarises the linked design system; it is absent when
	// starboard.yaml has no design key.
	Design *DesignInfo `json:"design,omitempty"`
	// Platforms are the configured platforms in config order, and
	// FormFactors the form factors they are drawn at, each once, in that
	// order.
	Platforms   []string `json:"platforms"`
	FormFactors []string `json:"formFactors"`
	// Triggers are the triggers an interaction may have that take no
	// argument, and Actions what it may do, both sorted.
	Triggers []string `json:"triggers"`
	Actions  []Action `json:"actions"`
}

// Action is one action of a region's interactions and the field it needs:
// "to" (a screen), "state" or "target" (a region), or "" for none.
type Action struct {
	Action string `json:"action"`
	Needs  string `json:"needs"`
}

// actions are registry.Actions, sorted.
func actions() []Action {
	out := []Action{}
	for _, name := range slices.Sorted(maps.Keys(registry.Actions)) {
		a := Action{Action: name}
		if needs := registry.Actions[name]; len(needs) > 0 {
			a.Needs = needs[0]
		}
		out = append(out, a)
	}
	return out
}

// configuredFormFactors are the form factors p's platforms name, each once,
// in config order.
func configuredFormFactors(p *project.Project) []string {
	out := []string{}
	for _, pl := range p.Config.PlatformOrder {
		for _, ff := range p.Config.Platforms[pl].FormFactors {
			if !slices.Contains(out, ff) {
				out = append(out, ff)
			}
		}
	}
	return out
}

// KindInfo is one region kind for an editor's library: its group (an ID
// and a label), what it is in one sentence, and whether it holds children
// (Container) or items (Nav).
type KindInfo struct {
	Kind       string `json:"kind"`
	Group      string `json:"group"`
	GroupLabel string `json:"groupLabel"`
	Summary    string `json:"summary"`
	Container  bool   `json:"container"`
	Nav        bool   `json:"nav"`
}

// kindInfo is KindInfo for every kind, in registry.KindGroups' order.
func kindInfo() []KindInfo {
	var out []KindInfo
	for _, g := range registry.KindGroups {
		for _, k := range g.Kinds {
			out = append(out, KindInfo{
				Kind: k.Kind, Group: g.ID, GroupLabel: g.Label, Summary: k.Summary,
				Container: registry.Containers[k.Kind], Nav: registry.NavKinds[k.Kind],
			})
		}
	}
	return out
}

// DesignInfo is a linked design system as the app and the editor see it. Path
// is the design folder as written and Contract the project path of its token
// contract. Hash
// is a hex FNV-64a of the contract file's bytes, "" when it cannot be read, so
// a host can tell the contract changed. Contract is "" when it cannot be
// located (an escaping design.contract is never echoed), so consumers gate on
// Ok and read Contract only when it is true. Axes are the contract's mode axes in
// file order, none when it cannot be used. Widgets are the widget IDs the
// contract declared tokens for (airframe widget declare), sorted, none when it
// cannot be used: a widget among them can be linked (LinkWidget). Ok is false
// when lint would report design-missing, or the design path does not exist.
type DesignInfo struct {
	Path     string        `json:"path"`
	Contract string        `json:"contract"`
	Hash     string        `json:"hash"`
	Axes     []design.Axis `json:"axes"`
	Widgets  []string      `json:"widgets"`
	Ok       bool          `json:"ok"`
}

// Screen is one registered screen. Status is its status on each of
// Platforms, the configured platforms it is on in config order.
// FormFactors are those it is drawn on, and PlatformFormFactors those of
// each platform. Layout is the default region tree
// and Layouts the per-form-factor overrides. Edges are those of the
// default layout and every override, as the app map draws them. Files are its implementation files
// by platform, as written. Line is the line of its ID in screens.yaml.
type Screen struct {
	ID           string            `json:"id"`
	Title        string            `json:"title"`
	Area         string            `json:"area"`
	Purpose      string            `json:"purpose"`
	Presentation string            `json:"presentation"`
	Status       map[string]string `json:"status"`
	Platforms    []string          `json:"platforms"`
	FormFactors  []string          `json:"formFactors"`
	// States are the screen's states, as declared; the first is the one it
	// opens in, and the wireframe draws.
	States []string `json:"states"`
	// PlatformFormFactors are the form factors it is drawn on for each of Platforms.
	PlatformFormFactors map[string][]string `json:"platformFormFactors"`
	Layout              []Region            `json:"layout"`
	Layouts             map[string][]Region `json:"layouts"`
	Edges               []Edge              `json:"edges"`
	Files               map[string][]string `json:"files"`
	Line                int                 `json:"line"`
	// Properties holds authored screen metadata; absent keys remain distinguishable from defaults.
	Properties map[string]any `json:"properties"`
}

// Widget is one reusable region tree. Layout holds its root region, with
// paths below the widget, such as "layout[0].children[1]", which Edit
// takes with EditOp.Widget. Partial models retain every source root when a
// malformed definition has more than one. Tokens names the Airframe widget its style was
// declared as, or "". Base is the name of the extended base the widget
// comes from, "" for the project's own: a base widget is read-only (Edit
// refuses it with ErrBaseWidget), and its Line is in the base's
// screens.yaml. Line is the line of its ID in screens.yaml.
type Widget struct {
	ID      string   `json:"id"`
	Title   string   `json:"title"`
	Purpose string   `json:"purpose"`
	Tokens  string   `json:"tokens"`
	Story   string   `json:"story,omitempty"`
	Base    string   `json:"base"`
	Layout  []Region `json:"layout"`
	Line    int      `json:"line"`
}

// BaseInfo is the base a project extends, as Model gives it: its name,
// repository, pinned commit and folder in the repository ("" for the
// root), the vendored copy it was read from (.starboard/base/<name>, ""
// when read from git), and the digest of its files.
type BaseInfo struct {
	Name     string `json:"name"`
	Repo     string `json:"repo"`
	Commit   string `json:"commit"`
	Path     string `json:"path"`
	Vendored string `json:"vendored"`
	Digest   string `json:"digest"`
}

// Region is one node of a layout tree. Width is as written: pixels such
// as "240", a fraction such as "1/3", or "". Columns is a grid's column
// count as written, or 0 (omitted) when unset. Align, Justify, Padding and
// Gap are a container's layout and Position a freeform child's place, each
// omitted when not written. Path locates it in
// screens.yaml below the screen, such as "layout[1].item". Item and Empty
// are null unless the region is a list that has them.
//
// In lists the screen states the region shows in, as written; omitted
// when it shows in every state. On is its interactions, omitted when none,
// and Transition the token that carries its to, as written, omitted when
// unset.
//
// Style maps a paint role to the design token it reads, as written. Widget
// is set on an instance of a widget, which is drawn expanded: its Children
// and its other fields come from the widget, and Set is what it changes,
// by the widget's region names. A region inside an instance has InWidget
// set to the widget it was copied from and no node of its own in
// screens.yaml: its Path is where it is drawn, and Edit refuses it, so an
// editor shows it read-only and edits the widget instead.
type Region struct {
	Name         string               `json:"name"`
	Kind         string               `json:"kind"`
	Label        string               `json:"label"`
	To           string               `json:"to"`
	Params       map[string]string    `json:"params,omitempty"`
	Requires     string               `json:"requires"`
	Status       string               `json:"status"`
	PlatformNote string               `json:"platformNote"`
	In           []string             `json:"in,omitempty"`
	On           []Interaction        `json:"on,omitempty"`
	Transition   string               `json:"transition,omitempty"`
	Story        string               `json:"story,omitempty"`
	Width        string               `json:"width"`
	Columns      int                  `json:"columns,omitempty"`
	Align        string               `json:"align,omitempty"`
	Justify      string               `json:"justify,omitempty"`
	Padding      *int                 `json:"padding,omitempty"`
	Gap          *int                 `json:"gap,omitempty"`
	Position     *Position            `json:"position,omitempty"`
	Style        map[string]string    `json:"style"`
	Widget       string               `json:"widget"`
	InWidget     string               `json:"inWidget"`
	Set          map[string]SetFields `json:"set"`
	Children     []Region             `json:"children"`
	Item         *Region              `json:"item"`
	Empty        *EmptyState          `json:"empty"`
	Items        []NavItem            `json:"items"`
	Path         string               `json:"path"`
	Line         int                  `json:"line"`

	// ParamsSource holds YAML scalar literals for lossless editor replay; absent when unset.
	ParamsSource map[string]string `json:"paramsSource,omitempty"`

	// InstanceProperties holds authored instance values separately from the effective region.
	InstanceProperties *InstanceProperties `json:"instanceProperties,omitempty"`
}

// InstanceProperties distinguishes the fields written on an instance from
// effective values inherited from its widget definition. Empty means inherited.
type InstanceProperties struct {
	Requires     string        `json:"requires,omitempty"`
	Status       string        `json:"status,omitempty"`
	PlatformNote string        `json:"platformNote,omitempty"`
	Story        string        `json:"story,omitempty"`
	Width        string        `json:"width,omitempty"`
	Position     *Position     `json:"position,omitempty"`
	In           []string      `json:"in,omitempty"`
	On           []Interaction `json:"on,omitempty"`
}

// SetFields is what an instance changes on one region of its widget. A
// field the instance does not set is absent.
type SetFields struct {
	Label  *string           `json:"label,omitempty"`
	To     *string           `json:"to,omitempty"`
	Params map[string]string `json:"params,omitempty"`

	// ParamsSource holds YAML scalar literals for lossless editor replay; absent when unset.
	ParamsSource map[string]string `json:"paramsSource,omitempty"`
}

// Interaction is one entry of a region's or nav item's on: its trigger,
// its action (navigate when it has a to and no action), and the to, state
// and target the action takes, each omitted when not written.
type Interaction struct {
	Trigger string `json:"trigger"`
	Action  string `json:"action"`
	To      string `json:"to,omitempty"`
	State   string `json:"state,omitempty"`
	Target  string `json:"target,omitempty"`
	// Transition is the token that carries the change, as written
	// ("@token:sheet-enter"); omitted when the entry names none.
	Transition string `json:"transition,omitempty"`
	Line       int    `json:"line"`
}

// interactionsOf copies on, nil when it is empty.
func interactionsOf(on []registry.Interaction) []Interaction {
	var out []Interaction
	for _, in := range on {
		out = append(out, Interaction{Trigger: in.Trigger, Action: in.Action, To: in.To, State: in.State, Target: in.Target, Transition: in.Transition, Line: in.Line})
	}
	return out
}

// EmptyState is a list's empty state.
type EmptyState struct {
	Label string `json:"label"`
}

// NavItem is one entry of a tabs, nav or menu region.
type NavItem struct {
	Label      string            `json:"label"`
	To         string            `json:"to"`
	Params     map[string]string `json:"params,omitempty"`
	Requires   string            `json:"requires"`
	Status     string            `json:"status"`
	On         []Interaction     `json:"on,omitempty"`
	Transition string            `json:"transition,omitempty"`
	Path       string            `json:"path"`
	Line       int               `json:"line"`

	// ParamsSource holds YAML scalar literals for lossless editor replay; absent when unset.
	ParamsSource map[string]string `json:"paramsSource,omitempty"`
}

// Edge is one navigation from a screen: a to on a region or nav item.
// Region is the region holding it, or a nameless list item's nearest named
// ancestor.
type Edge struct {
	From   string `json:"from"`
	To     string `json:"to"`
	Region string `json:"region"`
	Path   string `json:"path"`
	Line   int    `json:"line"`
}

// Flow is one flow document. ID is its file's stem, the key Walkthrough
// takes; lint's flow-id-mismatch keeps the front matter id equal to it.
type Flow struct {
	ID     string `json:"id"`
	File   string `json:"file"`
	Title  string `json:"title"`
	Status string `json:"status"`
	Entry  string `json:"entry"`
	// FrontMatterID is the front matter's id, which lint keeps equal to ID.
	FrontMatterID string     `json:"frontMatterId"`
	Actors        []string   `json:"actors"`
	Platforms     []string   `json:"platforms"`
	Steps         []FlowStep `json:"steps"`
	// HasSections is false for a flow in the older format, with a Mermaid
	// diagram and a Steps heading, which migrateFlow rewrites. Its
	// Description and Path are empty.
	HasSections bool `json:"hasSections"`
	// Description is the first section, in Markdown.
	Description string `json:"description"`
	// Path is where the flow goes: its places and the moves between them.
	Path flows.Path `json:"path"`
	// Screens is every screen the flow names: its entry, then each
	// reference's (prose, steps, branches, diagram), each once, in document
	// order; the flows a screen is "used in" are those naming it here, as
	// in the CLI's catalog.
	Screens []string `json:"screens"`
}

// FlowStep is one numbered step. Screen, Region and State are its first
// reference's, or "" when it has none or names none: State is the screen
// state the reference names after ~. Branches are its sub-bullets.
// Code is the fenced blocks under it, fences included, or "".
type FlowStep struct {
	Number   int      `json:"number"`
	Text     string   `json:"text"`
	Screen   string   `json:"screen"`
	Region   string   `json:"region"`
	State    string   `json:"state"`
	Branches []string `json:"branches"`
	Code     string   `json:"code"`
	Line     int      `json:"line"`
}

// Ruling is a Gantry ruling that cites one of the project's screens.
type Ruling struct {
	ID     string           `json:"id"`
	Noun   string           `json:"noun"`
	Status string           `json:"status"`
	Cites  []RulingCitation `json:"cites"`
}

// RulingCitation is a screen a ruling cites and the regions of it the
// ruling names, never nil.
type RulingCitation struct {
	Screen  string   `json:"screen"`
	Regions []string `json:"regions"`
}

func rulingsOf(fsys fs.FS) []Ruling {
	var out []Ruling
	for _, r := range rulings.Citing(fsys) {
		cites := make([]RulingCitation, len(r.Cites))
		for i, c := range r.Cites {
			cites[i] = RulingCitation{Screen: c.Screen, Regions: nonNil(c.Regions)}
		}
		out = append(out, Ruling{ID: r.ID, Noun: r.Noun, Status: r.Status, Cites: cites})
	}
	return out
}

// Model returns f's screens and flows as far as they loaded: a registry
// that does not parse gives no screens. It returns ErrNotLoaded only when
// starboard.yaml does not parse. Malformed array entries keep placeholders so
// region and navigation paths still address their original source positions.
func Model(f Files) (ModelResult, error) {
	fsys, p, _, err := load(f)
	if err != nil {
		return ModelResult{}, err
	}
	if p == nil {
		return ModelResult{}, ErrNotLoaded
	}
	m := ModelResult{
		Screens: []Screen{}, Flows: []Flow{},
		Areas:         nonNil(slices.Clone(p.Config.Areas)),
		IDPattern:     registry.IDPattern.String(),
		RefPattern:    flows.RefPattern.String(),
		FlowIDPattern: flows.IDPattern.String(),
		FlowKeys:      slices.Clone(flows.Keys),
		Kinds:         slices.Sorted(maps.Keys(registry.Kinds)),
		Presentations: slices.Sorted(maps.Keys(registry.Presentations)),
		Widgets:       []Widget{},
		Rulings:       rulingsOf(fsys),
		StyleRoles:    slices.Sorted(maps.Keys(registry.StyleRoles)),
		KindInfo:      kindInfo(),
		Platforms:     nonNil(slices.Clone(p.Config.PlatformOrder)),
		FormFactors:   configuredFormFactors(p),
		Triggers:      slices.Sorted(maps.Keys(registry.Triggers)),
		Actions:       actions(),
	}
	for _, id := range p.Registry.AllWidgetIDs() {
		w := p.Registry.Widgets[id]
		m.Widgets = append(m.Widgets, Widget{
			ID: w.ID, Title: w.Title, Purpose: w.Purpose, Tokens: w.Tokens, Story: w.Story, Base: w.Base,
			Layout: regionsOf(w.Layout, "layout"), Line: w.Line,
		})
	}
	if b := p.Base; b != nil {
		m.Base = &BaseInfo{Name: b.Name, Repo: b.Repo, Commit: b.Commit, Path: b.Path, Vendored: b.Vendored, Digest: b.Digest}
	}
	m.Design = designInfo(p.Config.Design, fsys)
	for _, id := range p.Registry.Order {
		m.Screens = append(m.Screens, screenOf(p, p.Registry.Screens[id]))
	}
	for _, file := range p.FlowFiles {
		stem := strings.TrimSuffix(path.Base(file), ".md")
		m.Flows = append(m.Flows, flowOf(stem, file, p))
	}
	return m, nil
}

// designInfo reads the design system d links, or returns nil for none.
func designInfo(d *config.Design, fsys fs.FS) *DesignInfo {
	if d == nil {
		return nil
	}
	info := &DesignInfo{Path: d.Path, Axes: []design.Axis{}, Widgets: []string{}}
	o, hash := openDesign(fsys, *d)
	info.Contract, info.Hash = o.File, hash
	if o.Contract != nil {
		info.Axes = copyAxes(o.Contract.Axes)
		info.Widgets = declaredWidgets(o.Contract)
		info.Ok = true
	}
	return info
}

// declaredWidgets are the widget IDs c declared tokens for, sorted, never nil.
func declaredWidgets(c *design.Contract) []string {
	seen := map[string]bool{}
	for _, t := range c.Tokens {
		if t.Widget != "" {
			seen[t.Widget] = true
		}
	}
	return append([]string{}, slices.Sorted(maps.Keys(seen))...)
}

// copyAxes is a deep copy of a cached contract's axes, never nil, so a caller
// that changes what Model returns cannot change the cache.
func copyAxes(a []design.Axis) []design.Axis {
	out := make([]design.Axis, len(a))
	for i, ax := range a {
		out[i] = design.Axis{Name: ax.Name, Values: slices.Clone(ax.Values), Base: ax.Base}
	}
	return out
}

func screenOf(p *project.Project, s *registry.Screen) Screen {
	out := Screen{
		ID: s.ID, Title: s.Title, Area: s.Area, Purpose: s.Purpose, Presentation: s.Presentation,
		Status:              map[string]string{},
		Platforms:           nonNil(generate.Platforms(p, s)),
		FormFactors:         nonNil(generate.FormFactors(p, s)),
		States:              nonNil(slices.Clone(s.States)),
		PlatformFormFactors: map[string][]string{},
		Layout:              regionsOf(s.Layout, "layout"),
		Layouts:             map[string][]Region{},
		Edges:               []Edge{},
		Files:               map[string][]string{},
		Line:                s.Line,
	}
	for _, pl := range out.Platforms {
		out.PlatformFormFactors[pl] = nonNil(generate.PlatformFormFactors(p, s, pl))
	}
	out.Properties = map[string]any{}
	var status any = s.Status.All
	if len(s.Status.Per) > 0 {
		status = s.Status.Per
	}
	var comp any = s.Comp.All
	if s.Comp.Pending {
		comp = "pending"
	} else if len(s.Comp.Per) > 0 {
		comp = s.Comp.Per
		if len(s.Comp.Figma) > 0 || len(s.Comp.Penpot) > 0 {
			comp = s.Comp.Values()
		}
	}
	screenshots := map[string]string{}
	for platform, file := range s.Screenshots {
		screenshots[platform] = file
	}
	metadata := map[string]any{
		"title": s.Title, "area": s.Area, "purpose": s.Purpose, "presentation": s.Presentation,
		"status": status, "platforms": nonNil(s.Platforms), "platformNote": s.PlatformNote,
		"states": nonNil(s.States), "formFactors": nonNil(s.FormFactors), "screenshots": screenshots, "comp": comp,
		"fidelity": s.Fidelity, "fidelityNote": s.FidelityNote,
	}
	for key, value := range metadata {
		if _, authored := s.FieldLines[key]; authored {
			out.Properties[key] = value
		}
	}
	for pl, paths := range s.Files {
		out.Files[pl] = nonNil(paths)
	}
	if _, authored := s.FieldLines["files"]; authored {
		out.Properties["files"] = out.Files
	}
	for _, pl := range out.Platforms {
		out.Status[pl] = s.Status.For(pl)
	}
	for ff, tree := range s.Layouts {
		out.Layouts[ff] = regionsOf(tree, "layouts."+ff)
	}
	for _, e := range registry.AllEdges(s) {
		out.Edges = append(out.Edges, Edge{From: e.From, To: e.To, Region: e.Region, Path: e.Path, Line: e.Line})
	}
	return out
}

func nonNil(s []string) []string {
	if s == nil {
		return []string{}
	}
	return s
}

// regionsOf converts a tree whose path is root, with the paths
// registry.WalkFrom gives.
func regionsOf(rs []*registry.Region, root string) []Region {
	out := make([]Region, 0, len(rs))
	for i, r := range rs {
		out = append(out, regionOf(r, fmt.Sprintf("%s[%d]", root, i)))
	}
	return out
}

func regionOf(r *registry.Region, at string) Region {
	out := Region{
		Name: r.Name, Kind: r.Kind, Label: r.Label, To: r.To, Params: r.Params, ParamsSource: r.ParamsSource, Requires: r.Requires, Status: r.Status,
		PlatformNote: r.PlatformNote, In: r.In, On: interactionsOf(r.On), Transition: r.Transition, Story: r.Story, Width: widthOf(r.Width), Columns: r.Columns,
		Align: r.Layout.Align, Justify: r.Layout.Justify, Padding: r.Layout.Padding, Gap: r.Layout.Gap,
		Style: styleOf(r.Style), Widget: r.Widget, InWidget: r.InWidget, Set: setOf(r.Set),
		Children: regionsOf(r.Children, at+".children"),
		Items:    make([]NavItem, 0, len(r.Items)),
		Path:     at, Line: r.Line,
	}
	out.Position = positionOf(r.Position)
	if instance := r.AuthoredInstanceProperties(); instance != nil {
		out.InstanceProperties = &InstanceProperties{
			Requires: instance.Requires, Status: instance.Status, PlatformNote: instance.PlatformNote, Story: instance.Story,
			Width: widthOf(instance.Width), Position: positionOf(instance.Position),
			In: instance.In, On: interactionsOf(instance.On),
		}
	}
	if r.Item != nil {
		item := regionOf(r.Item, at+".item")
		out.Item = &item
	}
	if r.Empty != nil {
		out.Empty = &EmptyState{Label: r.Empty.Label}
	}
	for i, it := range r.Items {
		out.Items = append(out.Items, NavItem{
			Label: it.Label, To: it.To, Params: it.Params, ParamsSource: it.ParamsSource, Requires: it.Requires, Status: it.Status,
			On: interactionsOf(it.On), Transition: it.Transition, Path: fmt.Sprintf("%s.items[%d]", at, i), Line: it.Line,
		})
	}
	return out
}

func positionOf(position *registry.Position) *Position {
	if position == nil {
		return nil
	}
	return &Position{X: position.X, Y: position.Y, Width: position.Width, Height: position.Height}
}

// styleOf copies a region's style, never nil.
func styleOf(st map[string]string) map[string]string {
	out := map[string]string{}
	maps.Copy(out, st)
	return out
}

// setOf converts an instance's set, never nil.
func setOf(set map[string]registry.WidgetSet) map[string]SetFields {
	out := map[string]SetFields{}
	for name, ws := range set {
		var f SetFields
		if ws.HasLabel {
			f.Label = &ws.Label
		}
		if ws.HasTo {
			f.To = &ws.To
		}
		f.Params = ws.Params
		f.ParamsSource = ws.ParamsSource
		out[name] = f
	}
	return out
}

// Position is where a child of a freeform sits, in pixels: X and Y, and
// its Width and Height, 0 (omitted) when not written.
type Position struct {
	X      int `json:"x"`
	Y      int `json:"y"`
	Width  int `json:"width,omitempty"`
	Height int `json:"height,omitempty"`
}

// widthOf writes w as screens.yaml does.
func widthOf(w registry.Width) string {
	switch {
	case w.Px > 0:
		return strconv.Itoa(w.Px)
	case w.Den > 0:
		return fmt.Sprintf("%d/%d", w.Num, w.Den)
	}
	return ""
}

func flowOf(stem, file string, p *project.Project) Flow {
	fl := p.Flows[stem]
	out := Flow{
		ID: stem, File: file, Title: fl.Title, Status: fl.Status, Entry: fl.Entry, FrontMatterID: fl.ID,
		Actors: nonNil(slices.Clone(fl.Actors)), Platforms: nonNil(slices.Clone(fl.Platforms)), Steps: []FlowStep{},
		Screens: fl.Screens(), HasSections: fl.HasSections, Description: fl.Description,
		Path: fl.Path,
	}
	for _, st := range fl.Steps {
		step := FlowStep{Number: st.Number, Text: st.Text, Branches: nonNil(st.Branches), Code: st.Code, Line: st.Line}
		if st.Ref != nil {
			step.Screen, step.Region, step.State = st.Ref.Screen, st.Ref.Region, st.Ref.State
		}
		out.Steps = append(out.Steps, step)
	}
	return out
}
