// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package core

import (
	"bytes"
	"encoding/json"
	"fmt"
	"slices"
	"strings"

	"github.com/c65llc/starboard/internal/flows"
)

// stepValue is one step as setFlowSteps takes it.
type stepValue struct {
	Text     string   `json:"text"`
	Branches []string `json:"branches"`
}

// section applies an op that changes one section of the flow's body.
func (d *flowDoc) section(op EditOp) error {
	lines := strings.Split(d.body, "\n")
	if op.Op == "migrateFlow" {
		out, err := flows.Migrate(lines)
		if err != nil {
			return fmt.Errorf("%w: flow %s cannot be converted: %w", ErrBadEdit, op.Flow, err)
		}
		d.body = "\n" + strings.Join(out, "\n")
		return nil
	}
	s, ds, ok := flows.Split(lines, 1)
	if !ok {
		return fmt.Errorf("%w: flow %s is in the older format; convert it first with migrateFlow or starboard migrate flows", ErrBadEdit, op.Flow)
	}
	if len(ds) > 0 {
		return fmt.Errorf("%w: flow %s: %s", ErrBadEdit, op.Flow, ds[0].Message)
	}
	// A path is replaced whole, so a line that cannot be read would be lost.
	if _, ds = flows.ParsePath(s.PathLines, s.PathFirst+1); len(ds) > 0 && op.Op == "setFlowPath" {
		return fmt.Errorf("%w: flow %s: %s", ErrBadEdit, op.Flow, ds[0].Message)
	}
	path := strings.Join(s.PathLines, "\n")
	var err error
	switch op.Op {
	case "setFlowDescription":
		text, isText := op.Value.(string)
		if !isText {
			return fmt.Errorf("%w: a flow's description must be a string", ErrBadEdit)
		}
		s.Description = trimmed(strings.ReplaceAll(text, "\r\n", "\n"))
	case "setFlowPath":
		var p flows.Path
		if err = decodeValue(op.Value, &p); err == nil {
			err = p.Check()
		}
		path = p.String()
	default:
		var steps []stepValue
		if err = decodeValue(op.Value, &steps); err == nil {
			s.Steps, err = writeSteps(steps, s.Steps)
		}
	}
	if err != nil {
		return fmt.Errorf("%w: flow %s: %w", ErrBadEdit, op.Flow, err)
	}
	body := s.Join(path)
	if again, more, _ := flows.Split(body, 1); len(more) > 0 || !slices.Equal(again.Description, s.Description) {
		return fmt.Errorf("%w: flow %s: the text would be read as another section; take the %s block and unclosed fences out of it", ErrBadEdit, op.Flow, flows.BlockInfo)
	}
	d.body = "\n" + strings.Join(body, "\n")
	return nil
}

// trimmed is text's lines without the blank ones at both ends.
func trimmed(text string) []string {
	lines := strings.Split(text, "\n")
	isText := func(l string) bool { return strings.TrimSpace(l) != "" }
	from := slices.IndexFunc(lines, isText)
	if from < 0 {
		return nil
	}
	lines = lines[from:]
	for !isText(lines[len(lines)-1]) {
		lines = lines[:len(lines)-1]
	}
	return lines
}

// decodeValue reads an op's value into v, refusing a key v does not have.
func decodeValue(value, v any) error {
	data, err := json.Marshal(value)
	if err != nil {
		return err
	}
	dec := json.NewDecoder(bytes.NewReader(data))
	dec.DisallowUnknownFields()
	return dec.Decode(v)
}

// writeSteps is steps as a numbered list. A step old already holds keeps the
// lines it is written on, whatever its number was, so that changing one step
// does not rewrap the others; a changed step keeps the code under it, which
// an editor's rows do not show.
func writeSteps(steps []stepValue, old []string) ([]string, error) {
	was := flows.ReadSteps(old)
	for i := range steps {
		steps[i].Text = strings.Join(strings.Fields(steps[i].Text), " ")
		if steps[i].Text == "" {
			return nil, fmt.Errorf("step %d says nothing; write what the person does, or remove it", i+1)
		}
	}
	from := matchSteps(steps, was)
	var out []string
	for i, st := range steps {
		var before flows.StepLines
		if from[i] >= 0 {
			before = was[from[i]]
			if isSameStep(st, before) {
				out = append(out, flows.Renumber(before.Lines, i+1)...)
				continue
			}
		}
		number := fmt.Sprintf("%d. ", i+1)
		out = append(out, number+st.Text)
		if len(before.Code) > 0 {
			out = append(out, flows.Renumber(append([]string{before.Lines[0]}, before.Code...), i+1)[1:]...)
		}
		for _, b := range st.Branches {
			if b = strings.Join(strings.Fields(b), " "); b != "" {
				out = append(out, strings.Repeat(" ", len(number))+"- "+b)
			}
		}
	}
	return out, nil
}

// matchSteps is the index in was that each step comes from, or -1 for a new
// one: the steps alike at both ends, then those alike in between, in order.
// When as many steps are left over on both sides, they were changed in place.
func matchSteps(steps []stepValue, was []flows.StepLines) []int {
	from := make([]int, len(steps))
	for i := range from {
		from[i] = -1
	}
	isUsed := make([]bool, len(was))
	match := func(i, at int) { from[i], isUsed[at] = at, true }
	start := 0
	for start < min(len(steps), len(was)) && isSameStep(steps[start], was[start]) {
		match(start, start)
		start++
	}
	for i, at := len(steps)-1, len(was)-1; min(i, at) >= start && isSameStep(steps[i], was[at]); i, at = i-1, at-1 {
		match(i, at)
	}
	var changed, left []int
	for i, st := range steps {
		if from[i] >= 0 {
			continue
		}
		at := slices.IndexFunc(was, func(w flows.StepLines) bool { return !isUsed[w.Number-1] && isSameStep(st, w) })
		if at < 0 {
			changed = append(changed, i)
			continue
		}
		match(i, at)
	}
	for at := range was {
		if !isUsed[at] {
			left = append(left, at)
		}
	}
	if len(changed) == len(left) {
		for n, i := range changed {
			from[i] = left[n]
		}
	}
	return from
}

func isSameStep(st stepValue, was flows.StepLines) bool {
	return st.Text == strings.Join(strings.Fields(was.Text), " ") && slices.Equal(st.Branches, was.Branches)
}
