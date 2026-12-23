// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package core

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"

	"github.com/c65llc/starboard/internal/flows"
)

// stepValue is one step as setFlowSteps takes it. Code is FlowStep.Code
// again; without it, a step takes the code of the old one it is like.
type stepValue struct {
	Text     string   `json:"text"`
	Branches []string `json:"branches"`
	Code     *string  `json:"code"`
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
// does not rewrap the others.
func writeSteps(steps []stepValue, old []string) ([]string, error) {
	was := flows.ReadSteps(old)
	var out []string
	for i, st := range steps {
		number := fmt.Sprintf("%d. ", i+1)
		st.Text = strings.Join(strings.Fields(st.Text), " ")
		if st.Text == "" {
			return nil, fmt.Errorf("step %d says nothing; write what the person does, or remove it", i+1)
		}
		if at := slices.IndexFunc(was, st.isLike); at >= 0 {
			out = append(out, flows.Renumber(was[at].Lines, i+1)...)
			was = slices.Delete(was, at, at+1)
			continue
		}
		out = append(out, number+st.Text)
		indent := strings.Repeat(" ", len(number))
		if st.Code != nil && *st.Code != "" {
			for _, l := range strings.Split(*st.Code, "\n") {
				if l != "" {
					l = indent + l
				}
				out = append(out, l)
			}
		}
		for _, b := range st.Branches {
			if b = strings.Join(strings.Fields(b), " "); b != "" {
				out = append(out, indent+"- "+b)
			}
		}
	}
	if len(flows.ReadSteps(out)) != len(steps) {
		return nil, errors.New("a code block under a step is never closed; close it in the source first")
	}
	return out, nil
}

// isLike reports whether was says what st does.
func (st stepValue) isLike(was flows.StepLines) bool {
	return st.Text == strings.Join(strings.Fields(was.Text), " ") && slices.Equal(st.Branches, was.Branches) &&
		(st.Code == nil || *st.Code == was.Code)
}
