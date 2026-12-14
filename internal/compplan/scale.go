// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Package compplan computes pure export decisions for Figma-backed design comps.
package compplan

import (
	"fmt"
	"math"
)

// Target pairs a frame's design-coordinate bounds with form-factor pixel needs.
// Every dimension must be positive and frame dimensions must be finite.
type Target struct {
	FrameWidth, FrameHeight float64
	Width, Height           int
}

// PlanningError describes an unsupported batch and the settings to fix.
type PlanningError struct {
	detail string
	cause  error
}

// Error returns the actionable export planning diagnostic.
func (e *PlanningError) Error() string { return "Comp export: " + e.detail }

// ExportScale returns one sufficient scale for a file's complete target batch.
// It preserves inputs and frame aspect ratios. Empty/invalid targets, scales
// above 4 and exports above 32 million pixels return PlanningError. Scales below
// 0.01 use that supported minimum. No network request or image conversion occurs.
// For example, a 100x100 frame targeting 200x100 pixels requires scale 2.
func ExportScale(targets []Target) (float64, error) {
	if len(targets) == 0 {
		return 0, &PlanningError{detail: "No frames were selected. Select at least one Figma comp and retry"}
	}
	scale := 0.01
	for index, target := range targets {
		if !positiveFinite(target.FrameWidth) || !positiveFinite(target.FrameHeight) || target.Width <= 0 || target.Height <= 0 {
			return 0, &PlanningError{detail: fmt.Sprintf("Target %d has invalid dimensions. Fix its frame geometry or configured form-factor width and height, then retry", index+1)}
		}
		scale = max(scale, float64(target.Width)/target.FrameWidth, float64(target.Height)/target.FrameHeight)
	}
	if scale > 4 {
		return 0, &PlanningError{detail: "Selected targets require an export scale above 4. Enlarge the Figma frame or reduce configured form-factor dimensions, then retry"}
	}
	for index, target := range targets {
		width, height := math.Ceil(target.FrameWidth*scale), math.Ceil(target.FrameHeight*scale)
		if width*height > 32_000_000 {
			return 0, &PlanningError{detail: fmt.Sprintf("Target %d exceeds 32 million pixels at the shared scale. Reduce target dimensions or move frames requiring different scales to separate Figma files, then retry", index+1)}
		}
	}
	return scale, nil
}

func positiveFinite(value float64) bool {
	return value > 0 && !math.IsNaN(value) && !math.IsInf(value, 0)
}

// Unwrap retains the original source-validation cause where present.
func (e *PlanningError) Unwrap() error { return e.cause }
