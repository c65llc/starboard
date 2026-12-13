// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package mcp

import (
	"encoding/json"
	"io/fs"

	"github.com/c65llc/starboard/core"
	"github.com/c65llc/starboard/internal/design"
	"github.com/c65llc/starboard/internal/project"
)

var sceneGetTool = tool{
	name: "starboard_scene_get", title: "Get a design scene",
	description: "One versioned screen or widget design scene with renderer-resolved geometry, layout, paint and token provenance. Supply exactly one of screen or widget; formFactor applies only to screens. Omitted/null theme is neutral; {} selects linked token defaults.",
	input:       sceneInputSchema(), run: sceneGet,
}

func sceneInputSchema() map[string]any {
	identifier := func(description string) map[string]any { s := str(description); s["minLength"] = 1; return s }
	theme := object(nil, map[string]any{"modes": map[string]any{"type": "object", "additionalProperties": map[string]any{"type": "string"}}})
	theme["type"] = []string{"object", "null"}
	input := object(nil, map[string]any{
		"screen":     identifier("The screen ID, such as trip.timeline."),
		"widget":     identifier("The shared widget ID, such as price-card."),
		"formFactor": identifier("Screen form factor; omit to choose the screen's first."),
		"theme":      theme,
	})
	input["oneOf"] = []any{
		map[string]any{"required": []string{"screen"}, "not": map[string]any{"required": []string{"widget"}}},
		map[string]any{"required": []string{"widget"}, "not": map[string]any{"anyOf": []any{map[string]any{"required": []string{"screen"}}, map[string]any{"required": []string{"formFactor"}}}}},
	}
	return input
}

func sceneString(raw json.RawMessage, name string) (string, error) {
	if len(raw) == 0 {
		return "", nil
	}
	var value string
	if err := json.Unmarshal(raw, &value); err != nil || value == "" {
		return "", failf("%s must be a nonempty string; correct it or omit the optional field and retry", name)
	}
	return value, nil
}

func sceneGet(s *server, raw json.RawMessage) (toolResult, error) {
	var args struct {
		Screen     json.RawMessage `json:"screen"`
		Widget     json.RawMessage `json:"widget"`
		FormFactor json.RawMessage `json:"formFactor"`
		Theme      *core.Theme     `json:"theme"`
	}
	if err := decodeArgs(raw, &args); err != nil {
		return toolResult{}, err
	}
	if (len(args.Screen) == 0) == (len(args.Widget) == 0) {
		return toolResult{}, failf("pass exactly one of screen or widget, then retry")
	}
	if len(args.Widget) > 0 && len(args.FormFactor) > 0 {
		return toolResult{}, failf("formFactor applies only to a screen; omit it for a widget and retry")
	}
	name, target := "screen", args.Screen
	if len(args.Widget) > 0 {
		name, target = "widget", args.Widget
	}
	id, err := sceneString(target, name)
	if err != nil {
		return toolResult{}, err
	}
	factor, err := sceneString(args.FormFactor, "formFactor")
	if err != nil {
		return toolResult{}, err
	}
	p, _, err := s.load()
	if err != nil {
		return toolResult{}, err
	}
	files := sceneSources(p)
	var document core.SceneDocument
	if name == "widget" {
		document, err = core.WidgetScene(files, id, args.Theme)
	} else {
		document, err = core.Scene(files, id, factor, args.Theme)
	}
	if err != nil {
		return toolResult{}, err
	}
	return fencedJSON(encodeJSON(document)), nil
}

// sceneDesignFiles records only the validated design reader's actual reads.
// HostFiles includes registry/flows/base sources, not lazy design inputs (#106).
type sceneDesignFiles struct {
	fs.FS
	files core.Files
}

func (tracked sceneDesignFiles) ReadFile(name string) ([]byte, error) {
	data, err := fs.ReadFile(tracked.FS, name)
	if err == nil {
		tracked.files[name] = string(data)
	}
	return data, err
}

func sceneSources(p *project.Project) core.Files {
	files := sources(p)
	if p.Config.Design != nil {
		design.Read(sceneDesignFiles{FS: p.FS, files: files}, *p.Config.Design)
	}
	return files
}
