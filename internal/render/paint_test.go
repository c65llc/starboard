// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package render

import (
	"encoding/xml"
	"io"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/c65llc/starboard/internal/design"
	"github.com/c65llc/starboard/internal/registry"
)

func TestPaintForRegionMatchesRenderedBoxesForEveryKind(t *testing.T) {
	for _, themed := range []bool{false, true} {
		st := NeutralStyle()
		if themed {
			st = FromTheme(design.Theme{Surface: "#102030", Text: "#f0e0d0", Accent: "#00aa66", Border: "#888888"})
		}
		for kind := range registry.Kinds {
			for _, proposed := range []bool{false, true} {
				rg := &registry.Region{Name: "example", Kind: kind, Label: "Preview"}
				if proposed {
					rg.Status = registry.Proposed
				}
				paint := st.PaintForRegion(kind, proposed)
				svg := Widget(&registry.Widget{ID: "example", Layout: []*registry.Region{rg}}, WidgetWidth, st)
				decoder := xml.NewDecoder(strings.NewReader(string(svg)))
				found := false
				for {
					token, err := decoder.Token()
					if err == io.EOF {
						break
					}
					require.NoError(t, err)
					if element, ok := token.(xml.StartElement); ok && element.Name.Local == "rect" && attr(element, "class") == "region" {
						assert.Equal(t, paint.Fill, attr(element, "fill"), "kind=%s themed=%v proposed=%v", kind, themed, proposed)
						assert.Equal(t, paint.Stroke, attr(element, "stroke"), "kind=%s themed=%v proposed=%v", kind, themed, proposed)
						found = true
						break
					}
				}
				assert.True(t, found, "kind=%s", kind)
			}
		}
	}
}

func TestPaintForRegionPreservesFinishesAndAnnotations(t *testing.T) {
	st := FromTheme(design.Theme{Surface: "#102030", Text: "#f0e0d0", Accent: "#00aa66", Border: "#888888"})
	for _, test := range []struct {
		kind, fill, edge, label, name, weight string
		centered                              bool
	}{
		{"column", st.Fill, st.Stroke, st.LabelFill, st.NameFill, "", false},
		{"primary-action", st.ActionFill, st.ActionStroke, st.ActionInk, st.ActionName, "", true},
		{"action", st.Surface, st.ActionEdge, st.ActionText, st.NameFill, "", true},
		{"card", st.CardFill, st.Stroke, st.LabelFill, st.NameFill, "", false},
		{"field", st.CardFill, st.Stroke, st.LabelFill, st.NameFill, "", false},
		{"media", st.MediaFill, st.Stroke, st.LabelFill, st.NameFill, "", false},
		{"header", "none", "none", st.LabelFill, st.NameFill, "600", false},
		{"text", "none", "none", st.LabelFill, st.NameFill, "", false},
		{"popover", st.Surface, st.Stroke, st.LabelFill, st.NameFill, "", false},
		{"bar", st.ChromeFill, st.Stroke, st.LabelFill, st.NameFill, "", false},
	} {
		assert.Equal(t, RegionPaint{Fill: test.fill, Stroke: test.edge, Label: test.label, Name: test.name, Weight: test.weight, Centered: test.centered}, st.PaintForRegion(test.kind, false), test.kind)
	}
	assert.Equal(t, st.Stroke, st.PaintForRegion("text", true).Stroke)
	assert.Equal(t, st.Stroke, st.PaintForRegion("header", true).Stroke)
	assert.Equal(t, "none", st.PaintForRegion("divider", false).Fill)
	assert.False(t, NeutralStyle().PaintForRegion("primary-action", false).Centered)
}

func TestPaintForCollapsedRegionKeepsTheParentStripFinish(t *testing.T) {
	for _, style := range []Style{NeutralStyle(), FromTheme(design.Theme{Surface: "#102030", Text: "#f0e0d0", Accent: "#00aa66"})} {
		assert.Equal(t, RegionPaint{Fill: style.Fill, Stroke: style.Stroke, Label: style.LabelFill, Name: style.NameFill}, style.PaintForCollapsedRegion())
	}
}
