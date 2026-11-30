// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package core

import (
	"strings"
	"sync"
	"sync/atomic"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/c65llc/starboard/internal/design"
)

const contractFile = "brand/design-system/generated/json/tokens.json"

// countParses swaps the contract parser for one that counts its calls and
// empties the cache, restoring both when t ends.
func countParses(t *testing.T) *atomic.Int64 {
	t.Helper()
	var n atomic.Int64
	old := parseContract
	parseContract = func(b []byte) (*design.Contract, error) {
		n.Add(1)
		return old(b)
	}
	contracts.reset()
	t.Cleanup(func() {
		parseContract = old
		contracts.reset()
	})
	return &n
}

// lighterDark is withDesign with the dark surface lighter: the same project,
// another contract.
func lighterDark(t *testing.T) Files {
	t.Helper()
	f := withDesign(t, "")
	require.Equal(t, 1, strings.Count(f[contractFile], "0.18,"), "the fixture's dark surface")
	f[contractFile] = strings.Replace(f[contractFile], "0.18,", "0.3,", 1)
	return f
}

// The contract is parsed once per content, not once per call (#45).
func TestRenderParsesTheContractOncePerHash(t *testing.T) {
	n := countParses(t)
	f := withDesign(t, "")
	first, err := Render(f, "trip.timeline", "phone", dark())
	require.NoError(t, err)
	_, err = RenderLayout(f, "trip.timeline", "phone", dark())
	require.NoError(t, err)
	_, err = RenderMany(f, []RenderReq{{Screen: "trip.timeline", FormFactor: "phone"}}, &Theme{})
	require.NoError(t, err)
	_, err = Walkthrough(f, "add-activity", "phone", dark())
	require.NoError(t, err)
	_, err = Model(f)
	require.NoError(t, err)
	again, err := Render(withDesign(t, ""), "trip.timeline", "phone", dark()) // a fresh Files, the same bytes
	require.NoError(t, err)
	assert.Equal(t, first, again)
	assert.Equal(t, int64(1), n.Load())
}

// A changed contract has a new hash, so it is parsed again and drawn as it
// now is; going back to the old bytes is still correct.
func TestRenderSeesAChangedContract(t *testing.T) {
	n := countParses(t)
	f := withDesign(t, "")
	before, err := Render(f, "trip.timeline", "phone", dark())
	require.NoError(t, err)
	require.Contains(t, before, `fill="#121212"`)

	changed := lighterDark(t)
	after, err := Render(changed, "trip.timeline", "phone", dark())
	require.NoError(t, err)
	assert.NotEqual(t, before, after)
	assert.NotContains(t, after, `fill="#121212"`)
	assert.Equal(t, int64(2), n.Load())

	back, err := Render(f, "trip.timeline", "phone", dark())
	require.NoError(t, err)
	assert.Equal(t, before, back)
	assert.Equal(t, int64(2), n.Load(), "both contents stay cached")
}

// The cache holds a few contracts, never more.
func TestContractCacheIsBounded(t *testing.T) {
	n := countParses(t)
	for i := range 3 * contractCacheSize {
		f := withDesign(t, "")
		f[contractFile] = strings.Replace(f[contractFile], "{", "{ "+strings.Repeat(" ", i), 1)
		_, err := Render(f, "trip.timeline", "phone", dark())
		require.NoError(t, err)
	}
	assert.Equal(t, int64(3*contractCacheSize), n.Load())
	assert.LessOrEqual(t, contracts.len(), contractCacheSize)
}

// A contract that does not parse is remembered as unusable too, and still
// draws neutral.
func TestContractCacheKeepsAnInvalidContract(t *testing.T) {
	n := countParses(t)
	f := withDesign(t, "")
	f[contractFile] = "{nope"
	neutral, err := Render(f, "trip.timeline", "phone", nil)
	require.NoError(t, err)
	for range 2 {
		got, err := Render(f, "trip.timeline", "phone", dark())
		require.NoError(t, err)
		assert.Equal(t, neutral, got)
	}
	assert.Equal(t, int64(1), n.Load())
}

// Renders on many goroutines share the cache safely (run with -race).
func TestContractCacheIsSafeForConcurrentUse(t *testing.T) {
	countParses(t)
	want, err := Render(withDesign(t, ""), "trip.timeline", "phone", dark())
	require.NoError(t, err)
	other := lighterDark(t)
	var wg sync.WaitGroup
	for i := range 16 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			f := withDesign(t, "")
			if i%2 == 1 {
				f = other
			}
			got, err := Render(f, "trip.timeline", "phone", dark())
			assert.NoError(t, err)
			if i%2 == 0 {
				assert.Equal(t, want, got)
			}
		}()
	}
	wg.Wait()
}

// Model's axes are a copy: changing them does not change the cached contract.
func TestModelAxesAreACopy(t *testing.T) {
	countParses(t)
	f := withDesign(t, "")
	m, err := Model(f)
	require.NoError(t, err)
	require.NotEmpty(t, m.Design.Axes)
	m.Design.Axes[0].Name = "changed"
	m.Design.Axes[0].Values[0] = "changed"
	again, err := Model(f)
	require.NoError(t, err)
	assert.NotEqual(t, "changed", again.Design.Axes[0].Name)
	assert.NotEqual(t, "changed", again.Design.Axes[0].Values[0])
}
