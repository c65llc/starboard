// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package flows

import (
	"regexp"
	"slices"
	"strconv"
	"strings"

	"github.com/c65llc/starboard/internal/diag"
)

// Sections is a flow's body, split at its --- document breaks into the
// description, the path and the steps:
//
//	Description, in Markdown.
//
//	---
//
//	```starboard-flow
//	@home.trips
//	  #join -> @sharing.join
//	```
//
//	---
//
//	1. Tap @home.trips#join.
//
// Description and Steps are their lines, without blank lines at either end;
// Steps also lacks a Steps heading, which an older flow had. PathLines are
// the lines inside the block. Each First is the index in the body of the
// section's first line.
type Sections struct {
	Description, PathLines, Steps           []string
	DescriptionFirst, PathFirst, StepsFirst int
}

// Split splits a flow's body lines. ok is false for a body with no path
// section, which is how flows were written before they had sections: with a
// Mermaid diagram and a Steps heading. The diagnostics, whose lines count
// from first, say what is not in its place.
func Split(lines []string, first int) (s Sections, ds []diag.Diagnostic, ok bool) {
	fences := scanFences(lines)
	at := -1 // the path block's index in fences
	for i, f := range fences {
		if f.info != BlockInfo {
			continue
		}
		if at >= 0 {
			ds = append(ds, sectionAt(first+f.open, "a flow has one %s block; the first is on line %d", BlockInfo, first+fences[at].open))
			continue
		}
		at = i
	}
	if at < 0 {
		return Sections{}, nil, false
	}
	block := fences[at]
	s.PathLines, s.PathFirst = lines[block.open+1:block.close], block.open+1

	end := block.open // the end of the description
	if before := lastText(lines[:block.open]); before >= 0 && IsDelimiter(lines[before]) {
		end = before
	} else {
		ds = append(ds, sectionAt(first+block.open, "put a --- line between the description and the %s block", BlockInfo))
	}
	s.Description, s.DescriptionFirst = trimBlank(lines[:end], 0)

	if block.close == len(lines) {
		ds = append(ds, sectionAt(first+block.open, "the %s block is never closed", BlockInfo))
		return s, ds, true
	}
	rest := block.close + 1
	after := firstText(lines[rest:])
	if after < 0 {
		return s, ds, true
	}
	after += rest
	if IsDelimiter(lines[after]) {
		rest = after + 1
	} else {
		ds = append(ds, sectionAt(first+after, "put a --- line between the %s block and the steps", BlockInfo))
	}
	s.Steps, s.StepsFirst = trimBlank(lines[rest:], rest)
	if len(s.Steps) > 0 && isStepsHeading(s.Steps[0]) {
		s.Steps, s.StepsFirst = trimBlank(s.Steps[1:], s.StepsFirst+1)
	}
	if i := strayStep(s.Steps); i >= 0 {
		ds = append(ds, sectionAt(first+s.StepsFirst+i, "the last section holds only the numbered steps; move this text to the description"))
	}
	return s, ds, true
}

// Join is the body s is the parts of, in canonical order and spacing, with
// no blank line at its start or end. path is the block's text.
func (s Sections) Join(path string) []string {
	var out []string
	if len(s.Description) > 0 {
		out = append(append(out, s.Description...), "")
	}
	out = append(out, "---", "", "```"+BlockInfo)
	if path != "" {
		out = append(out, strings.Split(path, "\n")...)
	}
	out = append(out, "```")
	if len(s.Steps) > 0 {
		out = append(append(out, "", "---", ""), s.Steps...)
	}
	return out
}

// strayStep is the index of the first line that is not part of a numbered
// list, or -1. A fenced block indented under a step is part of it, whatever
// its lines look like.
func strayStep(lines []string) int {
	isIn, afterGap := false, false
	fence := ""
	for i, l := range lines {
		if fence != "" {
			if IsFenceClose(l, fence) {
				fence = ""
			}
			continue
		}
		if run, _, ok := OpenFence(l); ok && isIn && indented(l) {
			fence, afterGap = run, false
			continue
		}
		switch {
		case strings.TrimSpace(l) == "":
			afterGap = true
			continue
		case orderedRE.MatchString(l):
			isIn = true
		case !isIn, headingRE.MatchString(l):
			return i
		case !indented(l) && (afterGap || bulletRE.MatchString(l) || fenceRE.MatchString(l)):
			return i
		}
		afterGap = false
	}
	return -1
}

func isStepsHeading(line string) bool {
	m := headingRE.FindStringSubmatch(line)
	return m != nil && strings.EqualFold(m[1], "steps")
}

// fenced is one fenced block: its info word and the indexes of the lines
// that open and close it. close is the number of lines when nothing does.
type fenced struct {
	info        string
	open, close int
}

func scanFences(lines []string) []fenced {
	var out []fenced
	run := ""
	for i, l := range lines {
		if run != "" {
			if IsFenceClose(l, run) {
				out[len(out)-1].close, run = i, ""
			}
			continue
		}
		if r, info, ok := OpenFence(l); ok {
			run = r
			out = append(out, fenced{info: info, open: i, close: len(lines)})
		}
	}
	return out
}

func isText(l string) bool { return strings.TrimSpace(l) != "" }

func firstText(lines []string) int { return slices.IndexFunc(lines, isText) }

func lastText(lines []string) int {
	for i := len(lines) - 1; i >= 0; i-- {
		if isText(lines[i]) {
			return i
		}
	}
	return -1
}

// trimBlank drops the blank lines at both ends of lines, whose first is at
// index at of the body, and returns the new first's index.
func trimBlank(lines []string, at int) ([]string, int) {
	from := firstText(lines)
	if from < 0 {
		return nil, at
	}
	return lines[from : lastText(lines)+1], at + from
}

// StepLines is a step with the lines it is written on. Code is those of the
// fenced blocks under it, which its text leaves out.
type StepLines struct {
	Step
	Lines, Code []string
}

// ReadSteps reads the lines of a steps section.
func ReadSteps(lines []string) []StepLines {
	f := &Flow{}
	b := bodyScanner{f: f, steps: stepsAwaiting}
	b.scan(lines, 0)
	var out []StepLines
	for i, st := range f.Steps {
		end := len(lines)
		if i+1 < len(f.Steps) {
			end = f.Steps[i+1].Line
		}
		own, _ := trimBlank(lines[st.Line:end], 0)
		var code []string
		for _, f := range scanFences(own) {
			code = append(code, own[f.open:min(f.close+1, len(own))]...)
		}
		out = append(out, StepLines{Step: st, Lines: own, Code: code})
	}
	return out
}

// Renumber is a step's lines with the number n. Lines under the step keep
// their place under its text when the number's width changes.
func Renumber(lines []string, n int) []string {
	m := numberRE.FindStringSubmatch(lines[0])
	mark := strconv.Itoa(n) + m[1]
	out := []string{mark + lines[0][len(m[0]):]}
	shift := len(mark) - len(m[0])
	for _, l := range lines[1:] {
		switch {
		case shift > 0 && indented(l):
			l = strings.Repeat(" ", shift) + l
		case shift < 0 && strings.HasPrefix(l, strings.Repeat(" ", len(m[0]))):
			l = l[-shift:]
		}
		out = append(out, l)
	}
	return out
}

var numberRE = regexp.MustCompile(`^ {0,3}\d+([.)][ \t]*)`)
