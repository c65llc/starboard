// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package generate

import (
	"regexp"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/c65llc/starboard/internal/project"
)

const flowScreens = `screens:
  home.main:
    title: Home
    area: home
    presentation: root
    formFactors: [phone]
    layout:
      - {region: open, kind: action, label: Open the page, to: home.page}
      - {region: bare, kind: action}
    layouts:
      phone:
        - {region: extra, kind: action, label: Phone only, to: home.page}
        - {region: open, kind: action, label: Open, to: home.page}
  home.page:
    title: Page
    area: home
    presentation: push
    states: [full, empty]
`

func flowProject(t *testing.T, flow string) (*project.Project, project.MemFS) {
	t.Helper()
	return memProject(t, map[string]string{
		"starboard.yaml":           "version: 1\nareas: [home]\nformFactors:\n  phone: {width: 390, height: 844}\nplatforms:\n  ios: {formFactors: [phone]}\n",
		"docs/flows/screens.yaml":  flowScreens,
		"docs/flows/flows/look.md": flow,
	})
}

const lookFlow = "---\nid: look\ntitle: Look [around]\nstatus: proposed\nentry: home.main\n---\n\n---\n\n```starboard-flow\n" +
	"\"Asleep\"\n  -> @home.main\n\n" +
	"@home.main\n  #open -> @home.page~empty when \"there is one\"\n  #extra -> @home.page\n  #bare -> \"Asleep\"\n```\n"

// TestFlowPages: flows.md shows each flow's picture, from its entry, with
// screens and regions named as the app names them.
func TestFlowPages(t *testing.T) {
	p, _ := flowProject(t, lookFlow)
	out := All(p)
	assert.Equal(t, header+"\n# Flows\n\n## [Look \\[around\\]](../flows/look.md)\n\n![Look \\[around\\]](flows/look.svg)\n",
		string(out["docs/flows/generated/flows.md"]))
	svg := string(out["docs/flows/generated/flows/look.svg"])
	var said []string
	for _, m := range regexp.MustCompile(`<text class="(title|ref|exit)"[^>]*>([^<]*)<`).FindAllStringSubmatch(svg, -1) {
		said = append(said, m[1]+" "+m[2])
	}
	assert.Equal(t, []string{
		"title Home", "ref @home.main", "exit Open the page when there…", "exit Phone only", "exit bare",
		"title Asleep", "exit Then",
		"title Page", "ref @home.page~empty",
		"title Page", "ref @home.page",
	}, said)
	assert.True(t, Owned(p, "docs/flows/generated/flows.md"))
	assert.True(t, Owned(p, "docs/flows/generated/flows/gone.svg"))
	assert.False(t, Owned(p, "docs/flows/generated/flows/deeper/x.svg"))
	assert.False(t, Owned(p, "docs/flows/generated/flows/notes.md"))
}

// TestFlowOfAnUnknownScreen: what lint reports is still drawn, by its ID.
func TestFlowOfAnUnknownScreen(t *testing.T) {
	p, _ := flowProject(t, strings.ReplaceAll(lookFlow, "@home.main\n  #open", "@home.gone\n  #open"))
	svg := string(All(p)["docs/flows/generated/flows/look.svg"])
	assert.Contains(t, svg, ">home.gone<")
	assert.Contains(t, svg, ">open when there is one<")
}

// TestNoFlowPages: without a path to draw there is no flows.md, one that
// generate wrote before is removed, and the project's own is left alone.
func TestNoFlowPages(t *testing.T) {
	const page = "docs/flows/generated/flows.md"
	p, m := flowProject(t, "---\nid: look\ntitle: Look\nstatus: proposed\nentry: home.main\n---\n\n## Steps\n\n1. Open @home.main.\n")
	want := All(p)
	assert.NotContains(t, want, page)
	assert.False(t, Owned(p, page))
	for name, text := range map[string]bool{"# My flows\n": false, header + "\n# Flows\n": true} {
		m[page] = []byte(name)
		changes, err := Diff(p, want)
		require.NoError(t, err)
		if text {
			assert.Contains(t, changes, Change{page, Extra})
		} else {
			assert.NotContains(t, changes, Change{page, Extra})
		}
	}
}
