// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package core

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const sectionedHead = "---\nid: add-activity\ntitle: Add an activity\nstatus: proposed\nentry: trip.timeline\n---\n"

const sectionedBody = `
Adds one thing.

---

` + "```starboard-flow" + `
// Start here.
@trip.timeline
  #add-activity -> @activity.editor

@activity.editor
  #save -> @trip.timeline
  #name -> "Too long"
` + "```" + `

---

1. On @trip.timeline, tap
   @trip.timeline#add-activity.
2. Fill in @activity.editor#name.
   - Or @activity.editor#save at once.
`

func sectionedProject(t *testing.T) Files {
	t.Helper()
	f := editProject(t)
	f[addFlowFile] = sectionedHead + sectionedBody
	return f
}

func editFlow(t *testing.T, f Files, op string, value any) string {
	t.Helper()
	got, err := Edit(f, []EditOp{{Op: op, Flow: "add-activity", Value: value}})
	require.NoError(t, err)
	return strings.TrimPrefix(got.Files[addFlowFile], sectionedHead)
}

func TestModelGivesAFlowsSections(t *testing.T) {
	m, err := Model(sectionedProject(t))
	require.NoError(t, err)
	fl := m.Flows[0]
	assert.True(t, fl.HasSections)
	assert.Equal(t, "Adds one thing.", fl.Description)
	require.Len(t, fl.Path.Places, 3)
	assert.Equal(t, []string{"Start here."}, fl.Path.Places[0].Comments)
	assert.Equal(t, "Too long", fl.Path.Places[2].Moment)
}

func TestSetFlowPathWritesWhatModelGives(t *testing.T) {
	f := sectionedProject(t)
	m, err := Model(f)
	require.NoError(t, err)
	assert.Empty(t, editFlow(t, f, "setFlowPath", m.Flows[0].Path), "an unchanged path changes nothing")

	got := editFlow(t, f, "setFlowPath", jsonValue(t, `{"places":[
		{"screen":"trip.timeline","moves":[{"region":"add-activity","to":{"moment":"A pause"},"when":"it is late"}]}]}`))
	assert.Contains(t, got, "```starboard-flow\n@trip.timeline\n  #add-activity -> \"A pause\" when \"it is late\"\n```")
	assert.Contains(t, got, "Adds one thing.")
	assert.Contains(t, got, "2. Fill in")
}

func TestSetFlowStepsKeepsUnchangedLines(t *testing.T) {
	got := editFlow(t, sectionedProject(t), "setFlowSteps", jsonValue(t, `[
		{"text":"Open  the app.","branches":["Or not.",""]},
		{"text":"On @trip.timeline, tap @trip.timeline#add-activity.","branches":[]}]`))
	assert.True(t, strings.HasSuffix(got, "\n---\n\n1. Open the app.\n   - Or not.\n2. On @trip.timeline, tap\n   @trip.timeline#add-activity.\n"), got)

	got = editFlow(t, sectionedProject(t), "setFlowSteps", []any{})
	assert.True(t, strings.HasSuffix(got, "\"Too long\"\n```\n"), "no steps, no section after the path")
}

func TestSetFlowStepsKeepsTheCodeUnderEachStep(t *testing.T) {
	step := func(n, text, code string) string {
		return n + ". " + text + "\n   ```sh\n   " + code + "\n   ```\n"
	}
	f := sectionedProject(t)
	head, _, _ := strings.Cut(f[addFlowFile], "1. On")
	f[addFlowFile] = head + step("1", "Run it.", "first") + "2. Wait  a bit.\n" + step("3", "Run it.", "second")
	texts := func(all ...string) []any {
		var out []any
		for _, text := range all {
			out = append(out, map[string]any{"text": text, "branches": []any{}})
		}
		return out
	}
	for name, tc := range map[string]struct {
		steps []any
		want  string
	}{
		"one added":            {texts("Run it.", "Wait a bit.", "Run it.", "Done."), step("1", "Run it.", "first") + "2. Wait  a bit.\n" + step("3", "Run it.", "second") + "4. Done.\n"},
		"the first removed":    {texts("Wait a bit.", "Run it."), "1. Wait  a bit.\n" + step("2", "Run it.", "second")},
		"the last removed":     {texts("Run it.", "Wait a bit."), step("1", "Run it.", "first") + "2. Wait  a bit.\n"},
		"the middle one moved": {texts("Wait a bit.", "Run it.", "Run it."), "1. Wait  a bit.\n" + step("2", "Run it.", "first") + step("3", "Run it.", "second")},
		"one changed":          {texts("Run it now.", "Wait a bit.", "Run it."), step("1", "Run it now.", "first") + "2. Wait  a bit.\n" + step("3", "Run it.", "second")},
	} {
		got := editFlow(t, f, "setFlowSteps", tc.steps)
		_, got, _ = strings.Cut(got, "```\n\n---\n\n")
		assert.Equal(t, tc.want, got, name)
	}
}

func TestSetFlowDescription(t *testing.T) {
	got := editFlow(t, sectionedProject(t), "setFlowDescription", "\r\n# New\r\n\r\n***\r\n")
	assert.True(t, strings.HasPrefix(got, "\n# New\n\n***\n\n---\n\n```starboard-flow\n"), got)
	got = editFlow(t, sectionedProject(t), "setFlowDescription", " \n")
	assert.True(t, strings.HasPrefix(got, "\n---\n\n```starboard-flow\n"), got)
}

func TestMigrateFlow(t *testing.T) {
	f := editProject(t)
	f[addFlowFile] = sectionedHead + "\nAdds one thing.\n\n```mermaid\nflowchart TD\na[\"@trip.timeline\"] -->|\"@trip.timeline#add-activity\"| b[\"@activity.editor\"]\n```\n\n## Steps\n\n1. Go.\n"
	want := "\nAdds one thing.\n\n---\n\n```starboard-flow\n@trip.timeline\n  #add-activity -> @activity.editor\n```\n\n---\n\n1. Go.\n"
	assert.Equal(t, want, editFlow(t, f, "migrateFlow", nil))
	f[addFlowFile] = sectionedHead + want
	assert.Empty(t, editFlow(t, f, "migrateFlow", nil), "a flow with sections stays as it is")
}

func TestFlowSectionErrors(t *testing.T) {
	const block = "```starboard-flow\n@a.b\n```"
	for name, tc := range map[string]struct {
		body, op string
		value    any
		want     string
	}{
		"older format":   {"\n## Steps\n", "setFlowSteps", []any{}, "flow add-activity is in the older format; convert it first with migrateFlow or starboard migrate flows"},
		"cannot convert": {"```mermaid\npie\n```\n", "migrateFlow", nil, "flow add-activity cannot be converted: its diagram is not a plain flowchart: pie"},
		"out of place":   {block, "setFlowSteps", []any{}, "flow add-activity: put a --- line between the description and the starboard-flow block"},
		"not text":       {sectionedBody, "setFlowDescription", 3, "a flow's description must be a string"},
		"another block":  {sectionedBody, "setFlowDescription", block, "flow add-activity: the text would be read as another section; take the starboard-flow block and unclosed fences out of it"},
		"unclosed":       {sectionedBody, "setFlowDescription", "```\nx", "flow add-activity: the text would be read as another section; take the starboard-flow block and unclosed fences out of it"},
		"unknown key":    {sectionedBody, "setFlowPath", map[string]any{"nodes": 1}, `flow add-activity: json: unknown field "nodes"`},
		"not JSON":       {sectionedBody, "setFlowPath", func() {}, "flow add-activity: json: unsupported type: func()"},
		"bad place":      {sectionedBody, "setFlowPath", map[string]any{"places": []any{map[string]any{"screen": "Trip"}}}, `flow add-activity: start a block with a @screen or a "quoted moment", not @Trip`},
		"unread line":    {strings.Replace(sectionedBody, "  #", "  =", 1), "setFlowPath", map[string]any{"places": []any{}}, "write a move as #region -> @screen"},
		"empty step":     {sectionedBody, "setFlowSteps", []any{map[string]any{"text": " "}}, "flow add-activity: step 1 says nothing; write what the person does, or remove it"},
	} {
		f := editProject(t)
		f[addFlowFile] = sectionedHead + tc.body
		_, err := Edit(f, []EditOp{{Op: tc.op, Flow: "add-activity", Value: tc.value}})
		require.ErrorIs(t, err, ErrBadEdit, name)
		assert.ErrorContains(t, err, tc.want, name)
	}
	_, err := Edit(editProject(t), []EditOp{{Op: "setFlowPath", Flow: "nope"}})
	assert.ErrorIs(t, err, ErrUnknownFlow)
}

func TestRenamesFollowAPath(t *testing.T) {
	got, err := Edit(sectionedProject(t), []EditOp{{Op: "renameScreen", Screen: "activity.editor", To: "activity.form"}})
	require.NoError(t, err)
	flow := got.Files[addFlowFile]
	assert.Contains(t, flow, "  #add-activity -> @activity.form\n")
	assert.Contains(t, flow, "\n@activity.form\n  #save -> @trip.timeline\n")

	f := sectionedProject(t)
	got, err = Edit(f, []EditOp{{Op: "renameRegion", Screen: "activity.editor", Path: "layout[1]", To: "keep"}})
	require.NoError(t, err)
	flow = got.Files[addFlowFile]
	assert.Contains(t, flow, "  #keep -> @trip.timeline\n")
	assert.Contains(t, flow, "@activity.editor#keep at once")
	assert.Contains(t, flow, "  #add-activity -> @activity.editor\n")
}
