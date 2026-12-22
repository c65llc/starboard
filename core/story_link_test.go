// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package core

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestModelShouldRetainAuthoredAndInheritedStorybookLinks(t *testing.T) {
	files := Files{
		"starboard.yaml": "version: 1\nplatforms:\n  web: {formFactors: [phone]}\nareas: [plans]\n",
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
`,
	}
	model, err := Model(files)
	require.NoError(t, err)
	require.Len(t, model.Widgets, 1)
	require.Equal(t, "components-summary--default", model.Widgets[0].Story)
	require.Len(t, model.Screens, 1)
	layout := model.Screens[0].Layout
	require.Len(t, layout, 3)
	require.Equal(t, "components-summary--default", layout[0].Story)
	require.Empty(t, layout[0].InstanceProperties.Story)
	require.Equal(t, "components-text--caption", layout[0].Children[0].Story)
	require.Equal(t, "components-summary--compact", layout[1].Story)
	require.Equal(t, "components-summary--compact", layout[1].InstanceProperties.Story)
	require.Equal(t, "components-text--default", layout[2].Story)

	changed, err := Edit(files, []EditOp{
		{Op: "set", Widget: "summary", Key: "story", Value: "components-summary--updated"},
		{Op: "set", Screen: "plans.home", Path: "layout[1]", Key: "story", Value: nil},
		{Op: "set", Screen: "plans.home", Path: "layout[2]", Key: "story", Value: "components-text--wide"},
	})
	require.NoError(t, err)
	for name, value := range changed.Files {
		files[name] = value
	}
	reopened, err := Model(files)
	require.NoError(t, err)
	require.Equal(t, "components-summary--updated", reopened.Widgets[0].Story)
	layout = reopened.Screens[0].Layout
	require.Equal(t, "components-summary--updated", layout[0].Story)
	require.Equal(t, "components-summary--updated", layout[1].Story)
	require.Empty(t, layout[1].InstanceProperties.Story)
	require.Equal(t, "components-text--wide", layout[2].Story)
	require.Equal(t, "components-text--caption", layout[1].Children[0].Story)
}
