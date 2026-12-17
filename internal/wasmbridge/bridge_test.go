// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package wasmbridge

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"github.com/rogpeppe/go-internal/txtar"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/c65llc/starboard/core"
	"github.com/c65llc/starboard/internal/mcp"
)

// trip is core/testdata/trip.txtar as Files.
func trip(t *testing.T) core.Files {
	t.Helper()
	a, err := txtar.ParseFile(filepath.Join("..", "..", "core", "testdata", "trip.txtar"))
	require.NoError(t, err)
	f := core.Files{}
	for _, file := range a.Files {
		f[file.Name] = string(file.Data)
	}
	return f
}

// call runs Call with args marshalled and returns the decoded envelope.
func call(t *testing.T, fn string, args any) (ok bool, value json.RawMessage, msg string) {
	t.Helper()
	in, err := json.Marshal(args)
	require.NoError(t, err)
	var out struct {
		OK    bool            `json:"ok"`
		Value json.RawMessage `json:"value"`
		Error string          `json:"error"`
	}
	require.NoError(t, json.Unmarshal([]byte(Call(fn, string(in))), &out))
	return out.OK, out.Value, out.Error
}

// want marshals v as core's result would be on the wire.
func want(t *testing.T, v any, err error) string {
	t.Helper()
	require.NoError(t, err)
	b, err := json.Marshal(v)
	require.NoError(t, err)
	return string(b)
}

func TestNamesAreTheBridge(t *testing.T) {
	assert.Equal(t, []string{"init", "lint", "format", "generate", "fix", "render", "model", "walkthrough", "edit", "scope", "renderMany", "renderLayout", "agentTools", "agentCall", "linkWidget", "renderWidget", "renderWidgetLayout", "scene", "widgetScene", "playMotion"}, Names)
}

func TestEachFunctionMatchesCore(t *testing.T) {
	f := trip(t)
	lint, lerr := core.Lint(f, true)
	format, ferr := core.Format(f)
	gen, gerr := core.Generate(f)
	fix, xerr := core.Fix(f)
	svg, rerr := core.Render(f, "trip.timeline", "phone", nil)
	lit, lerr2 := core.RenderHighlighted(f, "trip.timeline", "phone", "add-activity", nil)
	many, nerr := core.RenderMany(f, []core.RenderReq{{Screen: "trip.timeline", FormFactor: "phone"}, {Screen: "nope", FormFactor: "phone"}}, nil)
	layout, yerr := core.RenderLayout(f, "trip.timeline", "phone", nil)
	model, merr := core.Model(f)
	walk, werr := core.Walkthrough(f, "add-activity", "phone", nil)
	ops := []core.EditOp{{Op: "set", Screen: "trip.timeline", Key: "title", Value: "Days"}}
	edit, eerr := core.Edit(f, ops)
	scope, serr := core.Scope(f)

	cases := []struct {
		fn   string
		args map[string]any
		want string
	}{
		{"lint", map[string]any{"files": f, "strict": true}, want(t, lint, lerr)},
		{"format", map[string]any{"files": f}, want(t, format, ferr)},
		{"generate", map[string]any{"files": f}, want(t, gen, gerr)},
		{"fix", map[string]any{"files": f}, want(t, fix, xerr)},
		{"render", map[string]any{"files": f, "screen": "trip.timeline", "formFactor": "phone"}, want(t, svg, rerr)},
		{"render", map[string]any{"files": f, "screen": "trip.timeline", "formFactor": "phone", "region": "add-activity"}, want(t, lit, lerr2)},
		{"renderMany", map[string]any{"files": f, "requests": []map[string]any{{"screen": "trip.timeline", "formFactor": "phone"}, {"screen": "nope", "formFactor": "phone"}}}, want(t, many, nerr)},
		{"renderLayout", map[string]any{"files": f, "screen": "trip.timeline", "formFactor": "phone"}, want(t, layout, yerr)},
		{"model", map[string]any{"files": f}, want(t, model, merr)},
		{"walkthrough", map[string]any{"files": f, "flow": "add-activity", "formFactor": "phone"}, want(t, walk, werr)},
		{"edit", map[string]any{"files": f, "ops": ops}, want(t, edit, eerr)},
		{"scope", map[string]any{"files": f}, want(t, scope, serr)},
	}
	for _, c := range cases {
		t.Run(c.fn, func(t *testing.T) {
			ok, value, msg := call(t, c.fn, c.args)
			require.True(t, ok, msg)
			assert.JSONEq(t, c.want, string(value))
		})
	}
}

func TestLintStrictDefaultsToFalse(t *testing.T) {
	f := trip(t)
	res, err := core.Lint(f, false)
	ok, value, _ := call(t, "lint", map[string]any{"files": f})
	require.True(t, ok)
	assert.JSONEq(t, want(t, res, err), string(value))
}

func TestCoreErrorIsAnErrorEnvelope(t *testing.T) {
	ok, value, msg := call(t, "render", map[string]any{"files": trip(t), "screen": "nope", "formFactor": "phone"})
	assert.False(t, ok)
	assert.Nil(t, value)
	assert.Contains(t, msg, "unknown screen: nope")

	ok, _, msg = call(t, "lint", map[string]any{"files": map[string]string{}})
	assert.False(t, ok)
	assert.Contains(t, msg, "starboard.yaml")
}

func TestBadInputIsAnErrorEnvelope(t *testing.T) {
	for name, tc := range map[string]struct{ fn, arg, want string }{
		"unknown function": {"explode", `{}`, `unknown function "explode"`},
		"not JSON":         {"lint", `{`, "lint: invalid arguments"},
		"unknown field":    {"lint", `{"files":{},"strikt":true}`, `unknown field "strikt"`},
		"trailing data":    {"model", `{"files":{}} {}`, "model: invalid arguments"},
		"trailing brace":   {"model", `{"files":{}}}`, "model: invalid arguments"},
		"trailing bracket": {"model", `{"files":{}} ]`, "model: invalid arguments"},
		"wrong type":       {"render", `{"files":{},"screen":3}`, "render: invalid arguments"},
	} {
		t.Run(name, func(t *testing.T) {
			var out map[string]any
			require.NoError(t, json.Unmarshal([]byte(Call(tc.fn, tc.arg)), &out))
			assert.Equal(t, false, out["ok"])
			assert.Contains(t, out["error"], tc.want)
		})
	}
}

// Every function refuses an argument it does not take.
func TestEveryFunctionRefusesUnknownFields(t *testing.T) {
	for _, fn := range Names {
		ok, _, msg := call(t, fn, map[string]any{"files": map[string]string{}, "bogus": 1})
		assert.False(t, ok, fn)
		assert.Contains(t, msg, fn+`: invalid arguments: json: unknown field "bogus"`)
	}
}

func TestPanicIsAnErrorEnvelope(t *testing.T) {
	saved := funcs["model"]
	t.Cleanup(func() { funcs["model"] = saved })
	funcs["model"] = func([]byte) (any, error) { panic("boom") }

	ok, _, msg := call(t, "model", map[string]any{"files": map[string]string{}})
	assert.False(t, ok)
	assert.Equal(t, "model: internal error: boom", msg)
}

func TestUnencodableValueIsAnErrorEnvelope(t *testing.T) {
	saved := funcs["model"]
	t.Cleanup(func() { funcs["model"] = saved })
	funcs["model"] = func([]byte) (any, error) { return func() {}, nil }

	ok, _, msg := call(t, "model", map[string]any{})
	assert.False(t, ok)
	assert.Contains(t, msg, "model: encoding the result")
}

// themed is trip with the design package's fixture linked under brand/.
func themed(t *testing.T) core.Files {
	t.Helper()
	f := trip(t)
	f["starboard.yaml"] += "design:\n  path: brand\n"
	dir := filepath.Join("..", "design", "testdata")
	for name, src := range map[string]string{
		"brand/airframe.yaml":                            "airframe.yaml",
		"brand/design-system/generated/json/tokens.json": "design-system/generated/json/tokens.json",
	} {
		b, err := os.ReadFile(filepath.Join(dir, src)) //nolint:gosec // a fixture in the design package
		require.NoError(t, err)
		f[name] = string(b)
	}
	return f
}

// The theme argument reaches core on all three render calls and the
// walkthrough, and without it
// the result is core's neutral one.
func TestRenderCallsTakeATheme(t *testing.T) {
	f := themed(t)
	theme := map[string]any{"modes": map[string]string{"appearance": "dark"}}
	core1 := &core.Theme{Modes: map[string]string{"appearance": "dark"}}
	svg, err := core.Render(f, "trip.timeline", "phone", core1)
	require.NoError(t, err)
	lit, err2 := core.RenderHighlighted(f, "trip.timeline", "phone", "add-activity", core1)
	many, err3 := core.RenderMany(f, []core.RenderReq{{Screen: "trip.timeline", FormFactor: "phone"}}, core1)
	layout, err4 := core.RenderLayout(f, "trip.timeline", "phone", core1)
	walk, err6 := core.Walkthrough(f, "add-activity", "phone", core1)
	motion, err7 := core.PlayMotion(f, core1)
	plain, err5 := core.Render(f, "trip.timeline", "phone", nil)
	require.NoError(t, err5)
	assert.NotEqual(t, plain, svg)

	for _, c := range []struct {
		name, fn string
		args     map[string]any
		want     string
	}{
		{"render", "render", map[string]any{"files": f, "screen": "trip.timeline", "formFactor": "phone", "theme": theme}, want(t, svg, err)},
		{"render region", "render", map[string]any{"files": f, "screen": "trip.timeline", "formFactor": "phone", "region": "add-activity", "theme": theme}, want(t, lit, err2)},
		{"renderMany", "renderMany", map[string]any{"files": f, "requests": []map[string]any{{"screen": "trip.timeline", "formFactor": "phone"}}, "theme": theme}, want(t, many, err3)},
		{"renderLayout", "renderLayout", map[string]any{"files": f, "screen": "trip.timeline", "formFactor": "phone", "theme": theme}, want(t, layout, err4)},
		{"walkthrough", "walkthrough", map[string]any{"files": f, "flow": "add-activity", "formFactor": "phone", "theme": theme}, want(t, walk, err6)},
		{"playMotion", "playMotion", map[string]any{"files": f, "theme": theme}, want(t, motion, err7)},
		{"null theme is none", "render", map[string]any{"files": f, "screen": "trip.timeline", "formFactor": "phone", "theme": nil}, want(t, plain, nil)},
		{"empty theme is the base modes", "render", map[string]any{"files": f, "screen": "trip.timeline", "formFactor": "phone", "theme": map[string]any{}}, func() string {
			s, e := core.Render(f, "trip.timeline", "phone", &core.Theme{})
			return want(t, s, e)
		}()},
	} {
		t.Run(c.name, func(t *testing.T) {
			ok, value, msg := call(t, c.fn, c.args)
			require.True(t, ok, msg)
			assert.JSONEq(t, c.want, string(value))
		})
	}
}

// withWidget is f with a widget, badge, appended to its screens.yaml.
func withWidget(f core.Files) core.Files {
	f["docs/flows/screens.yaml"] += "widgets:\n  badge:\n    title: Badge\n    layout:\n      - {region: badge, kind: card, label: Pinned}\n"
	return f
}

// renderWidget answers core.RenderWidget, in the theme when one is given.
func TestRenderWidgetMatchesCore(t *testing.T) {
	f := withWidget(themed(t))
	dark := &core.Theme{Modes: map[string]string{"appearance": "dark"}}
	plain, err := core.RenderWidget(f, "badge", nil)
	require.NoError(t, err)
	night, err := core.RenderWidget(f, "badge", dark)
	require.NoError(t, err)
	assert.NotEqual(t, plain, night)

	ok, value, msg := call(t, "renderWidget", map[string]any{"files": f, "widget": "badge"})
	require.True(t, ok, msg)
	assert.JSONEq(t, want(t, plain, nil), string(value))
	ok, value, msg = call(t, "renderWidget", map[string]any{"files": f, "widget": "badge", "theme": map[string]any{"modes": dark.Modes}})
	require.True(t, ok, msg)
	assert.JSONEq(t, want(t, night, nil), string(value))

	ok, _, msg = call(t, "renderWidget", map[string]any{"files": f, "widget": "nope"})
	assert.False(t, ok)
	assert.Equal(t, "renderWidget: unknown widget: nope; use one of badge", msg)
}

func TestThemeRefusesUnknownFields(t *testing.T) {
	for _, fn := range []string{"render", "renderMany", "renderLayout", "walkthrough", "renderWidget", "renderWidgetLayout", "scene", "widgetScene", "playMotion"} {
		out := Call(fn, `{"files":{},"theme":{"modes":{},"mode":{}}}`)
		var env map[string]any
		require.NoError(t, json.Unmarshal([]byte(out), &env))
		assert.Equal(t, false, env["ok"], fn)
		assert.Contains(t, env["error"], `unknown field "mode"`, fn)
	}
	// Modes are strings.
	out := Call("render", `{"files":{},"theme":{"modes":{"appearance":3}}}`)
	assert.Contains(t, out, "invalid arguments")
}

func TestAgentFunctionsMatchTheMCPPackage(t *testing.T) {
	f := trip(t)
	ok, value, msg := call(t, "agentTools", map[string]any{})
	require.True(t, ok, msg)
	assert.JSONEq(t, want(t, mcp.AgentTools(), nil), string(value))

	args := json.RawMessage(`{"id":"trip.timeline"}`)
	res, err := mcp.AgentCall(f, "starboard_screen_get", args)
	ok, value, msg = call(t, "agentCall", map[string]any{"files": f, "name": "starboard_screen_get", "args": args})
	require.True(t, ok, msg)
	assert.JSONEq(t, sansAudit(t, want(t, res, err)), sansAudit(t, string(value)))

	ok, _, msg = call(t, "agentCall", map[string]any{"files": f, "name": "starboard_generate"})
	assert.False(t, ok)
	assert.Contains(t, msg, "unknown tool")

	ok, _, msg = call(t, "agentTools", map[string]any{"x": 1})
	assert.False(t, ok)
	assert.Contains(t, msg, "invalid arguments")
}

// sansAudit is an agentCall result as JSON without its audit line, which
// names a random session and a duration, so two calls never match on it.
func sansAudit(t *testing.T, raw string) string {
	t.Helper()
	var v map[string]any
	require.NoError(t, json.Unmarshal([]byte(raw), &v))
	assert.Contains(t, v["audit"], "class=read", "each call is audit-logged")
	delete(v, "audit")
	b, err := json.Marshal(v)
	require.NoError(t, err)
	return string(b)
}

func TestLinkWidget(t *testing.T) {
	f := core.Files{ //nolint:gosec // G101: design tokens, not credentials
		"starboard.yaml":          "version: 1\nplatforms:\n  web:\n    formFactors: [web-wide]\nareas: [plans]\ndesign:\n  path: brand\n  contract: tokens.json\n",
		"docs/flows/screens.yaml": "screens: {}\nwidgets:\n  card:\n    title: Card\n    layout:\n      - {region: box, kind: section, style: {surface: s}}\n",
		"brand/tokens.json":       `{"version": 1, "tokens": {"s": {"type": "color", "value": "#fff"}, "card-box-surface": {"type": "color", "value": "#fff", "widget": "card"}}}`,
	}
	link, err := core.LinkWidget(f, "card")
	require.Contains(t, link.Files["docs/flows/screens.yaml"], "card-box-surface")
	ok, value, msg := call(t, "linkWidget", map[string]any{"files": f, "widget": "card"})
	require.True(t, ok, msg)
	assert.JSONEq(t, want(t, link, err), string(value))

	ok, _, msg = call(t, "linkWidget", map[string]any{"files": f, "widget": "nope"})
	assert.False(t, ok)
	assert.Contains(t, msg, "nope")
	ok, _, _ = call(t, "linkWidget", map[string]any{"files": 3})
	assert.False(t, ok)
}

func TestRenderWidgetLayoutMatchesCore(t *testing.T) {
	f := withWidget(themed(t))
	for _, theme := range []*core.Theme{nil, {Modes: map[string]string{"appearance": "dark"}}} {
		layout, err := core.RenderWidgetLayout(f, "badge", theme)
		require.NoError(t, err)
		args := map[string]any{"files": f, "widget": "badge"}
		if theme != nil {
			args["theme"] = theme
		}
		ok, value, message := call(t, "renderWidgetLayout", args)
		require.True(t, ok, message)
		assert.JSONEq(t, want(t, layout, nil), string(value))
	}
	ok, _, message := call(t, "renderWidgetLayout", map[string]any{"files": f, "widget": "missing"})
	assert.False(t, ok)
	assert.Equal(t, "renderWidgetLayout: unknown widget: missing; use one of badge", message)
}

func TestScenesMatchCoreAcrossThemesAndRejectInvalidArguments(t *testing.T) {
	f := withWidget(themed(t))
	for _, theme := range []*core.Theme{nil, {}, {Modes: map[string]string{"appearance": "dark"}}} {
		screen, err := core.Scene(f, "trip.timeline", "", theme)
		require.NoError(t, err)
		widget, err := core.WidgetScene(f, "badge", theme)
		require.NoError(t, err)
		for name, expected := range map[string]core.SceneDocument{"scene": screen, "widgetScene": widget} {
			args := map[string]any{"files": f}
			if name == "scene" {
				args["screen"] = "trip.timeline"
				args["formFactor"] = ""
			} else {
				args["widget"] = "badge"
			}
			if theme != nil {
				args["theme"] = theme
			}
			ok, value, message := call(t, name, args)
			require.True(t, ok, message)
			assert.JSONEq(t, want(t, expected, nil), string(value))
			args["extra"] = true
			ok, _, message = call(t, name, args)
			assert.False(t, ok)
			assert.Contains(t, message, "unknown field")
			ok, _, message = call(t, name, map[string]any{"files": 3})
			assert.False(t, ok)
			assert.Contains(t, message, "invalid arguments")
		}
	}
	for name, args := range map[string]map[string]any{
		"scene":       {"files": f, "screen": "missing"},
		"widgetScene": {"files": f, "widget": "missing"},
	} {
		ok, _, message := call(t, name, args)
		assert.False(t, ok)
		assert.Contains(t, message, "unknown")
		assert.Contains(t, message, "use one of")
	}
}
