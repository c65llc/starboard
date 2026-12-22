// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package core

import (
	"maps"
	"slices"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const renameConfig = "version: 1\nplatforms:\n  web:\n    formFactors: [web-wide, params]\nareas: [trip]\n"

func TestRenameScreenFollowsEveryLinkAndReference(t *testing.T) {
	f := Files{
		"starboard.yaml": renameConfig,
		"docs/flows/screens.yaml": `screens:
  # The home of a trip.
  trip.home:
    title: Home
    area: trip
    presentation: root
    layout:
      - region: params
        widget: card
        set:
          params: {to: trip.home}
      - region: tabs
        kind: tabs
        items:
          - {label: Home, to: trip.home, params: {to: trip.home}}
      - region: open
        kind: button
        label: Open
        on:
          - {trigger: tap, action: navigate, to: trip.home}
  trip.homes:
    title: Homes
    area: trip
    presentation: push
    layout:
      - {region: back, kind: button, label: Back, to: trip.home}
    layouts:
      params:
        - {region: back, kind: button, label: Up, to: trip.home}
widgets:
  card:
    title: Card
    layout:
      - {region: params, kind: button, label: Go, to: trip.home}
`,
		"docs/flows/flows/go.md": `---
id: go
title: Go
status: proposed
entry: trip.home
---

` + "```mermaid\nflowchart TD\n  a[\"@trip.home\"] --> b[\"@trip.homes\"]\n```" + `

## Steps

1. Tap @trip.home#open~empty, then @trip.home, not a@trip.home.
2. See @trip.homes.
`,
		"docs/flows/flows/other.md": "---\nid: other\ntitle: Other\nstatus: proposed\nentry: trip.homes\n---\n\n## Steps\n",
	}
	before := maps.Clone(f)
	got, err := Edit(f, []EditOp{{Op: "renameScreen", Screen: "trip.home", To: "trip.start"}})
	require.NoError(t, err)
	assert.Equal(t, before, f)
	assert.Equal(t, []string{"docs/flows/flows/go.md", "docs/flows/screens.yaml"}, slices.Sorted(maps.Keys(got.Files)), "a flow that does not name the screen is left alone")

	registry := got.Files["docs/flows/screens.yaml"]
	assert.Contains(t, registry, "# The home of a trip.\n  trip.start:")
	assert.Contains(t, registry, "params: {to: trip.start}", "a region called params is not a link's parameters")
	assert.Contains(t, registry, "to: trip.start, params: {to: trip.home}", "a parameter called to is not a link")
	assert.Contains(t, registry, "action: navigate, to: trip.start")
	assert.Contains(t, registry, "label: Go, to: trip.start")
	assert.Contains(t, registry, "label: Up, to: trip.start", "a form factor called params is not a link's parameters")
	assert.Contains(t, registry, "trip.homes:")

	flow := got.Files["docs/flows/flows/go.md"]
	assert.Contains(t, flow, "entry: trip.start\n")
	assert.Contains(t, flow, `a["@trip.start"] --> b["@trip.homes"]`)
	assert.Contains(t, flow, "Tap @trip.start#open~empty, then @trip.start, not a@trip.home.")
	assert.Contains(t, flow, "See @trip.homes.")
}

func TestRenameScreenReadsFlowsAsTheParserDoes(t *testing.T) {
	files := editProject(t)
	const broken = "docs/flows/flows/broken.md"
	files[broken] = "---\nentry: [\n---\n"
	files["docs/flows/flows/plain.md"] = "See @trip.timeline.\n"
	files["docs/flows/flows/escaped.md"] = `---
id: escaped
title:   Escaped
status: proposed
entry: "trip\u002etimeline"
---

` + "```text\n@trip.timeline\n```\n\n~~~Mermaid\nflowchart TD\n  a[\"@trip.timeline\"]\n~~~\n\nSee @trip.timeline.\n"
	got, err := Edit(files, []EditOp{{Op: "renameScreen", Screen: "trip.timeline", To: "trip.days"}})
	require.NoError(t, err)
	flow := got.Files["docs/flows/flows/escaped.md"]
	assert.Contains(t, flow, `entry: "trip.days"`)
	assert.Contains(t, flow, "```text\n@trip.timeline\n```", "a code sample is not a reference")
	assert.Contains(t, flow, `a["@trip.days"]`)
	assert.Contains(t, flow, "See @trip.days.")
	assert.Equal(t, "See @trip.days.\n", got.Files["docs/flows/flows/plain.md"], "a flow without front matter is not given one")
	assert.NotContains(t, got.Files, broken)
}

func TestRenameScreenWithOtherOps(t *testing.T) {
	f := editProject(t)
	got, err := Edit(f, []EditOp{
		{Op: "setFlowMeta", Flow: "add-activity", Key: "title", Value: "Add a plan"},
		{Op: "addFlow", Flow: "plan", Value: map[string]any{"title": "Plan", "entry": "trip.timeline"}},
		{Op: "renameScreen", Screen: "trip.timeline", To: "trip.days"},
		{Op: "set", Screen: "trip.days", Key: "title", Value: "Days"},
	})
	require.NoError(t, err)
	assert.Contains(t, got.Files[addFlowFile], "title: Add a plan")
	assert.Contains(t, got.Files[addFlowFile], "entry: trip.days")
	assert.Contains(t, got.Files["docs/flows/flows/plan.md"], "entry: trip.days")
	assert.Contains(t, got.Files[screensFile], "title: Days")
}

func TestRenameScreenToItselfChangesNothing(t *testing.T) {
	got, err := Edit(editProject(t), []EditOp{{Op: "renameScreen", Screen: "trip.timeline", To: "trip.timeline"}})
	require.NoError(t, err)
	assert.Empty(t, got.Files)
}

func TestRenameScreenRefusals(t *testing.T) {
	broken := func() Files {
		f := editProject(t)
		f[addFlowFile] = "---\nentry: [trip.timeline\n---\n"
		return f
	}
	noScreens := editProject(t)
	noScreens[screensFile] = "screens: [\n"
	cases := []struct {
		name     string
		files    Files
		from, to string
		want     error
	}{
		{"unknown screen", editProject(t), "trip.nope", "trip.days", ErrUnknownScreen},
		{"not an ID", editProject(t), "trip.timeline", "Days", ErrBadEdit},
		{"already used", editProject(t), "trip.timeline", "activity.editor", ErrBadEdit},
		{"a flow that names it does not parse", broken(), "trip.timeline", "trip.days", ErrNotLoaded},
		{"the registry does not parse", noScreens, "trip.timeline", "trip.days", ErrNotLoaded},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			_, err := Edit(c.files, []EditOp{{Op: "renameScreen", Screen: c.from, To: c.to}})
			require.ErrorIs(t, err, c.want)
		})
	}
}
