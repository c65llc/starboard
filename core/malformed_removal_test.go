// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package core

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const repairWidget = "widgets:\n  price-card:\n    title: Price card\n"
const repairScreen = "screens:\n  plans.home:\n    title: Home\n    area: plans\n    presentation: root\n"
const repairChildren = "    layout:\n      - {region: root, kind: column, children: [BROKEN, {region: keep, kind: text, label: Keep}]}\n"

func TestRemoveMalformedArrayEntry(t *testing.T) {
	cases := []struct {
		name, source string
		op           EditOp
	}{
		{"widget child", repairWidget + repairChildren, EditOp{Op: "removeRegion", Widget: "price-card", Path: "layout[0].children[0]"}},
		{"screen child", repairScreen + repairChildren, EditOp{Op: "removeRegion", Screen: "plans.home", Path: "layout[0].children[0]"}},
		{"form factor", repairScreen + "    layout: [{region: base, kind: text, label: Keep}]\n    layouts:\n      web-wide:\n        - {region: root, kind: column, children: [BROKEN, {region: keep, kind: text, label: Keep}]}\n", EditOp{Op: "removeRegion", Screen: "plans.home", Path: "layouts.web-wide[0].children[0]"}},
		{"navigation item", repairWidget + "    layout:\n      - {region: navigation, kind: menu, items: [BROKEN, {label: Keep}]}\n", EditOp{Op: "removeRegion", Widget: "price-card", Path: "layout[0].items[0]"}},
		{"invalid extra root", repairWidget + "    layout: [BROKEN, {region: keep, kind: text, label: Keep}]\n", EditOp{Op: "removeRegion", Widget: "price-card", Path: "layout[0]"}},
	}
	for _, test := range cases {
		for _, malformed := range []string{"invalid", "[invalid]", "null"} {
			t.Run(test.name+"/"+malformed, func(t *testing.T) {
				files := widgetProject()
				original := strings.ReplaceAll(test.source, "BROKEN", malformed)
				files[screensFile] = original
				result, err := Edit(files, []EditOp{test.op})
				require.NoError(t, err)
				assert.Equal(t, original, files[screensFile], "input files remain immutable")
				assert.Equal(t, strings.Count(original, "label: Keep"), strings.Count(result.Files[screensFile], "label: Keep"), "neighboring values survive")
				for _, diagnostic := range result.Diagnostics {
					assert.NotEqual(t, "schema-invalid", diagnostic.Rule, "%s", diagnostic.Message)
				}
			})
		}
	}
}

func TestMalformedRemovalKeepsOtherPathValidationStrict(t *testing.T) {
	files := widgetProject()
	files[screensFile] = repairWidget + repairChildren
	files[screensFile] = strings.ReplaceAll(files[screensFile], "BROKEN", "invalid")
	for _, operation := range []EditOp{
		{Op: "set", Widget: "price-card", Path: "layout[0].children[0]", Key: "label", Value: "Not a mapping"},
		{Op: "moveRegion", Widget: "price-card", Path: "layout[0].children[0]", Index: 1},
		{Op: "removeRegion", Widget: "price-card", Path: "layout[0].children[0].children[0]"},
		{Op: "removeRegion", Widget: "price-card", Path: "layout[0].children[2]"},
		{Op: "removeRegion", Widget: "price-card", Path: "layout[0].children"},
	} {
		_, err := Edit(files, []EditOp{operation})
		assert.ErrorIs(t, err, ErrBadPath, "%s %s", operation.Op, operation.Path)
	}
}
