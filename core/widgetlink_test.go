// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package core

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/c65llc/starboard/internal/config"
)

const linkContract = "brand/design-system/generated/json/tokens.json"

// linkProject is widgetProject linked to a design system whose contract
// holds tokens.
func linkProject(t *testing.T, tokens string) Files {
	t.Helper()
	f := widgetProject()
	f[config.FileName] += "design:\n  path: brand\n"
	f["brand/airframe.yaml"] = readFixture(t, "airframe.yaml")
	f[linkContract] = `{"version": 1, "tokens": {` + tokens + `}}`
	return f
}

//nolint:gosec // G101: design tokens, not credentials
const priceCardTokens = `
  "surface-raised": {"type": "color", "value": "#fff"},
  "price-card-card-surface": {"type": "color", "value": "#fff", "widget": "price-card"},
  "price-card-name-text": {"type": "color", "value": "#000", "widget": "price-card"},
  "price-card-card-text": {"type": "color", "value": "#000", "widget": "other"}`

func TestLinkWidget(t *testing.T) {
	f := linkProject(t, priceCardTokens)
	f[screensFile] = strings.Replace(f[screensFile],
		"{region: name, kind: header, label: Plan name}",
		"{region: name, kind: header, label: Plan name, style: {text: accent, border: border}}", 1)
	got, err := LinkWidget(f, "price-card")
	require.NoError(t, err)
	out := got.Files[screensFile]
	assert.Contains(t, out, "tokens: price-card")
	assert.Contains(t, out, "surface: price-card-card-surface")
	assert.Contains(t, out, "text: price-card-name-text")
	// A role with no declared token keeps its pick.
	assert.Contains(t, out, "border: border")
	// The instance on the screen is untouched.
	assert.Contains(t, out, "widget: price-card")

	// price-card-card-surface and price-card-name-text are picked; the
	// other widget's token is not price-card's to report.
	fsys, p, err := loadClean(f)
	require.NoError(t, err)
	plan, err := PlanLink(p, fsys, "price-card")
	require.NoError(t, err)
	assert.Equal(t, 2, plan.Picks)
	assert.True(t, plan.SetsTokens)
	assert.Empty(t, plan.Unpicked)

	// Linking again changes nothing.
	f[screensFile] = out
	again, err := LinkWidget(f, "price-card")
	require.NoError(t, err)
	assert.Empty(t, again.Files)
}

func TestLinkWidgetListItemsAndInstances(t *testing.T) {
	f := linkProject(t, `
  "row-plans-item-surface": {"type": "color", "value": "#fff", "widget": "row"},
  "row-inner-surface": {"type": "color", "value": "#fff", "widget": "row"}`)
	f[screensFile] = `screens: {}
widgets:
  price-card:
    title: Price card
    layout:
      - region: inner
        kind: section
        style: {surface: x}
        children:
          - {region: name, kind: header, label: Plan name}
  row:
    title: Row
    layout:
      - region: root
        kind: column
        children:
          - region: plans
            kind: list
            item:
              kind: section
              style: {surface: x}
              children:
                - region: nested
                  kind: list
                  item: {kind: section, style: {surface: x}}
          - region: inner
            kind: section
            style: {surface: x}
          - region: embedded
            widget: price-card
`
	got, err := LinkWidget(f, "row")
	require.NoError(t, err)
	out := got.Files[screensFile]
	assert.Contains(t, out, "surface: row-plans-item-surface")
	assert.Contains(t, out, "surface: row-inner-surface")
	// The price card's own inner region keeps its pick.
	assert.Equal(t, 1, strings.Count(out, "surface: row-inner-surface"))
	assert.Equal(t, 2, strings.Count(out, "surface: x"), "the price card and the nameless nested item keep theirs")
}

func TestLinkWidgetErrors(t *testing.T) {
	declared := linkProject(t, priceCardTokens)
	for _, c := range []struct {
		name  string
		files Files
		id    string
		want  error
	}{
		{"not loaded", func() Files { f := linkProject(t, priceCardTokens); f[screensFile] += "  broken: 3\n"; return f }(), "price-card", ErrNotLoaded},
		{"unknown widget", declared, "nope", ErrUnknownWidget},
		{"no design", widgetProject(), "price-card", ErrNoContract},
		{"no contract", func() Files {
			f := linkProject(t, "")
			delete(f, linkContract)
			return f
		}(), "price-card", ErrNoContract},
		{"not declared", linkProject(t, `"surface-raised": {"type": "color", "value": "#fff"}`), "price-card", ErrNotDeclared},
	} {
		t.Run(c.name, func(t *testing.T) {
			_, err := LinkWidget(c.files, c.id)
			require.ErrorIs(t, err, c.want)
		})
	}
	_, err := LinkWidget(Files{}, "price-card")
	require.Error(t, err)
}

func TestPlanLinkReportsUnpickedTokens(t *testing.T) {
	f := linkProject(t, priceCardTokens+`,
  "price-card-gone-surface": {"type": "color", "value": "#fff", "widget": "price-card"}`)
	f[screensFile] = strings.Replace(f[screensFile],
		"{region: name, kind: header, label: Plan name}",
		"{region: name, kind: header, label: Plan name, style: {text: accent}}", 1)
	fsys, p, err := loadClean(f)
	require.NoError(t, err)
	plan, err := PlanLink(p, fsys, "price-card")
	require.NoError(t, err)
	assert.Equal(t, []string{"price-card-gone-surface"}, plan.Unpicked, "a declared token no pick reads, and link adds none")

	// Once linked, it is still reported, and there is nothing to do.
	res, err := Edit(f, plan.Ops)
	require.NoError(t, err)
	f[screensFile] = res.Files[screensFile]
	fsys, p, err = loadClean(f)
	require.NoError(t, err)
	plan, err = PlanLink(p, fsys, "price-card")
	require.NoError(t, err)
	assert.Empty(t, plan.Ops)
	assert.Zero(t, plan.Picks)
	assert.False(t, plan.SetsTokens)
	assert.Equal(t, []string{"price-card-gone-surface"}, plan.Unpicked)
}
