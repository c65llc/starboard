// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package render

import (
	"encoding/xml"
	"io"
	"regexp"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func isWellFormed(t *testing.T, svg []byte) {
	t.Helper()
	d := xml.NewDecoder(strings.NewReader(string(svg)))
	for {
		_, err := d.Token()
		if err == io.EOF {
			return
		}
		require.NoError(t, err)
	}
}

func all(svg []byte, pattern string) []string {
	var out []string
	for _, m := range regexp.MustCompile(pattern).FindAllStringSubmatch(string(svg), -1) {
		out = append(out, m[1])
	}
	return out
}

// TestFlow: each place is a card with a row for each way out, in columns
// from the start, and each move is one line.
func TestFlow(t *testing.T) {
	svg := Flow("Join & go", []FlowCard{
		{Title: "Your trips", Ref: "@home.trips", Exits: []FlowExit{{Label: "Join", To: 1}}},
		{Title: "Join a trip", Ref: "@sharing.join", Exits: []FlowExit{{Label: "Join", To: 2}, {Label: "Cancel", To: 0}, {Label: "Then", To: 3}}},
		{Title: "Timeline", Ref: "@trip.timeline"},
		{Title: "Code <not> found", Exits: []FlowExit{{Label: "Then", To: 1}}},
	})
	isWellFormed(t, svg)
	assert.Contains(t, string(svg), "<title>Join &amp; go</title>")
	assert.Equal(t, []string{"Your trips", "Join a trip", "Timeline", "Code &lt;not&gt; found"}, all(svg, `class="title"[^>]*>([^<]*)<`))
	assert.Equal(t, []string{"@home.trips", "@sharing.join", "@trip.timeline"}, all(svg, `class="ref"[^>]*>([^<]*)<`))
	assert.Len(t, all(svg, `class="start"[^>]*>(Start)<`), 1)
	assert.Len(t, all(svg, `(class="move")`), 5)
	assert.Len(t, all(svg, `(stroke-dasharray)`), 1, "the moment")

	at := all(svg, `class="place" x="([\d.]+)"`)
	assert.Equal(t, at[2], at[3], "both one step after the join screen")
	assert.NotEqual(t, at[0], at[1])
}

// TestFlowStacksInExitOrder: a column's cards stand in the order of the
// exits that lead to them, whatever order the cards come in.
func TestFlowStacksInExitOrder(t *testing.T) {
	svg := Flow("Fork", []FlowCard{
		{Title: "A", Ref: "@a.a", Exits: []FlowExit{{Label: "First", To: 2}, {Label: "Second", To: 1}}},
		{Title: "Lower", Ref: "@b.b"},
		{Title: "Upper", Ref: "@c.c"},
	})
	assert.Equal(t, []string{"24", "100", "24"}, all(svg, `class="place" x="[\d.]+" y="([\d.]+)"`))
}

// TestFlowLanes: a line that does not lead to the next column goes under
// every card, in a lane no other line has.
func TestFlowLanes(t *testing.T) {
	svg := Flow("Loop", []FlowCard{
		{Title: "A", Ref: "@a.a", Exits: []FlowExit{{Label: "On", To: 1}, {Label: "Again", To: 0}}},
		{Title: "B", Ref: "@b.b", Exits: []FlowExit{{Label: "Back", To: 0}}},
	})
	isWellFormed(t, svg)
	var lanes []string
	for _, d := range all(svg, `class="move" d="([^"]*)"`) {
		if turns := regexp.MustCompile(`V[\d.]+`).FindAllString(d, -1); len(turns) == 2 {
			lanes = append(lanes, turns[0])
		}
	}
	require.Len(t, lanes, 2, "to itself, and back")
	assert.NotEqual(t, lanes[0], lanes[1])
	assert.Greater(t, lanes[0], "V120", "under the taller card, 24 + 48 + 2 rows of 24")
}

func TestFlowOfOnePlaceAndOfPlacesNothingLeadsTo(t *testing.T) {
	isWellFormed(t, Flow("Empty", nil))
	svg := Flow("Apart", []FlowCard{{Title: "A", Ref: "@a.a"}, {Title: "B", Ref: "@b.b"}})
	isWellFormed(t, svg)
	at := all(svg, `class="place" x="([\d.]+)"`)
	assert.Equal(t, at[0], at[1])
}
