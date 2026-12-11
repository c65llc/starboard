// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package capture

import (
	"encoding/json"
	"io/fs"
	"testing"
	"testing/fstest"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/c65llc/starboard/internal/project"
)

const cfg = `version: 1
platforms:
  web:
    formFactors: [web-wide, phone, nowhere]
  ios:
    formFactors: [phone]
  cli: {}
areas: [trip]
`

const screens = `screens:
  trip.timeline:
    title: Timeline
    area: trip
    presentation: root
    status: {ios: proposed}
  trip.map:
    title: Map
    area: trip
    presentation: push
    platforms: [ios]
    platformNote: iOS only
  trip.new:
    title: New
    area: trip
    presentation: sheet
    status: proposed
`

func load(t *testing.T) *project.Project {
	t.Helper()
	p, _, err := project.Load(project.MemFS{"starboard.yaml": []byte(cfg), "docs/flows/screens.yaml": []byte(screens)})
	require.NoError(t, err)
	require.NotNil(t, p)
	return p
}

func TestBuild(t *testing.T) {
	plan, err := Build(load(t), Options{Dir: "caps", Appearance: "dark"})
	require.NoError(t, err)
	assert.Equal(t, 1, plan.Version)
	assert.Equal(t, "dark", plan.Appearance)
	var got []string
	for _, s := range plan.Shots {
		got = append(got, s.File)
		assert.Empty(t, s.Label, "no pass, no label")
	}
	// Shipped only; each platform's configured form factors that exist;
	// screens on a subset of platforms only there.
	assert.Equal(t, []string{
		"caps/web/trip.timeline.web-wide.png",
		"caps/web/trip.timeline.phone.png",
		"caps/ios/trip.map.phone.png",
	}, got)
	assert.Equal(t, Shot{
		Screen: "trip.timeline", Title: "Timeline", Presentation: "root", Platform: "web",
		FormFactor: "web-wide", Width: 1440, Height: 900, File: "caps/web/trip.timeline.web-wide.png",
	}, plan.Shots[0])
}

func TestBuildSomeScreensWithAPass(t *testing.T) {
	plan, err := Build(load(t), Options{Dir: "c", Pass: "004", Screens: []string{"trip.map"}})
	require.NoError(t, err)
	require.Len(t, plan.Shots, 1)
	assert.Equal(t, "004-ios-trip-map-phone", plan.Shots[0].Label)

	_, err = Build(load(t), Options{Screens: []string{"trip.gone"}})
	var unknown *UnknownScreenError
	require.ErrorAs(t, err, &unknown)
	assert.EqualError(t, err, "unknown screen trip.gone")
}

func TestBuildSomePlatforms(t *testing.T) {
	plan, err := Build(load(t), Options{Dir: "c", Platforms: []string{"ios"}})
	require.NoError(t, err)
	require.Len(t, plan.Shots, 1)
	assert.Equal(t, "c/ios/trip.map.phone.png", plan.Shots[0].File)

	_, err = Build(load(t), Options{Platforms: []string{"windows"}})
	var unknown *UnknownPlatformError
	require.ErrorAs(t, err, &unknown)
	assert.EqualError(t, err, "unknown platform windows; starboard.yaml configures web, ios, cli")
}

func TestBuildOnlyTheScreensFormFactors(t *testing.T) {
	p := load(t)
	p.Registry.Screens["trip.timeline"].FormFactors = []string{"phone"}
	plan, err := Build(p, Options{Dir: "c", Screens: []string{"trip.timeline"}})
	require.NoError(t, err)
	require.Len(t, plan.Shots, 1)
	assert.Equal(t, "c/web/trip.timeline.phone.png", plan.Shots[0].File)
}

func TestBuildNothingShipped(t *testing.T) {
	plan, err := Build(load(t), Options{Screens: []string{"trip.new"}})
	require.NoError(t, err)
	assert.NotNil(t, plan.Shots)
	assert.Contains(t, string(plan.JSON()), `"shots": []`)
}

func TestJSON(t *testing.T) {
	plan, err := Build(load(t), Options{Dir: "c", Appearance: "light", Pass: "001", Screens: []string{"trip.map"}})
	require.NoError(t, err)
	var back Plan
	require.NoError(t, json.Unmarshal(plan.JSON(), &back))
	assert.Equal(t, plan, back)
	assert.Equal(t, byte('\n'), plan.JSON()[len(plan.JSON())-1])
}

type brokenFS struct{}

func (brokenFS) Open(string) (fs.File, error) { return nil, fs.ErrPermission }

func TestCheck(t *testing.T) {
	plan := Plan{Shots: []Shot{{File: "a.png"}, {File: "b.png"}, {File: "c.png"}, {File: "d"}, {File: "e.png"}}}
	fsys := fstest.MapFS{
		"a.png":   {Data: append(append([]byte{}, pngMagic...), 1, 2)},
		"c.png":   {Data: []byte("GIF89a....")},
		"d/x.png": {Data: pngMagic},
		"e.png":   {Data: []byte{0x89}},
	}
	var got []string
	for _, p := range Check(fsys, plan) {
		got = append(got, p.Shot.File+" "+p.Why)
	}
	assert.Equal(t, []string{"b.png was not written", "c.png is not a PNG", "d is not a PNG", "e.png is not a PNG"}, got)

	probs := Check(brokenFS{}, Plan{Shots: []Shot{{File: "a.png"}}})
	require.Len(t, probs, 1)
	assert.Contains(t, probs[0].Why, "cannot be read")
}
