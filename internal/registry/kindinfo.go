// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package registry

// KindGroup is a group of region kinds, as an editor's library shows them.
type KindGroup struct {
	// ID is the group's key, such as layout; Label is its name, such as Layout.
	ID, Label string
	// Kinds are the group's kinds, each with its summary, in the order the
	// reference (docs/reference/screens-yaml.md#kinds) lists them.
	Kinds []KindSummary
}

// KindSummary is a region kind and what it is in one sentence: the first
// sentence of its section in the reference, without code marks.
type KindSummary struct {
	Kind, Summary string
}

// KindGroups are every kind in Kinds, grouped, in the reference's order.
// A test keeps them and the reference in step.
var KindGroups = []KindGroup{
	{ID: "layout", Label: "Layout", Kinds: []KindSummary{
		{"column", "A container that stacks its children top to bottom."},
		{"row", "A container that sets its children side by side."},
		{"section", "A container that groups related regions under one name, stacked like a column."},
		{"bar", "A container for a toolbar or app bar: its children sit side by side."},
		{"grid", "A grid of cells, in rows and columns."},
		{"wrap", "Children side by side, wrapping onto new lines."},
		{"split", "Two or more panes side by side, divided."},
		{"sidebar", "A side pane beside the main content."},
		{"scroll", "A region that scrolls its children."},
		{"carousel", "Children one after another, scrolled sideways."},
		{"overlay", "Children layered on top of one another."},
		{"freeform", "Children placed at positions of their own."},
		{"footer", "The bottom of a screen or section."},
		{"spacer", "Empty space between regions."},
		{"divider", "A line between regions."},
	}},
	{ID: "navigation", Label: "Navigation", Kinds: []KindSummary{
		{"tabs", "A tab bar: its items side by side."},
		{"nav", "A sidebar: its items stacked top to bottom."},
		{"menu", "A menu, or a set of choices such as a picker: its items in a row."},
		{"tab-group", "Tabs with the content of the chosen one."},
		{"accordion", "Sections that open and close, one or more at a time."},
		{"disclosure", "One section that opens and closes."},
	}},
	{ID: "content", Label: "Content", Kinds: []KindSummary{
		{"header", "A heading or title."},
		{"text", "A line or paragraph of text."},
		{"list", "A list of rows."},
		{"card", "One card: a self-contained summary, often a list's item."},
		{"media", "An image or video, drawn as a crossed box."},
		{"map", "A map, drawn as a crossed box taller than media."},
		{"banner", "A message across the screen, such as a warning or a notice."},
		{"popover", "Content shown over the screen, near what opened it."},
	}},
	{ID: "controls", Label: "Controls", Kinds: []KindSummary{
		{"form", "A form, drawn as one box, when its fields need no names of their own."},
		{"field", "One input: a text field, a picker or a toggle."},
		{"action", "A button or link."},
		{"primary-action", "The screen's main action, drawn darker than an action."},
	}},
}
