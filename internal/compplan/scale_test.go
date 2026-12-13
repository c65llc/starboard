// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package compplan_test

import (
	"errors"
	"math"
	"reflect"
	"strings"
	"testing"

	"github.com/c65llc/starboard/internal/compplan"
)

func TestExportScaleCoversEveryTargetWithoutChangingInputs(t *testing.T) {
	for _, test := range []struct {
		name     string
		targets  []compplan.Target
		expected float64
	}{
		{"width", []compplan.Target{{FrameWidth: 100, FrameHeight: 100, Width: 200, Height: 100}}, 2},
		{"height", []compplan.Target{{FrameWidth: 200, FrameHeight: 100, Width: 200, Height: 300}}, 3},
		{"maximum across frames", []compplan.Target{{FrameWidth: 100, FrameHeight: 100, Width: 100, Height: 100}, {FrameWidth: 300, FrameHeight: 200, Width: 900, Height: 400}}, 3},
		{"minimum", []compplan.Target{{FrameWidth: 10000, FrameHeight: 10000, Width: 1, Height: 1}}, 0.01},
		{"maximum", []compplan.Target{{FrameWidth: 10, FrameHeight: 10, Width: 40, Height: 40}}, 4},
		{"pixel ceiling", []compplan.Target{{FrameWidth: 8000, FrameHeight: 4000, Width: 8000, Height: 4000}}, 1},
	} {
		t.Run(test.name, func(t *testing.T) {
			before := append([]compplan.Target(nil), test.targets...)
			scale, err := compplan.ExportScale(test.targets)
			if err != nil || scale != test.expected {
				t.Fatalf("scale=%v error=%v", scale, err)
			}
			if !reflect.DeepEqual(before, test.targets) {
				t.Fatal("targets mutated")
			}
		})
	}
}

func TestExportScaleRefusesInvalidOrUnsupportedTargets(t *testing.T) {
	valid := compplan.Target{FrameWidth: 100, FrameHeight: 100, Width: 100, Height: 100}
	targets := [][]compplan.Target{nil, {{FrameWidth: 1, FrameHeight: 1, Width: 5, Height: 1}}, {{FrameWidth: 8001, FrameHeight: 4000, Width: 8001, Height: 4000}}, {{FrameWidth: 1e308, FrameHeight: 1e308, Width: 1, Height: 1}}, {{FrameWidth: 4000, FrameHeight: 4000, Width: 4000, Height: 4000}, {FrameWidth: 100, FrameHeight: 100, Width: 200, Height: 200}}}
	for _, invalid := range []float64{0, -1, math.NaN(), math.Inf(1), math.Inf(-1)} {
		width := valid
		width.FrameWidth = invalid
		targets = append(targets, []compplan.Target{width})
		height := valid
		height.FrameHeight = invalid
		targets = append(targets, []compplan.Target{height})
	}
	for _, invalid := range []int{0, -1} {
		width := valid
		width.Width = invalid
		targets = append(targets, []compplan.Target{width})
		height := valid
		height.Height = invalid
		targets = append(targets, []compplan.Target{height})
	}
	for _, batch := range targets {
		_, err := compplan.ExportScale(batch)
		var failure *compplan.PlanningError
		if !errors.As(err, &failure) || !strings.Contains(err.Error(), "retry") {
			t.Fatalf("targets=%+v error=%v", batch, err)
		}
	}
}
