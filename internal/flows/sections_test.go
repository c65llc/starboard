// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package flows

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const sectioned = `
Near @c.d.

***

---

` + "```starboard-flow\n@a.b\n  #go -> @e.f\n```" + `

---

1. Tap @a.b#go.
   - Or @g.h.
2. Read
   @e.f.
`

func TestParseSections(t *testing.T) {
	f := parseOK(t, fm+sectioned)
	assert.True(t, f.HasSections)
	assert.True(t, f.HasDiagram)
	assert.Equal(t, "Near @c.d.\n\n***", f.Description)
	require.Len(t, f.Path.Places, 2)
	assert.Equal(t, 15, f.Path.Places[0].Line)
	assert.Equal(t, []string{"a.b", "c.d", "e.f", "g.h"}, f.Screens())
	assert.Equal(t, []Ref{
		{Screen: "c.d", Line: 8},
		{Screen: "a.b", Line: 15, InDiagram: true},
		{Screen: "a.b", Region: "go", Line: 16, InDiagram: true},
		{Screen: "e.f", Line: 16, InDiagram: true},
		{Screen: "a.b", Region: "go", Line: 21},
		{Screen: "g.h", Line: 22},
		{Screen: "e.f", Line: 24},
	}, f.Refs)
	require.Len(t, f.Steps, 2)
	assert.Equal(t, 21, f.Steps[0].Line)
	assert.Equal(t, []string{"Or @g.h."}, f.Steps[0].Branches)
	assert.Equal(t, "Read @e.f.", f.Steps[1].Text)
}

func TestParseEmptySections(t *testing.T) {
	f := parseOK(t, fm+"\n---\n\n```starboard-flow\n```\n")
	assert.True(t, f.HasSections)
	assert.False(t, f.HasDiagram, "an empty path shows nothing yet")
	assert.Empty(t, f.Steps)
	assert.Empty(t, f.Description)
	f = parseOK(t, fm+"\n---\n```starboard-flow\n```\n---\n\n## Steps\n\n1. Go.\n")
	assert.Len(t, f.Steps, 1, "a Steps heading is allowed; fmt drops it")
}

func TestSectionsOutOfPlace(t *testing.T) {
	const block = "```starboard-flow\n@a.b\n```\n"
	for name, tc := range map[string]struct {
		body, want string
		line       int
	}{
		"no break before": {"Text.\n" + block, "put a --- line between the description and the starboard-flow block", 8},
		"nothing before":  {block, "put a --- line between the description and the starboard-flow block", 7},
		"no break after":  {"---\n" + block + "1. Go.\n", "put a --- line between the starboard-flow block and the steps", 11},
		"second block":    {"---\n" + block + "---\n1. Go.\n" + block, "a flow has one starboard-flow block; the first is on line 8", 13},
		"never closed":    {"---\n```starboard-flow\n@a.b\n", "the starboard-flow block is never closed", 8},
		"text after":      {"---\n" + block + "---\n1. Go.\n\nMore.\n", "the last section holds only the numbered steps; move this text to the description", 14},
		"a heading":       {"---\n" + block + "---\n1. Go.\n## Notes\n", "the last section holds only the numbered steps; move this text to the description", 13},
		"no list":         {"---\n" + block + "---\nGo.\n", "the last section holds only the numbered steps; move this text to the description", 12},
		"a bad line":      {"---\n```starboard-flow\nhome\n```\n", `start a block with a @screen or a "quoted moment", not home`, 9},
	} {
		_, ds := Parse([]byte(fm + tc.body))
		require.NotEmpty(t, ds, name)
		assert.Equal(t, "flow-section-invalid", ds[0].Rule, name)
		assert.Equal(t, tc.want, ds[0].Message, name)
		assert.Equal(t, tc.line, ds[0].Line, name)
	}
}

func TestReadAndRenumberSteps(t *testing.T) {
	steps := ReadSteps(strings.Split("9. Nine\n   wraps\n\n   - or\n\n10. Ten\n    - or", "\n"))
	require.Len(t, steps, 2)
	assert.Equal(t, []string{"9. Nine", "   wraps", "", "   - or"}, steps[0].Lines)
	assert.Equal(t, []string{"10. Nine", "    wraps", "", "    - or"}, Renumber(steps[0].Lines, 10))
	assert.Equal(t, []string{"9. Ten", "   - or"}, Renumber(steps[1].Lines, 9))
	assert.Equal(t, []string{"2) Ten", " x"}, Renumber([]string{"10) Ten", " x"}, 2))
}

func migrate(t *testing.T, body string) string {
	t.Helper()
	out, isChanged, err := MigrateFile([]byte(fm + body))
	require.NoError(t, err)
	assert.True(t, isChanged)
	got := strings.TrimPrefix(string(out), fm)
	_, ds := Parse(out)
	assert.Empty(t, ds)
	again, isChanged, err := MigrateFile(out)
	require.NoError(t, err)
	assert.False(t, isChanged)
	assert.Equal(t, out, again)
	return got
}

func TestMigrate(t *testing.T) {
	got := migrate(t, `
**Goal:** join.

`+"```mermaid"+`
flowchart TD
  %% how people get in
  home["@home.trips"] -->|"@home.trips#join"| join("@sharing.join~new");
  join -->|Wrong<br/>code| bad{Not #quot;found#quot;} -- again --> join
  join ==> done
  alone["@trip.day"]
`+"```"+`


Between.

## Steps

First:

1. Tap @home.trips#join.
2. Type it.
   - Or not.

## Platform adaptations

`+"```text\n\n\nkept\n```"+`
`)
	assert.Equal(t, `
**Goal:** join.

Between.

First:

## Platform adaptations

`+"```text\n\n\nkept\n```"+`

---

`+"```starboard-flow"+`
@home.trips
  #join -> @sharing.join~new

@sharing.join~new
  -> "Not \"found\"" when "Wrong code"
  -> "done"

"Not \"found\""
  -> @sharing.join~new when "again"

@trip.day

// how people get in
`+"```"+`

---

1. Tap @home.trips#join.
2. Type it.
   - Or not.
`, got)
}

func TestMigrateWithoutDiagramOrSteps(t *testing.T) {
	const block = "\n---\n\n```starboard-flow\n```\n"
	assert.Equal(t, block+"\n---\n\n1. Go.\n", migrate(t, "\n## Steps\n\n1. Go.\n"))
	assert.Equal(t, "\nText.\n"+block, migrate(t, "\nText.\n\n## Steps\n"))
	assert.Equal(t, "\n## Next\n\n1. Not a step.\n"+block, migrate(t, "\n## Steps\n\n## Next\n\n1. Not a step.\n"))
	assert.Equal(t, "\n```text\n## Steps\n```\n"+block, migrate(t, "\n```text\n## Steps\n```\n"))
	assert.Equal(t, "\n---\n\n```starboard-flow\n@a.b\n```\n", migrate(t, "```mermaid\ngraph\na[\"@a.b\"]\n"), "an unclosed diagram runs to the end")
}

func TestMigrateKeepsFencedBlocksWhole(t *testing.T) {
	const block = "\n---\n\n```starboard-flow\n```\n"
	const steps = "1. Run this:\n\n   ```sh\n   # sample\n\n1. not a step\n   ```\n\n2. Go on.\n"
	assert.Equal(t, block+"\n---\n\n"+steps, migrate(t, "\n## Steps\n\n"+steps), "a step's code is part of the step")
	assert.Equal(t, "\n```text\n1. Not a step.\n# Nor a heading\n```\n"+block+"\n---\n\n1. Go.\n",
		migrate(t, "\n## Steps\n\n```text\n1. Not a step.\n# Nor a heading\n```\n\n1. Go.\n"), "code before the list stays in the description")
}

func TestMigrateRefuses(t *testing.T) {
	chart := func(lines string) string { return fm + "```mermaid\nflowchart TD\n" + lines + "\n```\n" }
	for src, want := range map[string]string{
		"text": "it has no front matter between --- lines",
		fm + "## Steps\n\n```text\n1. Not a step.\n": "its code block ```text is never closed, and would hide the flow; close it first",
		chart("a --> b") + "```mermaid\n```\n":       "it has more than one diagram; merge them into one first",
		fm + "```mermaid\nsequenceDiagram\n```\n":    "its diagram is not a plain flowchart: sequenceDiagram",
		chart("subgraph x"):                          "line 2 of its diagram is not a screen, a moment or an arrow between them: subgraph x",
		chart("a --> [b]"):                           "line 2 of its diagram is not a screen, a moment or an arrow between them: a --> [b]",
		chart("a[x)"):                                "line 2 of its diagram is not a screen, a moment or an arrow between them: a[x)",
		chart("%%{init: {}}%%"):                      "line 2 of its diagram is not a screen, a moment or an arrow between them: %%{init: {}}%%",
		chart(`a["Open @a.b"]`):                      "its diagram has a box that is more than one screen's reference: Open @a.b",
		chart(`a["@a.b"] -->|"@c.d#x"| b["@c.d"]`):   "its diagram has an arrow from @a.b labelled @c.d#x, which is not a region of that screen",
	} {
		_, _, err := MigrateFile([]byte(src))
		assert.EqualError(t, err, want, src)
	}
}
