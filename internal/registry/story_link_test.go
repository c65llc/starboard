// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package registry

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestStoryLinksPreferTheWidgetRootBeforeDefinitionMetadata(t *testing.T) {
	source := `widgets:
  card:
    title: Card
    story: components-card--default
    layout:
      - region: root
        kind: text
        story: components-card-root--text
screens:
  plans.home:
    title: Plans
    area: plans
    presentation: root
    layout:
      - {region: first, widget: card}
      - {region: second, widget: card, story: components-card--compact}
`
	parsed, diags := Parse([]byte(source))
	require.Empty(t, diags)
	layout := parsed.Screens["plans.home"].Layout
	require.Equal(t, "components-card-root--text", layout[0].Story)
	require.Empty(t, layout[0].AuthoredInstanceProperties().Story)
	require.Equal(t, "components-card--compact", layout[1].Story)
	require.Equal(t, "components-card--compact", layout[1].AuthoredInstanceProperties().Story)
	for _, invalid := range []string{"42", "''", "null"} {
		_, diags := Parse([]byte(strings.Replace(source, "story: components-card--default", "story: "+invalid, 1)))
		require.NotEmpty(t, diags)
		require.Equal(t, "schema-invalid", diags[0].Rule)
	}
}
