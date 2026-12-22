// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package registry

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestParseFigmaCompKeepsCommittedPaths(t *testing.T) {
	reg := parseOK(t, `screens:
  plans.home:
    title: Plans
    area: plans
    presentation: root
    comp:
      phone: {figma: "https://www.figma.com/design/ExampleKey/Plans?node-id=1-2", file: comps/phone.png, version: "123"}
      web-wide: comps/desktop.png
`)
	comp := reg.Screens["plans.home"].Comp
	assert.Equal(t, [][2]string{{"phone", "comps/phone.png"}, {"web-wide", "comps/desktop.png"}}, comp.Paths())
	assert.False(t, comp.IsZero())
	assert.Equal(t, "123", comp.Values()["phone"].(map[string]any)["version"])
}

func TestFigmaCompValuesPreserveMetadataWithoutSharingMaps(t *testing.T) {
	reg := parseOK(t, `screens:
  plans.home:
    title: Plans
    area: plans
    presentation: root
    comp:
      phone: {figma: "https://www.figma.com/design/ExampleKey/Plans?node-id=1-2", file: comps/phone.png}
      web-wide: comps/desktop.png
`)
	comp := reg.Screens["plans.home"].Comp
	values := comp.Values()
	assert.Equal(t, map[string]any{
		"phone":    map[string]any{"figma": "https://www.figma.com/design/ExampleKey/Plans?node-id=1-2", "file": "comps/phone.png"},
		"web-wide": "comps/desktop.png",
	}, values)
	values["phone"].(map[string]any)["file"] = "changed.png"
	assert.Equal(t, "comps/phone.png", comp.Values()["phone"].(map[string]any)["file"])
}

func TestFigmaCompShouldRejectMalformedMetadata(t *testing.T) {
	for name, source := range map[string]string{
		"missing URL":        `{file: comps/phone.png}`,
		"missing file":       `{figma: "https://www.figma.com/design/ExampleKey/Plans?node-id=1-2"}`,
		"empty URL":          `{figma: "", file: comps/phone.png}`,
		"non-string file":    `{figma: example, file: 7}`,
		"non-string version": `{figma: example, file: comps/phone.png, version: 123}`,
		"unknown field":      `{figma: example, file: comps/phone.png, token: forbidden}`,
		"parent path":        `{figma: example, file: ../phone.png}`,
		"absolute path":      `{figma: example, file: /tmp/phone.png}`,
		"Windows path":       `{figma: example, file: 'C:\phone.png'}`,
		"non-PNG path":       `{figma: example, file: comps/phone.svg}`,
	} {
		t.Run(name, func(t *testing.T) {
			_, diagnostics := Parse([]byte("screens:\n  plans.home:\n    title: Plans\n    area: plans\n    presentation: root\n    comp:\n      phone: " + source + "\n"))
			assert.NotEmpty(t, diagnostics)
			for _, diagnostic := range diagnostics {
				assert.Equal(t, "schema-invalid", diagnostic.Rule)
			}
		})
	}
}

func TestPenpotCompPreservesProviderVersionAndOfflinePath(t *testing.T) {
	reg := parseOK(t, `screens:
  plans.home:
    title: Plans
    area: plans
    presentation: root
    comp:
      phone: {penpot: "https://design.penpot.app/#/workspace?file-id=12345678-1234-1234-1234-123456789abc&page-id=23456789-1234-1234-1234-123456789abc&board-id=34567890-1234-1234-1234-123456789abc", file: comps/phone.png, version: "123"}
      web-wide: {figma: "https://figma.com/design/Key/Plans?node-id=1-2", file: comps/web.png}
`)
	comp := reg.Screens["plans.home"].Comp
	assert.Equal(t, [][2]string{{"phone", "comps/phone.png"}, {"web-wide", "comps/web.png"}}, comp.Paths())
	requireValue, ok := comp.Values()["phone"].(map[string]any)
	if assert.True(t, ok) {
		assert.Equal(t, "123", requireValue["version"])
		assert.Contains(t, requireValue["penpot"], "board-id=")
		requireValue["file"] = "changed.png"
		assert.Equal(t, "comps/phone.png", comp.Values()["phone"].(map[string]any)["file"])
	}
}

func TestPenpotCompRejectsMixedProviderAndInvalidMetadata(t *testing.T) {
	for _, value := range []string{`{penpot: example, figma: example, file: comps/phone.png}`, `{penpot: example}`, `{penpot: "", file: comps/phone.png}`, `{penpot: example, file: ../phone.png}`, `{penpot: example, file: comps/phone.png, version: 123}`} {
		_, diagnostics := Parse([]byte("screens:\n  plans.home:\n    title: Plans\n    area: plans\n    presentation: root\n    comp:\n      phone: " + value + "\n"))
		assert.NotEmpty(t, diagnostics)
	}
}
