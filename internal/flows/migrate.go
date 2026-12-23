// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package flows

import (
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strings"
)

// Migrate rewrites a flow's body lines from the older format, with a Mermaid
// diagram and a Steps heading, as sections. A flow that already has sections
// is returned as it is. Text around the steps that is not one moves to the
// end of the description, as the steps section holds only steps. The error
// says why a flow cannot be converted; nothing it says is lost silently.
func Migrate(lines []string) ([]string, error) {
	if _, _, ok := Split(lines, 1); ok {
		return lines, nil
	}
	diagram := fenced{open: -1}
	for _, f := range scanFences(lines) {
		if !strings.EqualFold(f.info, "mermaid") {
			continue
		}
		if diagram.open >= 0 {
			return nil, errors.New("it has more than one diagram; merge them into one first")
		}
		diagram = f
	}
	path := Path{}
	if diagram.open >= 0 {
		var err error
		if path, err = FromMermaid(lines[diagram.open+1 : diagram.close]); err != nil {
			return nil, err
		}
		rest := append([]string{}, lines[:diagram.open]...)
		if diagram.close < len(lines) {
			rest = append(rest, lines[diagram.close+1:]...)
		}
		lines = rest
	}
	description, steps := cutSteps(lines)
	if blocks := scanFences(description); len(blocks) > 0 && blocks[len(blocks)-1].close == len(description) {
		return nil, fmt.Errorf("its code block %s is never closed, and would hide the flow; close it first", strings.TrimSpace(description[blocks[len(blocks)-1].open]))
	}
	s := Sections{Description: foldBlank(description), Steps: steps}
	return s.Join(path.String()), nil
}

// cutSteps takes the numbered list under the Steps heading out of lines.
func cutSteps(lines []string) (rest, steps []string) {
	heading := -1
	fence := ""
	for i, l := range lines {
		if fence != "" {
			if IsFenceClose(l, fence) {
				fence = ""
			}
			continue
		}
		if run, _, ok := OpenFence(l); ok {
			fence = run
		} else if isStepsHeading(l) {
			heading = i
			break
		}
	}
	if heading < 0 {
		return lines, nil
	}
	from := heading + 1
	blocks := scanFences(lines)
	for from < len(lines) && !orderedRE.MatchString(lines[from]) {
		if i := slices.IndexFunc(blocks, func(b fenced) bool { return b.open == from }); i >= 0 { // not a list, whatever it holds
			from = min(blocks[i].close+1, len(lines))
			continue
		}
		if headingRE.MatchString(lines[from]) { // the heading had no list
			from = len(lines)
			break
		}
		from++
	}
	end := len(lines)
	if i := strayStep(lines[from:]); i >= 0 {
		end = from + i
	}
	if from == len(lines) {
		return append(append([]string{}, lines[:heading]...), lines[heading+1:]...), nil
	}
	steps, _ = trimBlank(lines[from:end], from)
	rest = append(append([]string{}, lines[:heading]...), lines[heading+1:from]...)
	return append(append(rest, ""), lines[end:]...), steps
}

// foldBlank trims the blank lines at both ends and folds each run of them
// between into one, as taking a block out leaves two.
func foldBlank(lines []string) []string {
	lines, _ = trimBlank(lines, 0)
	var out []string
	fence := ""
	for i, l := range lines {
		if fence != "" {
			if IsFenceClose(l, fence) {
				fence = ""
			}
		} else if run, _, ok := OpenFence(l); ok {
			fence = run
		} else if !isText(l) && !isText(lines[i-1]) {
			continue
		}
		out = append(out, l)
	}
	return out
}

const (
	nodeIDPattern = `[A-Za-z0-9_]+(?:-[A-Za-z0-9_]+)*`
	arrowPattern  = `(?:-{2,}>|={2,}>|-\.+->)`
)

var (
	chartRE = regexp.MustCompile(`^(?:flowchart|graph)(?:\s+(?:TB|TD|BT|LR|RL))?$`)
	nodeRE  = regexp.MustCompile(`^(` + nodeIDPattern + `)(?:(\[\(|\[\[|\(\[|\(\(|\{\{|\[|\(|\{)\s*(?:"([^"]*)"|([^"\[\](){}|]*?))\s*(\)\]|\]\]|\]\)|\)\)|\}\}|\]|\)|\}))?`)
	arrowRE = regexp.MustCompile(`^\s*` + arrowPattern + `(?:\s*\|\s*(?:"([^"]*)"|([^"|]*?))\s*\|)?\s*`)
	// textArrowRE is an arrow with its words inside it: A -- Save --> B.
	textArrowRE = regexp.MustCompile(`^\s*(?:--|==|-\.)\s+(?:"([^"]*)"|([^"|]*?))\s+(?:-{2,}>|={2,}>|\.+->)\s*`)
	breakRE     = regexp.MustCompile(`(?i)<br\s*/?>`)
	screenRE    = regexp.MustCompile(`^` + screenPattern + `$`)
	regionRE    = regexp.MustCompile(`^@(` + namePattern + `(?:\.` + namePattern + `)+)#(` + namePattern + `(?:/` + namePattern + `)*)$`)
)

var shapes = map[string]string{"[(": ")]", "[[": "]]", "([": "])", "((": "))", "{{": "}}", "[": "]", "(": ")", "{": "}"}

// FromMermaid reads the lines of a Mermaid flowchart whose nodes are screens
// or plain words as a path. It returns an error for anything a path cannot
// say, such as a subgraph, a style, or a label that mixes a reference with
// words, so that converting never drops what someone wrote.
func FromMermaid(lines []string) (Path, error) {
	c := chart{labels: map[string]string{}}
	isOpen := false
	for i, raw := range lines {
		l := strings.TrimSpace(strings.TrimSuffix(strings.TrimSpace(raw), ";"))
		if text, ok := strings.CutPrefix(l, "%%"); ok && !strings.HasPrefix(text, "{") {
			c.comments = append(c.comments, strings.TrimSpace(text))
			continue
		}
		if l == "" {
			continue
		}
		if !isOpen {
			if !chartRE.MatchString(l) {
				return Path{}, fmt.Errorf("its diagram is not a plain flowchart: %s", l)
			}
			isOpen = true
			continue
		}
		if !c.statement(l) {
			return Path{}, fmt.Errorf("line %d of its diagram is not a screen, a moment or an arrow between them: %s", i+1, l)
		}
	}
	return c.path()
}

type edge struct{ from, to, label string }

type chart struct {
	order    []string
	labels   map[string]string
	edges    []edge
	comments []string
}

// node reads a node at the start of l and returns its ID and what follows.
func (c *chart) node(l string) (id, rest string, ok bool) {
	m := nodeRE.FindStringSubmatch(l)
	if m == nil || shapes[m[2]] != m[5] {
		return "", "", false
	}
	id = m[1]
	if _, isKnown := c.labels[id]; !isKnown {
		c.order = append(c.order, id)
		c.labels[id] = ""
	}
	if label := plain(m[3] + m[4]); label != "" {
		c.labels[id] = label
	}
	return id, l[len(m[0]):], true
}

// statement reads A, A --> B or A --> B --> C.
func (c *chart) statement(l string) bool {
	from, rest, ok := c.node(l)
	for ok && strings.TrimSpace(rest) != "" {
		m := arrowRE.FindStringSubmatch(rest)
		if m == nil {
			if m = textArrowRE.FindStringSubmatch(rest); m == nil {
				return false
			}
		}
		var to string
		if to, rest, ok = c.node(rest[len(m[0]):]); ok {
			c.edges = append(c.edges, edge{from: from, to: to, label: plain(m[1] + m[2])})
			from = to
		}
	}
	return ok
}

// plain is a label's words: Mermaid's line breaks and escapes read as text.
func plain(label string) string {
	label = breakRE.ReplaceAllString(label, " ")
	return oneLine(strings.NewReplacer("#quot;", `"`, "&quot;", `"`, "#amp;", "&", "&amp;", "&", "#35;", "#").Replace(label))
}

func (c *chart) stop(id string) (Stop, error) {
	label := c.labels[id]
	if label == "" {
		label = id
	}
	if m := screenRE.FindStringSubmatch(label); m != nil {
		return Stop{Screen: m[1], State: m[2]}, nil
	}
	if RefPattern.MatchString(label) {
		return Stop{}, fmt.Errorf("its diagram has a box that is more than one screen's reference: %s", label)
	}
	return Stop{Moment: label}, nil
}

func (c *chart) path() (Path, error) {
	p := Path{Comments: c.comments}
	stops := map[string]Stop{}
	for _, id := range c.order {
		s, err := c.stop(id)
		if err != nil {
			return Path{}, err
		}
		stops[id] = s
		p.place(s)
	}
	for _, e := range c.edges {
		from := &p.Places[p.place(stops[e.from])]
		mv := Move{To: stops[e.to], When: e.label}
		if m := regionRE.FindStringSubmatch(e.label); m != nil && m[1] == from.Screen {
			mv.Region, mv.When = m[2], ""
		} else if RefPattern.MatchString(e.label) {
			return Path{}, fmt.Errorf("its diagram has an arrow from %s labelled %s, which is not a region of that screen", from.Stop, e.label)
		}
		from.Moves = append(from.Moves, mv)
	}
	return p, nil
}

// MigrateFile is Migrate for a whole flow file. isChanged is false, and out
// is src, for a flow that already has sections.
func MigrateFile(src []byte) (out []byte, isChanged bool, err error) {
	lines := strings.Split(strings.TrimPrefix(strings.ReplaceAll(string(src), "\r\n", "\n"), BOM), "\n")
	end := closingDelimiter(lines)
	if !IsDelimiter(lines[0]) || end < 0 {
		return nil, false, errors.New("it has no front matter between --- lines")
	}
	body := lines[end+1:]
	if _, _, ok := Split(body, 1); ok {
		return src, false, nil
	}
	if body, err = Migrate(body); err != nil {
		return nil, false, err
	}
	head := append(append([]string{}, lines[:end+1]...), "")
	return []byte(strings.Join(append(head, body...), "\n") + "\n"), true, nil
}
