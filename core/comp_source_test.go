// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package core

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestModelShouldPreserveFigmaCompProperties(t *testing.T) {
	files := Files{
		"starboard.yaml": "version: 1\nplatforms:\n  web: {formFactors: [phone, web-wide]}\nareas: [plans]\n",
		"docs/flows/screens.yaml": `screens:
  plans.home:
    title: Plans
    area: plans
    presentation: root
    comp:
      phone: {figma: "https://www.figma.com/design/ExampleKey/Plans?node-id=1-2", file: comps/phone.png, version: "123"}
      web-wide: comps/desktop.png
`,
	}
	model, err := Model(files)
	require.NoError(t, err)
	require.Len(t, model.Screens, 1)
	expected := map[string]any{
		"phone":    map[string]any{"figma": "https://www.figma.com/design/ExampleKey/Plans?node-id=1-2", "file": "comps/phone.png", "version": "123"},
		"web-wide": "comps/desktop.png",
	}
	assert.Equal(t, expected, model.Screens[0].Properties["comp"])
	changed, err := Edit(files, []EditOp{{Op: "set", Screen: "plans.home", Key: "comp", Value: model.Screens[0].Properties["comp"]}})
	require.NoError(t, err)
	for name, value := range changed.Files {
		files[name] = value
	}
	reopened, err := Model(files)
	require.NoError(t, err)
	require.Len(t, reopened.Screens, 1)
	assert.Equal(t, expected, reopened.Screens[0].Properties["comp"])
}
