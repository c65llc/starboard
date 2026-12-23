// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package flows

import (
	"cmp"
	"errors"
	"regexp"
	"slices"
	"strings"

	"github.com/c65llc/starboard/internal/diag"
)

// BlockInfo is the info string of the fenced block that holds a flow's path.
const BlockInfo = "starboard-flow"

// sectionInvalid is the rule for a flow whose sections or path cannot be
// read.
const sectionInvalid = "flow-section-invalid"

// Stop is somewhere a flow can be: a registered screen, in one of its states
// or none, or a Moment, which is words for something that is not a screen,
// such as an error the person sees. Exactly one of Screen and Moment is set.
type Stop struct {
	Screen string `json:"screen"`
	State  string `json:"state"`
	Moment string `json:"moment"`
}

// String is the stop as the path writes it: @cart.main~empty or "Not found".
func (s Stop) String() string {
	if s.Screen == "" {
		return quote(s.Moment)
	}
	if s.State == "" {
		return "@" + s.Screen
	}
	return "@" + s.Screen + "~" + s.State
}

// Move is one way on from a place: through Region, or by no region in
// particular, to To, always or only When. Comments are the // lines above it
// and Note the // text after it, each without the slashes.
type Move struct {
	Region   string   `json:"region"`
	To       Stop     `json:"to"`
	When     string   `json:"when"`
	Comments []string `json:"comments"`
	Note     string   `json:"note"`
	Line     int      `json:"line"`
}

// Place is a stop and the moves that leave it. Line is 0 for a place the
// path only points at.
type Place struct {
	Stop
	Moves    []Move   `json:"moves"`
	Comments []string `json:"comments"`
	Note     string   `json:"note"`
	Line     int      `json:"line"`
}

// Path is where a flow goes: every place in it, in the order the file first
// names them. Comments are the // lines after the last place.
type Path struct {
	Places   []Place  `json:"places"`
	Comments []string `json:"comments"`
}

// place returns the index of the place at s, adding one when there is none.
func (p *Path) place(s Stop) int {
	if i := slices.IndexFunc(p.Places, func(x Place) bool { return x.Stop == s }); i >= 0 {
		return i
	}
	p.Places = append(p.Places, Place{Stop: s, Moves: []Move{}, Comments: []string{}})
	return len(p.Places) - 1
}

const (
	namePattern   = `[a-z][a-z0-9-]*`
	screenPattern = `@(` + namePattern + `(?:\.` + namePattern + `)+)(?:~(` + namePattern + `))?`
	quotePattern  = `"((?:[^"\\]|\\.)*)"`
	stopPattern   = `(?:` + screenPattern + `|` + quotePattern + `)`
)

var (
	placeRE = regexp.MustCompile(`^` + stopPattern + `$`)
	leadRE  = regexp.MustCompile(`^[ \t]+#(` + namePattern + `(?:/` + namePattern + `)*)`)
	moveRE  = regexp.MustCompile(`^(?:#(` + namePattern + `(?:/` + namePattern + `)*)\s*)?->\s*` + stopPattern + `(?:\s+when\s+` + quotePattern + `)?$`)
)

// quote writes s as the path does: in double quotes, on one line, with "
// and \ escaped.
func quote(s string) string {
	s = strings.Join(strings.Fields(s), " ")
	return `"` + strings.NewReplacer(`\`, `\\`, `"`, `\"`).Replace(s) + `"`
}

var unescape = regexp.MustCompile(`\\(.)`)

func unquote(s string) string {
	return strings.Join(strings.Fields(unescape.ReplaceAllString(s, "$1")), " ")
}

// cutComment splits a line at the // that starts a comment: one at the start
// of the line or after a space, outside quotes. hasComment is false when
// there is none.
func cutComment(line string) (code, comment string, hasComment bool) {
	isQuoted := false
	for i := 0; i < len(line); i++ {
		switch {
		case isQuoted && line[i] == '\\':
			i++
		case line[i] == '"':
			isQuoted = !isQuoted
		case !isQuoted && strings.HasPrefix(line[i:], "//") && (i == 0 || line[i-1] == ' ' || line[i-1] == '\t'):
			return strings.TrimRight(line[:i], " \t"), strings.TrimSpace(line[i+2:]), true
		}
	}
	return strings.TrimRight(line, " \t"), "", false
}

// ParsePath reads the lines of a path block. first is the file line of
// lines[0]. The path holds what could be read, whatever the diagnostics say.
//
//	@home.trips
//	  #join -> @sharing.join
//	"Code not found"
//	  -> @sharing.join when "they try again"
func ParsePath(lines []string, first int) (Path, []diag.Diagnostic) {
	p := Path{Places: []Place{}, Comments: []string{}}
	var ds []diag.Diagnostic
	var comments []string
	take := func(more []string) []string {
		out := append(more, comments...)
		comments = nil
		return out
	}
	at := -1 // the place whose moves are being read
	for i, raw := range lines {
		n := first + i
		code, note, isComment := cutComment(raw)
		text := strings.TrimSpace(code)
		if text == "" {
			if isComment {
				comments = append(comments, note)
			}
			continue
		}
		if !indented(code) {
			m := placeRE.FindStringSubmatch(text)
			s := Stop{}
			if m != nil {
				s = Stop{Screen: m[1], State: m[2], Moment: unquote(m[3])}
			}
			if s == (Stop{}) {
				ds = append(ds, sectionAt(n, "start a block with a @screen or a \"quoted moment\", not %s", text))
				at = -1
				continue
			}
			at = p.place(s)
			pl := &p.Places[at]
			pl.Comments = take(pl.Comments)
			if pl.Note != "" && note != "" && note != pl.Note {
				pl.Comments = append(pl.Comments, note) // one line has room for one note
			}
			pl.Note = cmp.Or(pl.Note, note)
			pl.Line = cmp.Or(pl.Line, n)
			continue
		}
		m := moveRE.FindStringSubmatch(text)
		mv := Move{Line: n, Note: note}
		if m != nil {
			mv.Region, mv.To, mv.When = m[1], Stop{Screen: m[2], State: m[3], Moment: unquote(m[4])}, unquote(m[5])
		}
		switch {
		case mv.To == (Stop{}):
			ds = append(ds, sectionAt(n, "write a move as #region -> @screen, or -> @screen, with an optional when \"condition\"; not %s", text))
		case at < 0:
			ds = append(ds, sectionAt(n, "a move needs the @screen it leaves on an unindented line above it"))
		case mv.Region != "" && p.Places[at].Screen == "":
			ds = append(ds, sectionAt(n, "%s is not a screen, so it has no #%s; write -> %s", p.Places[at].Stop, mv.Region, mv.To))
		default:
			mv.Comments = take([]string{})
			p.Places[at].Moves = append(p.Places[at].Moves, mv)
		}
	}
	p.Comments = take(p.Comments)
	for i := range p.Places {
		for _, mv := range p.Places[i].Moves {
			p.place(mv.To)
		}
	}
	return p, ds
}

func sectionAt(line int, format string, args ...any) diag.Diagnostic {
	d := invalidAt(line, "", format, args...)
	d.Rule = sectionInvalid
	return d
}

// String is the path in canonical form, with no final newline: one block a
// place, a blank line between blocks, and each block's arrows aligned. A
// place with no moves and no comment is written only when no move points at
// it, or when the flow would start elsewhere without it.
func (p Path) String() string {
	isImplied := p.implied()
	var blocks []string
	for _, pl := range p.Places {
		if isImplied[pl.Stop] {
			continue
		}
		var b []string
		for _, c := range pl.Comments {
			b = append(b, comment("", c))
		}
		b = append(b, noted(pl.String(), pl.Note))
		width := 0
		for _, mv := range pl.Moves {
			if mv.Region != "" {
				width = max(width, len(mv.Region)+2) // the # and the space before the arrow
			}
		}
		for _, mv := range pl.Moves {
			for _, c := range mv.Comments {
				b = append(b, comment("  ", c))
			}
			region := ""
			if mv.Region != "" {
				region = "#" + mv.Region
			}
			l := "  " + region + strings.Repeat(" ", width-len(region)) + "-> " + mv.To.String()
			if mv.When != "" {
				l += " when " + quote(mv.When)
			}
			b = append(b, noted(l, mv.Note))
		}
		blocks = append(blocks, strings.Join(b, "\n"))
	}
	var end []string
	for _, c := range p.Comments {
		end = append(end, comment("", c))
	}
	if len(end) > 0 {
		blocks = append(blocks, strings.Join(end, "\n"))
	}
	return strings.Join(blocks, "\n\n")
}

// implied is the places a move's target is enough to declare. Read back, they
// come after the written ones. A flow starts at its first place, or at the
// first one on its entry's screen, so neither may change by leaving one out.
func (p Path) implied() map[Stop]bool {
	pointedAt := map[Stop]bool{}
	var targets []Stop
	for _, pl := range p.Places {
		for _, mv := range pl.Moves {
			pointedAt[mv.To] = true
			targets = append(targets, mv.To)
		}
	}
	out := map[Stop]bool{}
	var readBack []Stop
	for _, pl := range p.Places {
		if len(pl.Moves) == 0 && len(pl.Comments) == 0 && pl.Note == "" && pointedAt[pl.Stop] {
			out[pl.Stop] = true
		} else {
			readBack = append(readBack, pl.Stop)
		}
	}
	readBack = append(readBack, targets...)
	hasFirst := map[string]bool{}
	for i, pl := range p.Places {
		isSameScreen := func(s Stop) bool { return s.Screen == pl.Screen }
		isMoved := i == 0 && readBack[0] != pl.Stop
		if pl.Screen != "" && !hasFirst[pl.Screen] {
			hasFirst[pl.Screen] = true
			isMoved = isMoved || readBack[slices.IndexFunc(readBack, isSameScreen)] != pl.Stop
		}
		if isMoved {
			delete(out, pl.Stop)
		}
	}
	return out
}

func comment(indent, text string) string {
	return strings.TrimRight(indent+"// "+oneLine(text), " ")
}

func noted(line, note string) string {
	if note == "" {
		return line
	}
	return line + " // " + oneLine(note)
}

func oneLine(s string) string { return strings.Join(strings.Fields(s), " ") }

// refs is every reference the path makes, in the order it is written.
func (p Path) refs() []Ref {
	var out []Ref
	stop := func(s Stop, line int) {
		if s.Screen != "" {
			out = append(out, Ref{Screen: s.Screen, State: s.State, Line: line, InDiagram: true})
		}
	}
	for _, pl := range p.Places {
		if pl.Line == 0 { // its moves' targets already name it
			continue
		}
		stop(pl.Stop, pl.Line)
		for _, mv := range pl.Moves {
			if mv.Region != "" {
				out = append(out, Ref{Screen: pl.Screen, Region: mv.Region, Line: mv.Line, InDiagram: true})
			}
			stop(mv.To, mv.Line)
		}
	}
	slices.SortStableFunc(out, func(a, b Ref) int { return cmp.Compare(a.Line, b.Line) })
	return out
}

// RegionOf finds the region a move line starts with: its first and last
// offsets in line, and whether there is one. Its screen is the place's.
func RegionOf(line string) (start, end int, ok bool) {
	m := leadRE.FindStringSubmatchIndex(line)
	if m == nil {
		return 0, 0, false
	}
	return m[2], m[3], true
}

// PlaceOf is the screen a line of a path starts a block for. ok is false for
// a line that starts none; the screen of a moment is "".
func PlaceOf(line string) (screen string, ok bool) {
	code, _, _ := cutComment(line)
	if code == "" || indented(code) {
		return "", false
	}
	m := placeRE.FindStringSubmatch(code)
	if m == nil {
		return "", true
	}
	return m[1], true
}

// Check reports why p cannot be written: a stop, region or place that would
// not read back as itself. A path from an editor is checked before it is
// written.
func (p Path) Check() error {
	got, ds := ParsePath(strings.Split(p.String(), "\n"), 1)
	if len(ds) > 0 {
		return errors.New(ds[0].Message)
	}
	if got.String() != p.String() {
		return errors.New("the flow would not read back as it was written")
	}
	return nil
}
