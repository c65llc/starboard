// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package flows

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const joinPath = `// Where most people start.
@home.trips // the root
  #join   -> @sharing.join
  #people ->@home.trips~empty   when "there are   none"

@sharing.join
  // The happy path.
  #form/join -> @trip.timeline // signed in
  ->"Code \"not\" found // yet"
"Code \"not\" found // yet"
  -> @sharing.join
@trip.lonely

// The end.
`

const joinCanonical = `// Where most people start.
@home.trips // the root
  #join   -> @sharing.join
  #people -> @home.trips~empty when "there are none"

@sharing.join
  // The happy path.
  #form/join -> @trip.timeline // signed in
             -> "Code \"not\" found // yet"

"Code \"not\" found // yet"
  -> @sharing.join

@trip.lonely

// The end.`

func readPath(t *testing.T, src string) Path {
	t.Helper()
	p, ds := ParsePath(strings.Split(src, "\n"), 1)
	require.Empty(t, ds)
	return p
}

func TestPathCanonicalForm(t *testing.T) {
	p := readPath(t, joinPath)
	assert.Equal(t, joinCanonical, p.String())
	assert.Equal(t, joinCanonical, readPath(t, joinCanonical).String(), "canonical form is stable")
	assert.NoError(t, p.Check())

	var stops []string
	for _, pl := range p.Places {
		stops = append(stops, pl.String())
	}
	assert.Equal(t, []string{"@home.trips", "@sharing.join", `"Code \"not\" found // yet"`, "@trip.lonely", "@home.trips~empty", "@trip.timeline"}, stops,
		"the file's order, then the places only pointed at")
	assert.Equal(t, Stop{Moment: `Code "not" found // yet`}, p.Places[2].Stop)
	assert.Equal(t, "there are none", p.Places[0].Moves[1].When)
	assert.Zero(t, p.Places[5].Line)
	assert.Empty(t, Path{}.String())
}

func TestPathGathersAPlaceWrittenTwice(t *testing.T) {
	p := readPath(t, "@a.b\n  -> @c.d\n@c.d // kept\n@a.b\n  -> @e.f\n")
	assert.Equal(t, "@a.b\n  -> @c.d\n  -> @e.f\n\n@c.d // kept", p.String())

	p = readPath(t, "@a.b~empty\n@a.b~full\n  -> @a.b~empty\n")
	assert.Equal(t, "@a.b~empty\n\n@a.b~full\n  -> @a.b~empty", p.String(), "the first state of a screen stays first")
	p = readPath(t, "@c.d\n@a.b\n  -> @c.d\n")
	assert.Equal(t, "@c.d\n\n@a.b\n  -> @c.d", p.String(), "the first place stays first")
	p = readPath(t, "@a.b\n  -> @c.d~empty\n  -> @c.d~full\n@c.d~full\n@c.d~empty\n")
	assert.Equal(t, "@c.d~full", strings.Split(p.String(), "\n\n")[1], "as does the first of two with no moves")

	p = readPath(t, "@a.b // first\n  -> @c.d\n// why\n@a.b // second\n@a.b // first\n")
	assert.Equal(t, "// why\n// second\n@a.b // first\n  -> @c.d", p.String(), "a repeated place keeps what each line said")
}

func TestPathRefs(t *testing.T) {
	assert.Equal(t, []Ref{
		{Screen: "home.trips", Line: 2, InDiagram: true},
		{Screen: "home.trips", Region: "join", Line: 3, InDiagram: true},
		{Screen: "sharing.join", Line: 3, InDiagram: true},
		{Screen: "home.trips", Region: "people", Line: 4, InDiagram: true},
		{Screen: "home.trips", State: "empty", Line: 4, InDiagram: true},
		{Screen: "sharing.join", Line: 6, InDiagram: true},
		{Screen: "sharing.join", Region: "form/join", Line: 8, InDiagram: true},
		{Screen: "trip.timeline", Line: 8, InDiagram: true},
		{Screen: "sharing.join", Line: 11, InDiagram: true},
		{Screen: "trip.lonely", Line: 12, InDiagram: true},
	}, readPath(t, joinPath).refs())
}

func TestPathErrors(t *testing.T) {
	for src, want := range map[string]string{
		"home.trips":                 `start a block with a @screen or a "quoted moment", not home.trips`,
		`""`:                         `start a block with a @screen or a "quoted moment", not ""`,
		"  -> @a.b":                  "a move needs the @screen it leaves on an unindented line above it",
		"@a.b\n  #x to @c.d":         `write a move as #region -> @screen, or -> @screen, with an optional when "condition"; not #x to @c.d`,
		"@a.b\n  -> \" \"":           `write a move as #region -> @screen, or -> @screen, with an optional when "condition"; not -> " "`,
		"\"Late\"\n  #x -> @c.d":     `"Late" is not a screen, so it has no #x; write -> @c.d`,
		"@a.b\noops\n  -> @c.d":      `start a block with a @screen or a "quoted moment", not oops`,
		"@a.b\n  -> @c.d when later": `write a move as #region -> @screen, or -> @screen, with an optional when "condition"; not -> @c.d when later`,
	} {
		_, ds := ParsePath(strings.Split(src, "\n"), 7)
		require.NotEmpty(t, ds, src)
		assert.Equal(t, "flow-section-invalid", ds[0].Rule)
		assert.Equal(t, want, ds[0].Message, src)
		assert.GreaterOrEqual(t, ds[0].Line, 7)
	}
}

func TestPathCheckRefusesWhatWouldNotReadBack(t *testing.T) {
	bad := func(s Stop, m ...Move) Path { return Path{Places: []Place{{Stop: s, Moves: m}}} }
	for name, p := range map[string]Path{
		"no stop":          bad(Stop{}),
		"bad screen":       bad(Stop{Screen: "Trip"}),
		"region of moment": bad(Stop{Moment: "x"}, Move{Region: "a", To: Stop{Screen: "a.b"}}),
		"bad region":       bad(Stop{Screen: "a.b"}, Move{Region: "A b", To: Stop{Screen: "a.b"}}),
		"twice": {Places: []Place{
			{Stop: Stop{Screen: "a.b"}, Moves: []Move{{To: Stop{Screen: "c.d"}}}},
			{Stop: Stop{Screen: "a.b"}, Moves: []Move{{To: Stop{Screen: "e.f"}}}},
		}},
	} {
		assert.Error(t, p.Check(), name)
	}
}

func TestPlaceAndRegionOfALine(t *testing.T) {
	screen, ok := PlaceOf("@a.b~empty // note")
	assert.Equal(t, "a.b", screen)
	assert.True(t, ok)
	screen, ok = PlaceOf("not a place")
	assert.Empty(t, screen)
	assert.True(t, ok, "it still ends the place above")
	for _, l := range []string{"", "  -> @a.b", "// note"} {
		_, ok = PlaceOf(l)
		assert.False(t, ok, l)
	}
	from, to, ok := RegionOf("  #pro/choose -> @a.b")
	assert.True(t, ok)
	assert.Equal(t, "pro/choose", "  #pro/choose -> @a.b"[from:to])
	_, _, ok = RegionOf("  -> @a.b")
	assert.False(t, ok)
}
