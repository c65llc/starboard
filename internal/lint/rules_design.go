// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package lint

import (
	"errors"
	"fmt"
	"io/fs"

	"github.com/c65llc/starboard/internal/config"
	"github.com/c65llc/starboard/internal/design"
	"github.com/c65llc/starboard/internal/diag"
	"github.com/c65llc/starboard/internal/project"
)

// designState is what a linked design system turned out to be: why it cannot
// be used (unusable), and the problems its mapped tokens have.
type designState struct {
	unusable string
	problems []design.Problem
}

// designPathOK reports whether the design folder and contract name can be
// opened at all. A path that is invalid or missing is reported by path-invalid
// and file-missing; the design rules stay silent so each problem gives one
// finding.
func designPathOK(p *project.Project, d *config.Design) bool {
	if !validPath(d.Path) {
		return false
	}
	if d.Contract != "" && (!validPath(d.Contract) || !designContractInside(d)) {
		return false
	}
	info, err := fs.Stat(p.FS, d.Path)
	return err == nil && info.IsDir()
}

// designContractInside reports whether d.Contract stays in the design folder.
func designContractInside(d *config.Design) bool {
	_, err := design.Locate(nil, config.Design{Path: d.Path, Contract: d.Contract})
	return err == nil
}

// checkDesign reads the linked design system and resolves the mapped tokens
// at every mode, so a bad value in one mode is found too. ok is false when
// there is no design or its path cannot be opened.
func checkDesign(p *project.Project) (st designState, ok bool) {
	d := p.Config.Design
	if d == nil || !designPathOK(p, d) {
		return st, false
	}
	file, err := design.Locate(p.FS, *d)
	if err != nil {
		st.unusable = err.Error()
		return st, true
	}
	data, err := fs.ReadFile(p.FS, file)
	if err != nil {
		if errors.Is(err, fs.ErrNotExist) {
			st.unusable = fmt.Sprintf("the token contract %s does not exist", file)
		} else {
			st.unusable = fmt.Sprintf("cannot read the token contract %s: %v", file, err)
		}
		return st, true
	}
	c, err := design.Parse(data)
	if err != nil {
		st.unusable = fmt.Sprintf("%s: %v", file, err)
		return st, true
	}
	seen := map[string]bool{}
	for _, modes := range designModeSets(c) {
		_, problems := design.Resolve(c, d.Tokens, modes)
		for _, pr := range problems {
			if key := pr.Role + "/" + pr.Kind + "/" + pr.Message; !seen[key] {
				seen[key] = true
				st.problems = append(st.problems, pr)
			}
		}
	}
	return st, true
}

// designModeSets is the base modes, then each axis value on its own.
func designModeSets(c *design.Contract) []map[string]string {
	sets := []map[string]string{nil}
	for _, a := range c.Axes {
		for _, v := range a.Values {
			sets = append(sets, map[string]string{a.Name: v})
		}
	}
	return sets
}

// designFindingAt is where a finding about role lands: its tokens value, or the
// design key when the project did not map it.
func designFindingAt(p *project.Project, role string) (line int, where string) {
	d := p.Config.Design
	if l := valueLine(p.Sources[config.FileName], 0, "design", "tokens", role); l != 0 {
		return l, "design.tokens." + role
	}
	return d.Line, "design"
}

func ruleDesignMissing(p *project.Project, _ *Context) []diag.Diagnostic {
	st, ok := checkDesign(p)
	if !ok || st.unusable == "" {
		return nil
	}
	return []diag.Diagnostic{finding("design-missing", config.FileName, p.Config.Design.Line, "design",
		"the design system at %s cannot be used: %s", p.Config.Design.Path, st.unusable)}
}

func ruleDesignTokenMissing(p *project.Project, _ *Context) []diag.Diagnostic {
	return designProblems(p, "design-token-missing", "missing")
}

func ruleDesignTokenInvalid(p *project.Project, _ *Context) []diag.Diagnostic {
	return designProblems(p, "design-token-invalid", "invalid")
}

// designProblems reports the resolve problems of kind, one per role.
func designProblems(p *project.Project, id, kind string) []diag.Diagnostic {
	st, ok := checkDesign(p)
	if !ok {
		return nil
	}
	var out []diag.Diagnostic
	reported := map[string]bool{}
	for _, pr := range st.problems {
		if pr.Kind != kind || reported[pr.Role] {
			continue
		}
		reported[pr.Role] = true
		line, where := designFindingAt(p, pr.Role)
		out = append(out, finding(id, config.FileName, line, where, "%s", pr.Message))
	}
	return out
}
