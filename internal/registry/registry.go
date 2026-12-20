// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Package registry parses screens.yaml, the screen registry, into a model of
// screens and their layout trees, and walks those trees for regions and
// edges.
package registry

import (
	"maps"
	"regexp"
	"slices"
	"strings"
)

// FileName is the registry's name; diagnostics from Parse carry it.
const FileName = "screens.yaml"

// The status values a screen, region or nav item may have.
const (
	Shipped  = "shipped"
	Proposed = "proposed"
)

// Status is a screen's status: one value for every platform (All), or one
// per platform (Per).
type Status struct {
	All string
	Per map[string]string
}

// For returns the status on platform: Per[platform], else All, else shipped.
func (s Status) For(platform string) string {
	if v, ok := s.Per[platform]; ok {
		return v
	}
	if s.All != "" {
		return s.All
	}
	return Shipped
}

// The fidelity values a screen with a comp may have: how the build compares
// with the comp, as last judged.
const (
	Matched = "matched"
	Drifted = "drifted"
	Waived  = "waived"
)

// Comp is a screen's design comp: one path for every form factor (All), or
// one per form factor (Per). Paths are exact, repo-relative, and name an
// image or an HTML board. Pending is comp: pending, a comp that is still to
// be made, such as a new screen's before starboard capture --comps runs: it
// has no paths.
type Comp struct {
	// Provider maps retain source metadata; Per also contains each source's committed file.
	Figma   map[string]FigmaComp
	Penpot  map[string]PenpotComp
	All     string
	Per     map[string]string
	Pending bool
}

// CompPending is the comp value that marks a screen's comp as still to be made.
const CompPending = "pending"

// IsZero reports whether the screen names no comp, not even a pending one.
func (c Comp) IsZero() bool { return c.All == "" && len(c.Per) == 0 && !c.Pending }

// Paths returns each comp path with its key: "" for All, else the form
// factor, sorted by key.
func (c Comp) Paths() [][2]string {
	var out [][2]string
	if c.All != "" {
		out = append(out, [2]string{"", c.All})
	}
	for _, ff := range slices.Sorted(maps.Keys(c.Per)) {
		out = append(out, [2]string{ff, c.Per[ff]})
	}
	return out
}

// NavItem is one entry of a tabs, nav or menu region's items.
type NavItem struct {
	Label, To, Requires, Status string
	Transition                  string
	On                          []Interaction
	Params                      map[string]string
	ParamsSource                map[string]string
	Line                        int
}

// Empty is a list's empty state.
type Empty struct{ Label string }

// Width is a region's width within a row: Px pixels, or the fraction
// Num/Den. It is the zero value when unset.
type Width struct{ Px, Num, Den int }

// Region is one node of a layout tree. Children is set only on containers,
// Item and Empty only on lists, Items only on navigation kinds, Columns
// (0 when unset) only on a grid, Layout only on containers, and Position
// only on a child of a freeform.
//
// Style maps a style role (StyleRoles) to the design token that paints this
// region and its children in place of the project's role token.
//
// In lists the screen states the region shows in; nil shows it in every
// state. A widget's own regions have none: an instance says where it shows.
// On is what happens when a person acts on it besides following its to,
// and Transition the token that carries following its to, as written
// ("@token:checkout-push"), or "".
//
// A region written with widget is an instance of that widget. Parse expands
// it: the instance takes the widget's root region's kind, fields and
// subtree, keeps its own name, width, status, requires and platformNote
// when written, and applies Set. Widget stays set on the instance's root.
// Each region inside an expanded instance is renamed instance/inner and has
// InWidget set to the widget's ID; it has no node of its own in
// screens.yaml, so an editor treats it as read-only. Set is the instance's
// set as written, by inner region name. Expanded is true on an instance
// Parse expanded; one of an unknown or cyclic widget stays as written.
type Region struct {
	Name, Kind, Label, To, Requires, Status, PlatformNote string
	Transition                                            string
	Story                                                 string
	Width                                                 Width
	Columns                                               int
	In                                                    []string
	On                                                    []Interaction
	Layout                                                Layout
	Position                                              *Position
	Style                                                 map[string]string
	Params                                                map[string]string
	ParamsSource                                          map[string]string
	Widget, InWidget                                      string
	Set                                                   map[string]WidgetSet
	Expanded                                              bool
	authoredInstance                                      *InstanceProperties
	Children                                              []*Region
	Item                                                  *Region
	Empty                                                 *Empty
	Items                                                 []NavItem
	Line                                                  int
}

// InstanceProperties holds the fields an instance explicitly sets outside its
// named region overrides. The expanded region continues to carry effective values.
type InstanceProperties struct {
	Requires, Status, PlatformNote string
	Story                          string
	Width                          Width
	Position                       *Position
	In                             []string
	On                             []Interaction
}

// AuthoredInstanceProperties returns the instance's original properties for
// source editing and copying, or nil for a regular region. Treat the result as
// read-only; definition interactions and values must not become local overrides.
func (r *Region) AuthoredInstanceProperties() *InstanceProperties {
	if r.Widget == "" {
		return nil
	}
	if r.authoredInstance != nil {
		return r.authoredInstance
	}
	position := r.Position
	if position != nil {
		copiedPosition := *position
		position = &copiedPosition
	}
	return &InstanceProperties{
		Requires: r.Requires, Status: r.Status, PlatformNote: r.PlatformNote, Story: r.Story,
		Width: r.Width, Position: position, In: slices.Clone(r.In), On: slices.Clone(r.On),
	}
}

// Layout is how a container lays out its children, each part only when
// written: Align across its axis (start, center, end or stretch), Justify
// along it (start, center, end or space-between), and Padding and Gap in
// pixels in place of the style's. Its zero value is the default layout.
type Layout struct {
	Align, Justify string
	Padding, Gap   *int
}

// IsZero reports whether no part of the layout is written.
func (l Layout) IsZero() bool {
	return l.Align == "" && l.Justify == "" && l.Padding == nil && l.Gap == nil
}

// Position is where a child of a freeform sits: X and Y from the freeform's
// top left inside its caption, and its Width and Height, 0 when unset.
type Position struct{ X, Y, Width, Height int }

// The values a container's align and justify may take.
var (
	Aligns   = map[string]bool{"start": true, "center": true, "end": true, "stretch": true}
	Justifys = map[string]bool{"start": true, "center": true, "end": true, "space-between": true}
)

// Aligned are the containers whose children align and justify apply to:
// those that lay them out in one stack, one row, or lines that wrap.
var Aligned = map[string]bool{
	"column": true, "section": true, "card": true, "sidebar": true, "disclosure": true, "popover": true,
	"row": true, "bar": true, "footer": true, "wrap": true,
}

// WidgetSet is what an instance changes on one region of its widget: its
// label, its to link and the params the link opens with, each only when
// written (HasLabel, HasTo, Params non-nil). Params replace the widget
// region's params as a whole.
type WidgetSet struct {
	Label, To       string
	HasLabel, HasTo bool
	Params          map[string]string
	ParamsSource    map[string]string
}

// StyleRoles are the keys a region's style may set: the design roles that
// paint a wireframe. The roles that size it (spacing and text-size) are left
// out, so a styled region is laid out exactly as an unstyled one.
var StyleRoles = map[string]bool{
	"surface": true, "text": true, "border": true, "accent": true, "radius": true, "font": true,
}

// Widget is one reusable region tree, defined under widgets in
// screens.yaml. Layout holds exactly one root region (Parse reports any
// other count as schema-invalid and keeps the first). Line is the line of
// its ID; Tokens names the Airframe widget its style tokens were declared
// as, when it has been. Base is the name of the extended base the widget
// comes from (ParseWith), "" for the project's own: a base widget is
// read-only, and its Line is in the base's screens.yaml.
type Widget struct {
	ID, Title, Purpose, Tokens string
	Story                      string
	Base                       string
	Layout                     []*Region
	Line                       int
}

// Root returns the widget's root region, or nil when it has none.
func (w *Widget) Root() *Region {
	if len(w.Layout) == 0 {
		return nil
	}
	return w.Layout[0]
}

// Screen is one registered screen. Files and Screenshots are keyed by
// platform, Layouts by form factor. States are the states the screen can be
// in, in file order: the first is the one it opens in. Line is the line of the screen's ID;
// FieldLines holds the line of each field written, keyed by its name.
type Screen struct {
	ID, Title, Area, Purpose, Presentation, PlatformNote string
	Status                                               Status
	Platforms                                            []string
	FormFactors                                          []string
	States                                               []string
	Files                                                map[string][]string
	Screenshots                                          map[string]string
	Comp                                                 Comp
	Fidelity, FidelityNote                               string
	Layout                                               []*Region
	Layouts                                              map[string][]*Region
	Line                                                 int
	FieldLines                                           map[string]int
}

// FieldLine is the line of the field named, or the screen's own line when
// the field is not written.
func (s *Screen) FieldLine(field string) int {
	if n, ok := s.FieldLines[field]; ok {
		return n
	}
	return s.Line
}

// LayoutFor returns the layout for formFactor: its override if there is
// one, else the default layout.
func (s *Screen) LayoutFor(formFactor string) []*Region {
	if l, ok := s.Layouts[formFactor]; ok {
		return l
	}
	return s.Layout
}

// LayoutPath returns the path of the tree LayoutFor gives for formFactor:
// "layouts.<formFactor>" for an override, else "layout".
func (s *Screen) LayoutPath(formFactor string) string {
	if _, ok := s.Layouts[formFactor]; ok {
		return "layouts." + formFactor
	}
	return "layout"
}

// Unmapped is a screen-pattern file deliberately left out of the registry.
type Unmapped struct {
	Path, Reason string
	Line         int
}

// Registry is a parsed screens.yaml. Order is the screen IDs in file order.
type Registry struct {
	Screens  map[string]*Screen
	Order    []string
	Unmapped []Unmapped
	// Widgets are the reusable region trees, by ID, the base's included;
	// WidgetOrder is the IDs of the project's own, in file order, and
	// BaseWidgetOrder those of the base's that the project uses as they
	// are (not overridden), in the base's file order.
	Widgets         map[string]*Widget
	WidgetOrder     []string
	BaseWidgetOrder []string
}

// AllWidgetIDs is every widget's ID: the project's own in file order, then
// the base's.
func (r *Registry) AllWidgetIDs() []string {
	return append(slices.Clone(r.WidgetOrder), r.BaseWidgetOrder...)
}

// WidgetPattern is the form of a widget ID: one kebab-case word.
var WidgetPattern = regexp.MustCompile(`^[a-z][a-z0-9-]*$`)

// StatePattern is the form of a screen state's name: one kebab-case word,
// as a flow's @screen~state reference spells it.
var StatePattern = WidgetPattern

// ShowsIn reports whether r shows when its screen is in state: always when
// r lists no states, or when state is "" (no state chosen).
func (r *Region) ShowsIn(state string) bool {
	return state == "" || len(r.In) == 0 || slices.Contains(r.In, state)
}

// InitialState is the state the screen opens in, its first, or "" when it
// declares none.
func (s *Screen) InitialState() string {
	if len(s.States) == 0 {
		return ""
	}
	return s.States[0]
}

// Containers are the kinds that may hold children.
var Containers = map[string]bool{
	"column": true, "row": true, "section": true, "bar": true, "footer": true,
	"card": true, "grid": true, "wrap": true, "split": true, "sidebar": true,
	"scroll": true, "carousel": true, "overlay": true, "tab-group": true,
	"accordion": true, "disclosure": true, "popover": true, "freeform": true,
}

// NavKinds are the navigation kinds, the ones that may hold items.
var NavKinds = map[string]bool{"tabs": true, "nav": true, "menu": true}

// DefaultColumns is a grid's column count when it does not set columns, and
// MaxColumns the most it may set.
const (
	DefaultColumns = 2
	MaxColumns     = 12
)

// Kinds is every region kind the renderer knows.
var Kinds = map[string]bool{
	"column": true, "row": true, "section": true, "bar": true, "footer": true,
	"grid": true, "wrap": true, "split": true, "sidebar": true,
	"scroll": true, "carousel": true, "overlay": true,
	"tab-group": true, "accordion": true, "disclosure": true, "popover": true,
	"freeform": true, "spacer": true, "divider": true,
	"tabs": true, "nav": true, "menu": true,
	"header": true, "text": true, "list": true, "card": true, "media": true,
	"map": true, "banner": true, "form": true, "field": true,
	"action": true, "primary-action": true,
}

// MaxPixels is the most a padding, gap or position may be.
const MaxPixels = 10000

// ContainerNames is Containers' kinds, sorted and joined for a message:
// "accordion, bar, card, … and wrap".
func ContainerNames() string { return joinNames(Containers) }

// joinNames is set's keys, sorted and joined for a message: "a, b and c".
func joinNames(set map[string]bool) string { return join(set, " and ") }

// joinChoices is set's keys as choices: "a, b or c".
func joinChoices(set map[string]bool) string { return join(set, " or ") }

func join(set map[string]bool, last string) string {
	all := slices.Sorted(maps.Keys(set))
	return strings.Join(all[:len(all)-1], ", ") + last + all[len(all)-1]
}

// Presentations are the ways a screen may be presented.
var Presentations = map[string]bool{
	"root": true, "push": true, "tab": true, "sheet": true,
	"dialog": true, "window": true, "route": true,
}

// IDPattern is the form of a screen ID: two or more dot-separated segments.
var IDPattern = regexp.MustCompile(`^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+$`)

// RegionPattern is the form of a region name.
var RegionPattern = regexp.MustCompile(`^[a-z][a-z0-9-]*$`)
