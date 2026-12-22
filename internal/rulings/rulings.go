// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Package rulings reads which Gantry rulings cite a project's screens: the
// rulings/<id>.md records under the content root of a gantry.yaml beside
// starboard.yaml. It reads files only, for showing beside a screen; Gantry
// is not a dependency, and a record that does not read is left out, as
// Gantry's own lint reports it.
package rulings

import (
	"bytes"
	"cmp"
	"io/fs"
	"path"
	"regexp"
	"slices"
	"strings"

	"go.yaml.in/yaml/v3"
)

// ConfigFile is Gantry's project file, looked for beside starboard.yaml.
const ConfigFile = "gantry.yaml"

// defaultContent is Gantry's content root when gantry.yaml sets none.
const defaultContent = "docs/design"

// Citation is a screen a ruling cites, and the regions of it the ruling names.
type Citation struct {
	Screen  string
	Regions []string
}

// Ruling is a live ruling that cites a screen.
type Ruling struct {
	ID, Noun, Status string
	Cites            []Citation
}

// name is an ID or a region name in a reference: it starts and ends with a letter, digit or underscore.
const name = `[A-Za-z0-9_](?:[A-Za-z0-9._-]*[A-Za-z0-9_])?`

var (
	screenRE = regexp.MustCompile(`@screen:(` + name + `)(?:~[a-z0-9]+(?:-[a-z0-9]+)*)?(?:#(` + name + `))?`)
	// codeRE is fenced and inline code, whose references are examples.
	codeRE = regexp.MustCompile("(?ms)^```.*?^```|`[^`\n]*`")
)

// Dir is the folder the rulings are in, given gantry.yaml's contents; ok is
// false when they do not parse or name a folder outside the project.
func Dir(cfg []byte) (dir string, ok bool) {
	var file struct{ Content string }
	if err := yaml.Unmarshal(cfg, &file); err != nil {
		return "", false
	}
	content := path.Clean(cmp.Or(file.Content, defaultContent))
	if !fs.ValidPath(content) || strings.Contains(content, `\`) {
		return "", false
	}
	return path.Join(content, "rulings"), true
}

// Citing is each live ruling in fsys that cites a screen, by noun; none when
// there is no Gantry project. A retired or superseded ruling holds nothing.
func Citing(fsys fs.FS) []Ruling {
	cfg, err := fs.ReadFile(fsys, ConfigFile)
	if err != nil {
		return nil
	}
	dir, ok := Dir(cfg)
	if !ok {
		return nil
	}
	files, _ := fs.Glob(fsys, dir+"/*.md") // the only error is a bad pattern, which reads as no rulings
	var out []Ruling
	for _, file := range files {
		data, err := fs.ReadFile(fsys, file)
		if err != nil {
			continue
		}
		if r, ok := parse(strings.TrimSuffix(path.Base(file), ".md"), data); ok {
			out = append(out, r)
		}
	}
	slices.SortFunc(out, func(a, b Ruling) int { return cmp.Or(cmp.Compare(a.Noun, b.Noun), cmp.Compare(a.ID, b.ID)) })
	return out
}

// parse reads the record of ruling id; ok is false when it has no readable
// front matter, is not live, or cites no screen.
func parse(id string, data []byte) (Ruling, bool) {
	data = bytes.ReplaceAll(data, []byte("\r\n"), []byte("\n"))
	rest, ok := bytes.CutPrefix(data, []byte("---\n"))
	if !ok {
		return Ruling{}, false
	}
	front, _, ok := bytes.Cut(rest, []byte("\n---"))
	if !ok {
		return Ruling{}, false
	}
	var record struct{ ID, Noun, Status string }
	if err := yaml.Unmarshal(front, &record); err != nil || record.ID != id || record.Status == "retired" || record.Status == "superseded" {
		return Ruling{}, false
	}
	r := Ruling{ID: id, Noun: cmp.Or(record.Noun, id), Status: record.Status}
	for _, m := range screenRE.FindAllSubmatch(codeRE.ReplaceAll(data, nil), -1) {
		screen, region := string(m[1]), string(m[2])
		at := slices.IndexFunc(r.Cites, func(c Citation) bool { return c.Screen == screen })
		if at < 0 {
			at = len(r.Cites)
			r.Cites = append(r.Cites, Citation{Screen: screen})
		}
		if region != "" && !slices.Contains(r.Cites[at].Regions, region) {
			r.Cites[at].Regions = append(r.Cites[at].Regions, region)
		}
	}
	return r, len(r.Cites) > 0
}
