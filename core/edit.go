// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package core

import (
	"errors"
	"fmt"
	"io/fs"
	"maps"
	"math"
	"path"
	"slices"
	"strconv"
	"strings"

	"go.yaml.in/yaml/v3"

	"github.com/c65llc/starboard/internal/config"
	"github.com/c65llc/starboard/internal/diag"
	"github.com/c65llc/starboard/internal/flows"
	"github.com/c65llc/starboard/internal/format"
	"github.com/c65llc/starboard/internal/generate"
	"github.com/c65llc/starboard/internal/project"
	"github.com/c65llc/starboard/internal/registry"
	"github.com/c65llc/starboard/internal/yamlx"
)

// The errors Edit returns besides those every function does.
var (
	// ErrUnknownOp: an EditOp's Op is not one Edit knows.
	ErrUnknownOp = errors.New("unknown edit op")
	// ErrBadPath: an EditOp's Path does not name a region of the screen.
	ErrBadPath = errors.New("invalid region path")
	// ErrBadEdit: an EditOp's Key, Value or Index cannot be applied.
	ErrBadEdit = errors.New("invalid edit")
	// ErrBaseWidget: an EditOp changes, removes or redefines a widget of
	// the base the project extends, which is read-only.
	ErrBaseWidget = errors.New("the widget belongs to the extended base, which this project cannot edit")
)

// EditOp is one change to a project. Op says which:
//
//   - set: sets Key to Value on the screen Screen (Path "") or on the
//     region or nav item at Path. Key may be dotted, such as status.web or
//     layouts.tablet; missing mappings on the way are created. A null Value
//     removes the key.
//   - addScreen: Value is a mapping holding the new screen's id and its
//     fields, such as title, area and presentation.
//   - removeScreen: removes Screen.
//   - renameScreen: gives Screen the ID To, and follows it in every link
//     (to:) of the registry, every reference in a flow's body and every
//     flow's entry. Files outside the content root that name the screen,
//     such as another tool's records, are not Edit's to change.
//   - insertRegion: inserts the region mapping Value at Index among Path's
//     children: the top-level layout when Path is "", a layout override's
//     top level for layouts.<formFactor>, else the children of the region
//     at Path.
//   - removeRegion: removes the region or nav item at Path, including a malformed
//     final array entry so invalid source can be repaired without moving neighbors.
//   - moveRegion: moves the region or nav item at Path to Index within the
//     same list.
//   - moveRegionTo: moves the region at Path into the list To names, at
//     Index, counted with the region already taken out. To follows
//     insertRegion's Path: "" is the top-level layout, layouts.<formFactor>
//     a layout override's top level, else the children of the region at To,
//     which must be a container. The region stays within one layout, and
//     cannot move into itself.
//   - renameRegion: gives the region at Path the name To. The same region in
//     the screen's other layouts, the screen's interactions that target it,
//     and the @screen#region references in the flows follow it. A name the
//     screen already uses is refused.
//   - setFlowMeta: sets Key in the front matter of the flow Flow, a flow
//     file's stem as Model gives it; a null Value removes it.
//   - writeFlowBody: Value is the flow's new body, everything after the
//     front matter, which is kept.
//   - setFlowDescription: Value is the flow's new description, in Markdown.
//   - setFlowPath: Value is where the flow goes, as Model gives a flow's
//     Path.
//   - setFlowSteps: Value is the flow's steps, a list of mappings with text
//     and branches. A step that has not changed keeps its lines.
//   - migrateFlow: rewrites a flow in the older format, with a Mermaid
//     diagram and a Steps heading, as sections. The three ops above need a
//     flow that has them.
//   - addWidget: Value is a mapping holding the new widget's id and its
//     fields: title, purpose and a layout of one region.
//   - removeWidget: removes the widget Widget. Its instances become
//     widget-unknown findings until they are removed or the widget is back.
//   - addFlow: creates <content>/flows/<Flow>.md, Flow being a new flow ID
//     (flows.IDPattern), with front matter id: Flow plus Value's keys (a
//     mapping holding at least a title; only flow front matter keys) and a
//     path that starts at its entry, if it has one.
//   - removeFlow: removes the flow Flow: its file is named in
//     EditResult.Removed, for the host to delete.
//   - generate: writes the generated pages the edited sources make stale
//     and names the ones they no longer make in EditResult.Removed; a
//     page already obsolete before the edit is Fix's to remove. It runs
//     after every other op, wherever it is in the list. A project that does
//     not load clean generates nothing: its lint findings say why.
//
// Path is a region path as Model gives it: layout[2].children[0],
// layout[1].item, layout[3].items[0] or layouts.tablet[0].
//
// Widget, when set, points set, insertRegion, removeRegion, moveRegion and
// moveRegionTo at that widget instead of a screen: Path is then a path in
// the widget's layout, as Model's Widgets give it, and Screen is ignored.
// A region inside an instance has no node of its own, so its path is
// refused (ErrBadPath); edit its widget instead.
type EditOp struct {
	Op     string `json:"op"`
	Screen string `json:"screen"`
	Path   string `json:"path"`
	Key    string `json:"key"`
	Value  any    `json:"value"`
	Index  int    `json:"index"`
	To     string `json:"to"`
	Flow   string `json:"flow"`
	Widget string `json:"widget"`

	// ValueSource supplies one YAML value for set or insertRegion without JSON numeric coercion.
	// It is mutually exclusive with a non-null Value; source null removes a set key.
	ValueSource *string `json:"valueSource,omitempty"`
}

// EditResult is an edit's outcome: the files it changed, in canonical
// form; the files it removes, sorted (a removed flow, and the generated
// files a generate op found obsolete); and the lint findings of the edited
// project with those removed, not strict.
type EditResult struct {
	Files       map[string]string `json:"files"`
	Removed     []string          `json:"removed,omitempty"`
	Diagnostics []diag.Diagnostic `json:"diagnostics"`
}

// Edit applies ops to f in order and returns the files they change,
// formatted, and the lint of the result. Each op changes only the nodes it
// targets, so comments elsewhere stay; a removed node's own comments go
// with it. Edit is atomic: on any error it returns the error and an empty
// EditResult, and f is never changed. It returns ErrNotLoaded when
// starboard.yaml, or a file an op edits, does not parse.
func Edit(f Files, ops []EditOp) (EditResult, error) {
	_, p, _, err := load(f)
	if err != nil {
		return EditResult{}, err
	}
	if p == nil {
		return EditResult{}, ErrNotLoaded
	}
	content := path.Clean(p.Config.Content)
	if !fs.ValidPath(content) || strings.Contains(content, `\`) {
		return EditResult{}, fmt.Errorf("%w: content %s is outside the project", ErrNotLoaded, p.Config.Content)
	}
	e := &editor{
		base:    baseWidgets(p),
		extends: p.Config.Extends,
		content: content,
		regName: path.Join(content, registry.FileName),
		flows:   map[string]string{},
		docs:    map[string]*flowDoc{},
	}
	e.regSrc = f[e.regName]
	for _, file := range p.FlowFiles {
		e.flows[strings.TrimSuffix(path.Base(file), ".md")] = file
	}
	for i, op := range ops {
		if err := e.apply(op, f); err != nil {
			return EditResult{}, fmt.Errorf("op %d (%s): %w", i, op.Op, err)
		}
	}
	changed, err := e.output(p.Config.Areas)
	if err != nil {
		return EditResult{}, err
	}
	for name, data := range changed {
		if f[name] == data {
			delete(changed, name)
		}
	}
	next := maps.Clone(f)
	maps.Copy(next, changed)
	for _, name := range e.removed {
		delete(next, name)
	}
	removed := e.removed
	if e.generate {
		pages, obsolete := stalePages(next)
		if len(obsolete) > 0 {
			// One obsolete before the edit is not the edit's to remove: a host
			// may refuse to delete it, and that would lose the edit.
			_, before := stalePages(f)
			obsolete = slices.DeleteFunc(obsolete, func(name string) bool { return slices.Contains(before, name) })
		}
		maps.Copy(changed, pages)
		maps.Copy(next, pages)
		for _, name := range obsolete {
			delete(next, name)
		}
		removed = append(removed, obsolete...)
	}
	slices.Sort(removed)
	res, _ := Lint(next, false) // Lint fails only as load does, and load passed
	return EditResult{Files: changed, Removed: removed, Diagnostics: res.Diagnostics}, nil
}

// stalePages is what generate would change in f: the pages to write, and
// the sorted obsolete ones to remove. Both are empty when f does not load
// clean, as nothing can be generated from it.
func stalePages(f Files) (write map[string]string, remove []string) {
	write = map[string]string{}
	_, p, err := loadClean(f)
	if err != nil {
		return write, nil
	}
	want := generate.All(p)
	changes, _ := generate.Diff(p, want) // reading the MemFS f was loaded into cannot fail
	for _, ch := range changes {
		if ch.Kind == generate.Extra {
			remove = append(remove, ch.Path)
		} else {
			write[ch.Path] = string(want[ch.Path])
		}
	}
	return write, remove
}

// editor holds the decoded files ops have touched.
type editor struct {
	base    map[string]string // the base's widgets, by ID, to its name
	extends *config.Extends   // nil when the project extends no base
	content string
	regName string
	regSrc  string
	reg     *yaml.Node // the registry's document node, once decoded
	flows   map[string]string
	docs    map[string]*flowDoc // by stem, once decoded

	removed  []string // the files of removed flows
	generate bool     // a generate op asked for the generated pages too
}

// baseWidgets is the ID of every widget p takes from its base, as it is,
// to the base's name.
func baseWidgets(p *project.Project) map[string]string {
	out := map[string]string{}
	for id, w := range p.Registry.Widgets {
		if w.Base != "" {
			out[id] = w.Base
		}
	}
	return out
}

// overridden reports whether starboard.yaml redefines the base widget id
// on purpose (extends.overrides).
func (e *editor) overridden(id string) bool {
	return e.extends != nil && e.extends.Overridden(id)
}

// flowDoc is a flow split at its front matter. fm is nil while the front
// matter is untouched; raw keeps its text.
type flowDoc struct {
	hasFM bool
	raw   string
	fm    *yaml.Node
	body  string
}

var opNames = []string{"addFlow", "addScreen", "addWidget", "generate", "insertRegion", "migrateFlow", "moveRegion", "moveRegionTo", "removeFlow", "removeRegion", "removeScreen", "removeWidget", "renameRegion", "renameScreen", "set", "setFlowDescription", "setFlowMeta", "setFlowPath", "setFlowSteps", "writeFlowBody"}

// sourceValue is parsed only through the safe source-edit boundary.
type sourceValue struct{ node *yaml.Node }

func (e *editor) apply(op EditOp, f Files) error {
	if op.ValueSource != nil {
		if op.Op != "set" && op.Op != "insertRegion" {
			return fmt.Errorf("%w: valueSource applies only to set or insertRegion; choose one of those operations and retry", ErrBadEdit)
		}
		if op.Value != nil {
			return fmt.Errorf("%w: value and valueSource cannot both be supplied; choose one value representation and retry", ErrBadEdit)
		}
		n, ds := yamlx.Decode([]byte(*op.ValueSource), "valueSource")
		if len(ds) > 0 {
			return fmt.Errorf("%w: %s; fix valueSource and retry", ErrBadEdit, ds[0].Message)
		}
		if n.Kind == 0 || (yamlx.IsNull(n) && n.Value == "" && n.Style&yaml.TaggedStyle == 0) {
			return fmt.Errorf("%w: valueSource is empty; supply one YAML value and retry", ErrBadEdit)
		}
		if yamlx.IsNull(n) {
			op.Value = nil
		} else {
			op.Value = sourceValue{node: n}
		}
	}
	if name, ok := e.base[op.Widget]; ok && op.Widget != "" && op.Op != "addWidget" {
		return fmt.Errorf("%w: widget %s is base %q's; change it in the base's repository, then run starboard extends update", ErrBaseWidget, op.Widget, name)
	}
	switch op.Op {
	case "generate":
		e.generate = true
		return nil
	case "setFlowMeta", "writeFlowBody":
		d, err := e.flow(op.Flow, f)
		if err != nil {
			return err
		}
		if op.Op == "writeFlowBody" {
			body, ok := op.Value.(string)
			if !ok {
				return fmt.Errorf("%w: a flow body must be a string", ErrBadEdit)
			}
			d.body = body
			return nil
		}
		if err := d.decode(op.Flow); err != nil {
			return err
		}
		return setKey(d.fm.Content[0], op.Key, op.Value)
	case "migrateFlow", "setFlowDescription", "setFlowPath", "setFlowSteps":
		d, err := e.flow(op.Flow, f)
		if err != nil {
			return err
		}
		return d.section(op)
	case "addScreen":
		return e.addScreen(op.Value)
	case "renameScreen":
		return e.renameScreen(op.Screen, op.To, f)
	case "renameRegion":
		return e.renameRegion(op.Screen, op.Path, op.To, f)
	case "addFlow":
		return e.addFlow(op.Flow, op.Value, f)
	case "removeFlow":
		if _, err := e.flow(op.Flow, f); err != nil {
			return err
		}
		e.removed = append(e.removed, e.flows[op.Flow])
		delete(e.flows, op.Flow)
		delete(e.docs, op.Flow)
		return nil
	case "addWidget":
		return e.addWidget(op.Value)
	case "removeWidget":
		widgets, i, err := e.widget(op.Widget)
		if err != nil {
			return err
		}
		widgets.Content = slices.Delete(widgets.Content, i, i+2)
		return nil
	case "set", "insertRegion", "removeRegion", "moveRegion", "moveRegionTo":
		if op.Widget == "" {
			break
		}
		widgets, i, err := e.widget(op.Widget)
		if err != nil {
			return err
		}
		if widgets.Content[i+1].Kind != yaml.MappingNode {
			return fmt.Errorf("%w: widget %s is not a mapping", ErrBadEdit, op.Widget)
		}
		op.Screen = "widget " + op.Widget
		return regionOp(op, widgets.Content[i+1])
	}
	switch op.Op {
	case "set", "removeScreen", "insertRegion", "removeRegion", "moveRegion", "moveRegionTo":
		screens, err := e.screens()
		if err != nil {
			return err
		}
		i := pairIndex(screens, op.Screen)
		switch {
		case i < 0:
			return unknown(ErrUnknownScreen, op.Screen, mapKeys(screens))
		case op.Op == "removeScreen":
			screens.Content = slices.Delete(screens.Content, i, i+2)
			return nil
		case screens.Content[i+1].Kind != yaml.MappingNode:
			return fmt.Errorf("%w: screen %s is not a mapping", ErrBadEdit, op.Screen)
		}
		return regionOp(op, screens.Content[i+1])
	}
	return unknown(ErrUnknownOp, op.Op, opNames)
}

// regionOp applies a set, insertRegion, removeRegion or moveRegion to
// screen.
func regionOp(op EditOp, screen *yaml.Node) error {
	if op.Op == "insertRegion" {
		return insertRegion(screen, op)
	}
	if op.Op == "moveRegionTo" {
		return moveRegionTo(screen, op)
	}
	if op.Op == "set" && op.Path == "" {
		return setKey(screen, op.Key, op.Value)
	}
	t, err := resolvePath(screen, op.Screen, op.Path, op.Op == "removeRegion")
	if err != nil {
		return err
	}
	switch {
	case op.Op == "set" && (t.kind == regionKind || t.kind == navItemKind):
		if err := instanceKey(t.node, op); err != nil {
			return err
		}
		if op.Key == "to" && op.Value == nil {
			// params say what the link opens its screen with; without the
			// link they are invalid, so clearing to clears them too.
			if err := setKey(t.node, "params", nil); err != nil {
				return err
			}
		}
		return setKey(t.node, op.Key, op.Value)
	case op.Op != "set" && t.parent != nil:
		if op.Op == "removeRegion" {
			t.parent.Content = slices.Delete(t.parent.Content, t.index, t.index+1)
			return nil
		}
		if err := inRange(op.Index, len(t.parent.Content)-1); err != nil {
			return err
		}
		t.parent.Content = slices.Insert(slices.Delete(t.parent.Content, t.index, t.index+1), op.Index, t.node)
		return nil
	}
	return fmt.Errorf("%w: %s: %s is not a region the op applies to", ErrBadPath, op.Path, op.Op)
}

// instanceKey refuses to write a key an instance may not have, such as
// label or kind, onto region, an instance of a widget: its shape is the
// widget's, and set changes its regions' labels and links. Removing such
// a key (a null value) is allowed, as it only repairs the file.
func instanceKey(region *yaml.Node, op EditOp) error {
	w := lookup(region, "widget")
	if w == nil || w.Kind != yaml.ScalarNode || op.Value == nil {
		return nil
	}
	key, _, _ := strings.Cut(op.Key, ".")
	if registry.InstanceKeys[key] {
		return nil
	}
	return fmt.Errorf("%w: %s: the region is an instance of widget %s, which has no %s of its own; change a label or link with set.<region>, or edit widget %s",
		ErrBadEdit, op.Path, w.Value, key, w.Value)
}

// notInstance refuses to put a region into region, the region at path,
// when it is an instance of a widget: its regions are the widget's.
func notInstance(region *yaml.Node, path string) error {
	if w := lookup(region, "widget"); w != nil && w.Kind == yaml.ScalarNode {
		return fmt.Errorf("%w: %s: the region is an instance of widget %s, whose regions are the widget's; add the region to widget %s instead",
			ErrBadEdit, path, w.Value, w.Value)
	}
	return nil
}

// moveRegionTo moves the region at op.Path into the list op.To names. It
// finds the destination list before it removes the region, as removing
// can shift an index in To's own path.
func moveRegionTo(screen *yaml.Node, op EditOp) error {
	t, err := resolve(screen, op.Screen, op.Path)
	if err != nil {
		return err
	}
	if t.kind != regionKind || t.parent == nil {
		return fmt.Errorf("%w: %s: only a region in a layout or a region's children moves", ErrBadPath, op.Path)
	}
	dest, err := moveDestination(screen, op)
	if err != nil {
		return err
	}
	n := len(dest.Content)
	if dest == t.parent {
		n--
	}
	if err := inRange(op.Index, n); err != nil {
		return err
	}
	t.parent.Content = slices.Delete(t.parent.Content, t.index, t.index+1)
	dest.Content = slices.Insert(dest.Content, op.Index, t.node)
	return nil
}

// moveDestination is the list op.To names, created when a container has no
// children yet, after it checks the region at op.Path may move there.
func moveDestination(screen *yaml.Node, op EditOp) (*yaml.Node, error) {
	list, key := screen, "layout"
	var to *target
	if op.To != "" {
		r, err := resolve(screen, op.Screen, op.To)
		to = &r
		switch {
		case err != nil:
			return nil, err
		case to.kind != regionListKind && to.kind != regionKind:
			return nil, fmt.Errorf("%w: %s: regions go in a layout or a region's children", ErrBadPath, op.To)
		case op.To == op.Path || strings.HasPrefix(op.To, op.Path+".") || strings.HasPrefix(op.To, op.Path+"["):
			// A region, or a list of its own children, inside the region moved: the
			// region would be cut off the tree with what it holds.
			return nil, fmt.Errorf("%w: a region cannot move into itself", ErrBadEdit)
		case to.kind == regionKind && notInstance(to.node, op.To) != nil:
			return nil, notInstance(to.node, op.To)
		case to.kind == regionKind:
			if kind := lookup(to.node, "kind"); kind == nil || !registry.Containers[kind.Value] {
				return nil, fmt.Errorf("%w: %s is not a container, so nothing can move into it", ErrBadEdit, op.To)
			}
			list, key = to.node, "children"
		}
	}
	if layoutTree(op.To) != layoutTree(op.Path) {
		return nil, fmt.Errorf("%w: a region moves within one layout", ErrBadEdit)
	}
	if to != nil && to.kind == regionListKind {
		return to.node, nil
	}
	seq := lookup(list, key)
	if seq == nil || yamlx.IsNull(seq) {
		seq = &yaml.Node{Kind: yaml.SequenceNode, Tag: "!!seq"}
		setPair(list, key, seq)
	}
	if seq.Kind != yaml.SequenceNode {
		return nil, fmt.Errorf("%w: %s is not a list", ErrBadEdit, yamlx.Join(op.To, key))
	}
	return seq, nil
}

// layoutTree names the layout tree a region path lies in: "" for the
// screen's layout, the form factor for an override. The empty path is the
// screen's layout.
func layoutTree(p string) string {
	steps, ok := parsePath(p)
	if !ok || steps[0].key != "layouts" || len(steps) < 2 {
		return ""
	}
	return steps[1].key
}

func insertRegion(screen *yaml.Node, op EditOp) error {
	r, err := valueNode(op.Value)
	if err != nil {
		return err
	}
	if r.Kind != yaml.MappingNode {
		return fmt.Errorf("%w: a region must be a mapping", ErrBadEdit)
	}
	list, key := screen, "layout"
	if op.Path != "" {
		t, err := resolve(screen, op.Screen, op.Path)
		switch {
		case err != nil:
			return err
		case t.kind == regionListKind:
			if err := inRange(op.Index, len(t.node.Content)); err != nil {
				return err
			}
			t.node.Content = slices.Insert(t.node.Content, op.Index, r)
			return nil
		case t.kind != regionKind:
			return fmt.Errorf("%w: %s: regions go in a layout or a region's children", ErrBadPath, op.Path)
		}
		if err := notInstance(t.node, op.Path); err != nil {
			return err
		}
		list, key = t.node, "children"
	}
	seq := lookup(list, key)
	if seq == nil || yamlx.IsNull(seq) {
		seq = &yaml.Node{Kind: yaml.SequenceNode, Tag: "!!seq"}
		setPair(list, key, seq)
	}
	if seq.Kind != yaml.SequenceNode {
		return fmt.Errorf("%w: %s is not a list", ErrBadEdit, yamlx.Join(op.Path, key))
	}
	if err := inRange(op.Index, len(seq.Content)); err != nil {
		return err
	}
	seq.Content = slices.Insert(seq.Content, op.Index, r)
	return nil
}

func inRange(i, last int) error {
	if i < 0 || i > last {
		return fmt.Errorf("%w: index %d is outside 0..%d", ErrBadEdit, i, last)
	}
	return nil
}

func (e *editor) addScreen(v any) error {
	n, err := valueNode(v)
	if err != nil {
		return err
	}
	if n.Kind != yaml.MappingNode {
		return fmt.Errorf("%w: a new screen must be a mapping with an id", ErrBadEdit)
	}
	i := pairIndex(n, "id")
	if i < 0 || n.Content[i+1].Kind != yaml.ScalarNode || n.Content[i+1].Value == "" {
		return fmt.Errorf("%w: a new screen needs an id", ErrBadEdit)
	}
	id := n.Content[i+1].Value
	n.Content = slices.Delete(n.Content, i, i+2)
	screens, err := e.screens()
	if err != nil {
		return err
	}
	if pairIndex(screens, id) >= 0 {
		return fmt.Errorf("%w: screen %s already exists", ErrBadEdit, id)
	}
	setPair(screens, id, n)
	return nil
}

// widgets returns the registry's widgets mapping, created when create is
// set and there is none; nil and no error when there is none to read.
func (e *editor) widgets(create bool) (*yaml.Node, error) {
	if _, err := e.screens(); err != nil { // decodes the registry
		return nil, err
	}
	root := e.reg.Content[0]
	widgets := lookup(root, "widgets")
	if widgets == nil || yamlx.IsNull(widgets) {
		if !create {
			return nil, nil
		}
		widgets = &yaml.Node{Kind: yaml.MappingNode, Tag: "!!map"}
		setPair(root, "widgets", widgets)
	}
	if widgets.Kind != yaml.MappingNode {
		return nil, fmt.Errorf("%w: %s: widgets must be a mapping", ErrNotLoaded, e.regName)
	}
	return widgets, nil
}

// widget returns the widgets mapping and the index of id's key in it.
func (e *editor) widget(id string) (*yaml.Node, int, error) {
	widgets, err := e.widgets(false)
	if err != nil {
		return nil, 0, err
	}
	i := -1
	var ids []string
	if widgets != nil {
		i, ids = pairIndex(widgets, id), mapKeys(widgets)
	}
	if i < 0 && len(ids) == 0 {
		return nil, 0, fmt.Errorf("%w: %s; there are no widgets yet, so add one with addWidget", ErrUnknownWidget, id)
	}
	if i < 0 {
		return nil, 0, unknown(ErrUnknownWidget, id, ids)
	}
	return widgets, i, nil
}

func (e *editor) addWidget(v any) error {
	n, err := valueNode(v)
	if err != nil {
		return err
	}
	if n.Kind != yaml.MappingNode {
		return fmt.Errorf("%w: a new widget must be a mapping with an id", ErrBadEdit)
	}
	i := pairIndex(n, "id")
	if i < 0 || n.Content[i+1].Kind != yaml.ScalarNode || n.Content[i+1].Value == "" {
		return fmt.Errorf("%w: a new widget needs an id", ErrBadEdit)
	}
	id := n.Content[i+1].Value
	if !registry.WidgetPattern.MatchString(id) {
		return fmt.Errorf("%w: a widget ID is lowercase letters, digits and hyphens, starting with a letter, such as price-card; not %q", ErrBadEdit, id)
	}
	if name, ok := e.base[id]; ok && !e.overridden(id) {
		return fmt.Errorf("%w: base %q already defines widget %s; use it as it is, choose another ID, or redefine it on purpose under extends.overrides in starboard.yaml first", ErrBaseWidget, name, id)
	}
	n.Content = slices.Delete(n.Content, i, i+2)
	widgets, err := e.widgets(true)
	if err != nil {
		return err
	}
	if pairIndex(widgets, id) >= 0 {
		return fmt.Errorf("%w: widget %s already exists", ErrBadEdit, id)
	}
	setPair(widgets, id, n)
	delete(e.base, id) // now the project's own, which later ops may change
	return nil
}

// newFlowBody is a new flow's body: a path that starts at entry, when the
// flow has one, and no description or steps yet.
func newFlowBody(entry *yaml.Node) string {
	p := flows.Path{}
	if entry != nil && registry.IDPattern.MatchString(entry.Value) {
		p.Places = []flows.Place{{Stop: flows.Stop{Screen: entry.Value}}}
	}
	return "\n" + strings.Join(flows.Sections{}.Join(p.String()), "\n") + "\n"
}

func (e *editor) addFlow(id string, v any, f Files) error {
	if !flows.IDPattern.MatchString(id) {
		return fmt.Errorf("%w: a flow ID is lowercase letters, digits and hyphens, starting with a letter, such as add-activity; not %q", ErrBadEdit, id)
	}
	file := path.Join(e.content, "flows", id+".md")
	if _, ok := e.flows[id]; ok {
		return fmt.Errorf("%w: flow %s already exists", ErrBadEdit, id)
	}
	if _, ok := f[file]; ok {
		return fmt.Errorf("%w: %s already exists", ErrBadEdit, file)
	}
	n, err := valueNode(v)
	if err != nil {
		return err
	}
	if n.Kind != yaml.MappingNode {
		return fmt.Errorf("%w: a new flow must be a mapping with a title", ErrBadEdit)
	}
	fm := &yaml.Node{Kind: yaml.MappingNode, Tag: "!!map"}
	setPair(fm, "id", &yaml.Node{Kind: yaml.ScalarNode, Tag: "!!str", Value: id})
	for i := 0; i < len(n.Content); i += 2 {
		key := n.Content[i].Value
		if key == "id" || !slices.Contains(flows.Keys, key) {
			return fmt.Errorf("%w: a new flow's front matter may set %s, not %s", ErrBadEdit, strings.Join(flows.Keys[1:], ", "), key)
		}
	}
	for _, key := range flows.Keys[1:] {
		if val := lookup(n, key); val != nil && !yamlx.IsNull(val) {
			setPair(fm, key, val)
		}
	}
	if t := lookup(fm, "title"); t == nil || t.Kind != yaml.ScalarNode || t.Value == "" {
		return fmt.Errorf("%w: a new flow needs a title", ErrBadEdit)
	}
	e.flows[id] = file
	e.docs[id] = &flowDoc{hasFM: true, fm: &yaml.Node{Kind: yaml.DocumentNode, Content: []*yaml.Node{fm}}, body: newFlowBody(lookup(fm, "entry"))}
	return nil
}

// screens returns the registry's screens mapping, decoding the registry on
// first use. A missing or empty registry, or a null screens, starts one.
func (e *editor) screens() (*yaml.Node, error) {
	if e.reg == nil {
		doc, err := mappingDoc(e.regSrc, e.regName)
		if err != nil {
			return nil, err
		}
		e.reg = doc
	}
	root := e.reg.Content[0]
	screens := lookup(root, "screens")
	if screens == nil || yamlx.IsNull(screens) {
		screens = &yaml.Node{Kind: yaml.MappingNode, Tag: "!!map"}
		setPair(root, "screens", screens)
	}
	if screens.Kind != yaml.MappingNode {
		return nil, fmt.Errorf("%w: %s: screens must be a mapping", ErrNotLoaded, e.regName)
	}
	return screens, nil
}

// flow returns the flow whose stem is id, split on first use.
func (e *editor) flow(id string, f Files) (*flowDoc, error) {
	if d, ok := e.docs[id]; ok {
		return d, nil
	}
	file, ok := e.flows[id]
	if !ok {
		return nil, unknown(ErrUnknownFlow, id, slices.Sorted(maps.Keys(e.flows)))
	}
	d := splitFlow(f[file])
	e.docs[id] = d
	return d, nil
}

// splitFlow splits a flow as the flow parser does: front matter only when
// the first line is --- and another --- closes it.
func splitFlow(src string) *flowDoc {
	text := strings.TrimPrefix(strings.ReplaceAll(src, "\r\n", "\n"), flows.BOM)
	lines := strings.Split(text, "\n")
	if flows.IsDelimiter(lines[0]) {
		for i := 1; i < len(lines); i++ {
			if flows.IsDelimiter(lines[i]) {
				return &flowDoc{hasFM: true, raw: strings.Join(lines[1:i], "\n"), body: strings.Join(lines[i+1:], "\n")}
			}
		}
	}
	return &flowDoc{body: text}
}

// decode reads d's front matter, an empty mapping when it has none.
func (d *flowDoc) decode(id string) error {
	if d.fm != nil {
		return nil
	}
	doc, err := mappingDoc(d.raw, "the front matter of "+id)
	d.hasFM, d.fm = true, doc
	return err
}

// mappingDoc decodes src, the YAML of what, as a document whose root is a
// mapping; an empty document gets an empty one.
func mappingDoc(src, what string) (*yaml.Node, error) {
	doc, ds := yamlx.DecodeDocument([]byte(src), what)
	switch {
	case doc == nil:
		return nil, fmt.Errorf("%w: %s does not parse: %s", ErrNotLoaded, what, ds[0].Message)
	case len(doc.Content) == 0:
		doc.Kind = yaml.DocumentNode
		doc.Content = []*yaml.Node{{Kind: yaml.MappingNode, Tag: "!!map"}}
	case doc.Content[0].Kind != yaml.MappingNode:
		return nil, fmt.Errorf("%w: %s must be a mapping", ErrNotLoaded, what)
	}
	return doc, nil
}

// output encodes and formats every file an op touched.
func (e *editor) output(areas []string) (map[string]string, error) {
	out := map[string]string{}
	if e.reg != nil {
		src, err := encodeYAML(e.reg)
		if err != nil {
			return nil, err
		}
		got, err := format.Screens([]byte(src), areas)
		if err != nil {
			return nil, fmt.Errorf("%w: %s cannot be formatted: %w", ErrBadEdit, e.regName, err)
		}
		out[e.regName] = string(got)
	}
	for id, d := range e.docs {
		var text strings.Builder
		if d.hasFM {
			fm := d.raw + "\n"
			if d.fm != nil {
				enc, err := encodeYAML(d.fm)
				if err != nil {
					return nil, err
				}
				fm = enc
			}
			text.WriteString("---\n" + fm + "---\n")
		}
		text.WriteString(d.body)
		got, err := format.Flow([]byte(text.String()))
		if err != nil {
			return nil, fmt.Errorf("%w: flow %s cannot be formatted: %w", ErrBadEdit, id, err)
		}
		out[e.flows[id]] = string(got)
	}
	return out, nil
}

// encodeYAML writes the edited documents, whose nodes are all decoded or
// built by valueNode; the formatter then gives each its canonical layout.
// The encoder fails only on a malformed node, which would be a bug in Edit.
func encodeYAML(doc *yaml.Node) (string, error) {
	data, err := yaml.Marshal(doc)
	if err != nil {
		return "", fmt.Errorf("%w: %w", ErrBadEdit, err)
	}
	return string(data), nil
}

// lookup returns the value of key in mapping m, or nil.
func lookup(m *yaml.Node, key string) *yaml.Node {
	if m == nil {
		return nil
	}
	if i := pairIndex(m, key); i >= 0 {
		return m.Content[i+1]
	}
	return nil
}

// pairIndex is the index of key's first occurrence in mapping m, or -1.
func pairIndex(m *yaml.Node, key string) int {
	if m.Kind != yaml.MappingNode {
		return -1
	}
	for i := 0; i+1 < len(m.Content); i += 2 {
		if m.Content[i].Value == key {
			return i
		}
	}
	return -1
}

func mapKeys(m *yaml.Node) []string {
	var out []string
	for i := 0; i+1 < len(m.Content); i += 2 {
		out = append(out, m.Content[i].Value)
	}
	slices.Sort(out)
	return out
}

// setPair sets key to v in mapping m, adding it at the end when missing.
// The new value keeps the old one's comments, whatever the kinds of the
// two, unless it brings its own.
func setPair(m *yaml.Node, key string, v *yaml.Node) {
	if i := pairIndex(m, key); i >= 0 {
		k, old := m.Content[i], m.Content[i+1]
		if v.HeadComment == "" && v.LineComment == "" && v.FootComment == "" {
			v.HeadComment, v.LineComment, v.FootComment = old.HeadComment, old.LineComment, old.FootComment
		}
		// A line comment sits after the key of a block collection and
		// after anything else: on a block collection's node it would be
		// written after the collection, beside the next key.
		block := v.Kind != yaml.ScalarNode && v.Style&yaml.FlowStyle == 0
		switch {
		case block && v.LineComment != "" && k.LineComment == "":
			k.LineComment, v.LineComment = v.LineComment, ""
		case !block && k.LineComment != "" && v.LineComment == "":
			v.LineComment, k.LineComment = k.LineComment, ""
		}
		m.Content[i+1] = v
		return
	}
	k := &yaml.Node{Kind: yaml.ScalarNode, Tag: "!!str", Value: key}
	m.Content = append(m.Content, k, v)
}

// setKey sets the dotted key in mapping m to value, creating the mappings
// on the way; a nil value removes the key.
func setKey(m *yaml.Node, key string, value any) error {
	parts := strings.Split(key, ".")
	if slices.Contains(parts, "") {
		return fmt.Errorf("%w: key %q must be a name or a dotted path of names", ErrBadEdit, key)
	}
	for i, k := range parts[:len(parts)-1] {
		next := lookup(m, k)
		if next == nil || yamlx.IsNull(next) {
			if value == nil {
				return nil // nothing to remove
			}
			next = &yaml.Node{Kind: yaml.MappingNode, Tag: "!!map"}
			setPair(m, k, next)
		}
		if next.Kind != yaml.MappingNode {
			return fmt.Errorf("%w: %s is not a mapping", ErrBadEdit, strings.Join(parts[:i+1], "."))
		}
		m = next
	}
	last := parts[len(parts)-1]
	if value == nil {
		if i := pairIndex(m, last); i >= 0 {
			m.Content = slices.Delete(m.Content, i, i+2)
		}
		return nil
	}
	v, err := valueNode(value)
	if err != nil {
		return err
	}
	setPair(m, last, v)
	return nil
}

// valueNode builds the YAML node for a value as JSON decodes one: nil, a
// string, a bool, a number, a list or a string-keyed map of them; and, for
// Go callers, an int, an int64 or a []string.
func valueNode(v any) (*yaml.Node, error) {
	scalar := func(tag, value string) *yaml.Node {
		return &yaml.Node{Kind: yaml.ScalarNode, Tag: tag, Value: value}
	}
	switch v := v.(type) {
	case sourceValue:
		return v.node, nil
	case nil:
		return scalar("!!null", "null"), nil
	case string:
		n := &yaml.Node{}
		n.SetString(v)
		return n, nil
	case bool:
		return scalar("!!bool", strconv.FormatBool(v)), nil
	case int:
		return scalar("!!int", strconv.Itoa(v)), nil
	case int64:
		return scalar("!!int", strconv.FormatInt(v, 10)), nil
	case float64:
		switch {
		case math.IsNaN(v) || math.IsInf(v, 0):
			return nil, fmt.Errorf("%w: %v is not a number YAML can hold", ErrBadEdit, v)
		case v == math.Trunc(v) && math.Abs(v) < 1e15:
			return scalar("!!int", strconv.FormatInt(int64(v), 10)), nil
		}
		return scalar("!!float", strconv.FormatFloat(v, 'g', -1, 64)), nil
	case []any:
		n := &yaml.Node{Kind: yaml.SequenceNode, Tag: "!!seq"}
		for _, c := range v {
			cn, err := valueNode(c)
			if err != nil {
				return nil, err
			}
			n.Content = append(n.Content, cn)
		}
		return n, nil
	case []string:
		return valueNode(anys(v))
	case map[string]any:
		n := &yaml.Node{Kind: yaml.MappingNode, Tag: "!!map"}
		for _, k := range slices.Sorted(maps.Keys(v)) {
			cn, err := valueNode(v[k])
			if err != nil {
				return nil, err
			}
			n.Content = append(n.Content, &yaml.Node{Kind: yaml.ScalarNode, Tag: "!!str", Value: k}, cn)
		}
		return n, nil
	}
	return nil, fmt.Errorf("%w: a value of type %T", ErrBadEdit, v)
}

// anys is ss as a []any.
func anys(ss []string) []any {
	out := make([]any, len(ss))
	for i, s := range ss {
		out[i] = s
	}
	return out
}
