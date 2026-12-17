// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package core

import (
	"fmt"
	"maps"
	"slices"
	"strings"

	"github.com/c65llc/starboard/internal/registry"
	"github.com/c65llc/starboard/internal/render"
	"github.com/c65llc/starboard/internal/scene"
)

// SceneDocument is version 1 of a design scene. Dimensions and Root use the
// renderer's coordinate space, including presentation chrome and margins.
// Regions retain authored order; widget references have no inline definition.
type SceneDocument struct {
	Modes        map[string]string            `json:"modes"`
	Bindings     map[string]SceneTokenBinding `json:"bindings"`
	Version      int                          `json:"version"`
	Screen       string                       `json:"screen"`
	Widget       string                       `json:"widget"`
	FormFactor   string                       `json:"formFactor"`
	Title        string                       `json:"title"`
	Area         string                       `json:"area"`
	Presentation string                       `json:"presentation"`
	Width        float64                      `json:"width"`
	Height       float64                      `json:"height"`
	Surface      string                       `json:"surface"`
	Root         render.Box                   `json:"root"`
	Regions      []SceneRegion                `json:"regions"`
}

// ScenePaint is resolved box/text styling in renderer units. Dashed preserves
// proposed outlines; the authored label is separate from grey-box annotations.
// Validated token provenance is held in the region's Bindings map.
type ScenePaint struct {
	Surface  string  `json:"surface"`
	Fill     string  `json:"fill"`
	Stroke   string  `json:"stroke"`
	Label    string  `json:"label"`
	Name     string  `json:"name"`
	Font     string  `json:"font"`
	NameFont string  `json:"nameFont"`
	TextSize float64 `json:"textSize"`
	NameSize float64 `json:"nameSize"`
	Radius   float64 `json:"radius"`
	Centered bool    `json:"centered"`
	Weight   string  `json:"weight"`
	Dashed   bool    `json:"dashed"`
}

// SceneRegion is one authored region and its resolved geometry/layout intent.
// Hidden regions keep Shown false in Bounds. Widget names a shared definition;
// Set retains its instance overrides, and Children/Item stay empty on instances.
// Paths and lines locate the source, including form-factor-specific layouts.
type SceneRegion struct {
	Bindings     map[string]SceneTokenBinding `json:"bindings"`
	Name         string                       `json:"name"`
	Kind         string                       `json:"kind"`
	Label        string                       `json:"label"`
	To           string                       `json:"to"`
	Params       map[string]string            `json:"params,omitempty"`
	Requires     string                       `json:"requires"`
	Status       string                       `json:"status"`
	PlatformNote string                       `json:"platformNote"`
	Path         string                       `json:"path"`
	Line         int                          `json:"line"`
	IsCollapsed  bool                         `json:"isCollapsed"`
	Bounds       render.Box                   `json:"bounds"`
	Layout       scene.LayoutIntent           `json:"layout"`
	Position     *Position                    `json:"position,omitempty"`
	Paint        ScenePaint                   `json:"paint"`
	Widget       string                       `json:"widget"`
	Set          map[string]SetFields         `json:"set"`
	Children     []SceneRegion                `json:"children"`
	Item         *SceneRegion                 `json:"item"`
	Items        []NavItem                    `json:"items"`
	Empty        *EmptyState                  `json:"empty"`
}

// Scene returns a screen's neutral design document in theme (nil is grey-box).
// An empty formFactor chooses the screen's first, as Render does. Errors are
// RenderLayout's actionable project, screen and form-factor errors. For example,
// Scene(files, "trip.timeline", "phone", nil) describes its neutral phone layout.
func Scene(files Files, screenID, formFactor string, theme *Theme) (SceneDocument, error) {
	p, err := loadAny(files)
	if err != nil {
		return SceneDocument{}, err
	}
	screen, factor, size, err := resolveScreen(p, screenID, formFactor)
	if err != nil {
		return SceneDocument{}, err
	}
	st := sceneStyleFor(p, theme)
	_, root, boxes := render.WireframeBoxes(screen, factor, size, st.Style)
	return SceneDocument{Modes: st.resolveModes(), Bindings: st.bindSurface(), Version: 1, Screen: screen.ID, FormFactor: factor, Title: screen.Title, Area: screen.Area, Presentation: screen.Presentation,
		Width: float64(size.Width) + 2*render.Margin, Height: float64(size.Height) + 2*render.Margin, Surface: strings.ToLower(st.Surface), Root: root,
		Regions: sceneRegions(screen.LayoutFor(factor), screen.LayoutPath(factor), st, sceneBoxes(boxes), "", screen.InitialState())}, nil
}

// WidgetScene returns widgetID's standalone design document in theme (nil is
// grey-box), preserving nested widget references. Errors match RenderWidget.
// For example, WidgetScene(files, "price-card", nil) exports its neutral tree.
func WidgetScene(files Files, widgetID string, theme *Theme) (SceneDocument, error) {
	p, widget, err := loadWidget(files, widgetID)
	if err != nil {
		return SceneDocument{}, err
	}
	st := sceneStyleFor(p, theme)
	_, root, boxes := render.WidgetBoxes(widget, render.WidgetWidth, st.Style)
	return SceneDocument{Modes: st.resolveModes(), Bindings: st.bindSurface(), Version: 1, Widget: widget.ID, Title: widget.Title, Width: root.W + 2*root.X, Height: root.H + 2*root.Y, Surface: strings.ToLower(st.Surface), Root: root,
		Regions: sceneRegions(widget.Layout, "layout", st, sceneBoxes(boxes), "", "")}, nil
}

func sceneBoxes(boxes []render.Box) map[string]render.Box {
	out := make(map[string]render.Box, len(boxes))
	for _, box := range boxes {
		out[box.Path] = box
	}
	return out
}

// sceneRegions exports the regions shown in state, keeping their authored
// paths. An accordion's or tab-group's first shown child is its open panel,
// as the wireframe draws it, so the others are collapsed.
func sceneRegions(regions []*registry.Region, path string, st sceneStyle, boxes map[string]render.Box, parentKind, state string) []SceneRegion {
	out := make([]SceneRegion, 0, len(regions))
	for index, region := range regions {
		if !region.ShowsIn(state) {
			continue
		}
		out = append(out, sceneRegion(region, fmt.Sprintf("%s[%d]", path, index), st, boxes, parentKind == "bar" || parentKind == "footer", len(out) > 0 && (parentKind == "accordion" || parentKind == "tab-group"), state))
	}
	return out
}

func sceneRegion(region *registry.Region, path string, st sceneStyle, boxes map[string]render.Box, inBar, isCollapsed bool, state string) SceneRegion {
	st = st.applyRegionStyle(region, isCollapsed)
	proposed := region.Status == registry.Proposed
	if inBar && region.Kind == "menu" {
		proposed = proposed || slices.ContainsFunc(region.Items, func(item registry.NavItem) bool { return item.Status == registry.Proposed })
	}
	paint := st.PaintForRegion(region.Kind, proposed)
	if isCollapsed {
		paint = st.PaintForCollapsedRegion()
	}
	out := SceneRegion{Bindings: scene.PaintTokenBindings(*region, isCollapsed, st.Style, st.roleTokens), IsCollapsed: isCollapsed, Name: region.Name, Kind: region.Kind, Label: region.Label, To: region.To, Params: maps.Clone(region.Params), Requires: region.Requires, Status: region.Status,
		PlatformNote: region.PlatformNote, Path: path, Line: region.Line, Bounds: boxes[path], Layout: scene.LayoutFor(*region, st.Style),
		Paint:  ScenePaint{Surface: st.Surface, Fill: paint.Fill, Stroke: paint.Stroke, Label: paint.Label, Name: paint.Name, Font: st.LabelFont, NameFont: st.NameFont, TextSize: st.LabelSize, NameSize: st.NameSize, Radius: st.Radius, Centered: paint.Centered, Weight: paint.Weight, Dashed: proposed},
		Widget: region.Widget, Set: sceneSetOf(region.Set), Children: []SceneRegion{}, Items: make([]NavItem, 0, len(region.Items))}
	if isCollapsed {
		out.Layout.Insets = render.ContentInsets{}
		out.Layout.Mode = "none"
		out.Layout.Wrap = false
		out.Layout.Clip = false
		out.Layout.Columns = 0
		out.Layout.Note = "Collapsed preview strip; preserve its bounds and keep descendants hidden."
	}
	if position := region.Position; position != nil {
		out.Position = &Position{X: position.X, Y: position.Y, Width: position.Width, Height: position.Height}
	}
	if region.Empty != nil {
		out.Empty = &EmptyState{Label: region.Empty.Label}
	}
	for index, item := range region.Items {
		out.Items = append(out.Items, NavItem{Label: item.Label, To: item.To, Params: maps.Clone(item.Params), Requires: item.Requires, Status: item.Status, Path: fmt.Sprintf("%s.items[%d]", path, index), Line: item.Line})
	}
	if region.Widget == "" {
		out.Children = sceneRegions(region.Children, path+".children", st, boxes, region.Kind, state)
		if region.Item != nil && region.Item.ShowsIn(state) {
			item := sceneRegion(region.Item, path+".item", st, boxes, false, false, state)
			out.Item = &item
		}
	}
	return out
}

// sceneSetOf keeps the versioned scene contract independent of editor metadata.
func sceneSetOf(set map[string]registry.WidgetSet) map[string]SetFields {
	out := setOf(set)
	for name, fields := range out {
		out[name] = SetFields{Label: fields.Label, To: fields.To, Params: fields.Params}
	}
	return out
}
