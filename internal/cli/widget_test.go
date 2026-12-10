// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package cli

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const linkScreens = `screens:
  plans.home:
    title: Plans
    area: plans
    presentation: root
    layout:
      - {region: pro, widget: price-card}
widgets:
  price-card:
    title: Price card
    layout:
      - region: card
        kind: section
        style: {surface: surface}
        children:
          - {region: name, kind: header, label: Plan name}
`

func linkProject(t *testing.T, tokens string) string {
	t.Helper()
	dir := t.TempDir()
	write(t, dir, map[string]string{
		"starboard.yaml":          "version: 1\nplatforms:\n  web:\n    formFactors: [web-wide]\nareas: [plans]\ndesign:\n  path: brand\n  contract: tokens.json\n",
		"docs/flows/screens.yaml": linkScreens,
		"brand/tokens.json":       `{"version": 1, "tokens": {"surface": {"type": "color", "value": "#fff"}` + tokens + `}}`,
	})
	return dir
}

func TestWidgetLink(t *testing.T) {
	dir := linkProject(t, `, "price-card-card-surface": {"type": "color", "value": "#fff", "widget": "price-card"}`)

	code, out, errOut := run("--dir", dir, "widget", "link", "--dry-run", "price-card")
	assert.Equal(t, 0, code, errOut)
	assert.Equal(t, "docs/flows/screens.yaml\n", out)
	assert.Equal(t, linkScreens, read(t, dir, "docs/flows/screens.yaml"), "a dry run writes nothing")

	code, out, errOut = run("--dir", dir, "widget", "link", "price-card")
	assert.Equal(t, 0, code, errOut)
	assert.Equal(t, "docs/flows/screens.yaml\n", out)
	got := read(t, dir, "docs/flows/screens.yaml")
	assert.Contains(t, got, "surface: price-card-card-surface")
	assert.Contains(t, got, "tokens: price-card")

	code, out, _ = run("--dir", dir, "widget", "link", "price-card")
	assert.Equal(t, 0, code)
	assert.Empty(t, out, "a linked widget changes nothing")
}

func TestWidgetLinkRefuses(t *testing.T) {
	dir := linkProject(t, "")
	code, _, errOut := run("--dir", dir, "widget", "link", "price-card")
	assert.Equal(t, 1, code)
	assert.Contains(t, errOut, "declares no tokens for the widget price-card")

	code, _, errOut = run("--dir", dir, "widget", "link", "nope")
	assert.Equal(t, 1, code)
	assert.Contains(t, errOut, "nope")

	code, _, errOut = run("--dir", dir, "widget", "link")
	assert.Equal(t, 2, code)
	assert.Contains(t, errOut, "widget link takes one widget ID")

	code, _, _ = run("--dir", filepath.Join(dir, "missing"), "widget", "link", "price-card")
	assert.Equal(t, 2, code)

	write(t, dir, map[string]string{"docs/flows/screens.yaml": linkScreens + "  broken: 3\n"})
	code, _, errOut = run("--dir", dir, "widget", "link", "price-card")
	assert.Equal(t, 1, code)
	assert.NotEmpty(t, errOut)
}

func TestWidgetLinkWriteFails(t *testing.T) {
	if os.Getuid() == 0 {
		t.Skip("root writes read-only files")
	}
	dir := linkProject(t, `, "price-card-card-surface": {"type": "color", "value": "#fff", "widget": "price-card"}`)
	flows := filepath.Join(dir, "docs", "flows")
	require.NoError(t, os.Chmod(filepath.Join(flows, "screens.yaml"), 0o400))
	require.NoError(t, os.Chmod(flows, 0o500))       //nolint:gosec // G302: the test needs an unwritable folder
	t.Cleanup(func() { _ = os.Chmod(flows, 0o750) }) //nolint:gosec // G302: restore it for TempDir's cleanup
	code, _, errOut := run("--dir", dir, "widget", "link", "price-card")
	assert.Equal(t, 2, code)
	assert.Contains(t, errOut, "starboard: ")
}
