// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package compsync

import (
	"context"

	"github.com/c65llc/starboard/internal/compplan"
)

// Size contains a frame's positive finite design-coordinate dimensions.
type Size struct{ Width, Height float64 }

// FrameReader reads version-pinned bounds, keyed by canonical node ID.
type FrameReader interface {
	Bounds(context.Context, []string, string) (map[string]Size, error)
}

// RenderedPNG contains validated PNG bytes and their actual decoded pixel dimensions.
// The infrastructure renderer must derive Width and Height from the image bytes.
type RenderedPNG struct {
	Bytes         []byte
	Width, Height int
}

// ImageRenderer returns validated PNGs and actual dimensions at a pinned version/scale.
type ImageRenderer interface {
	Render(context.Context, []string, string, float64) (map[string]RenderedPNG, error)
}

// ReuseChecker verifies source identity, dimensions and committed PNG digest for
// a version. Failure is best-effort: Pull reports it and fetches a fresh image.
type ReuseChecker interface {
	Reusable(context.Context, compplan.Comp, string) (bool, error)
}

// Change is a staged PNG and version for one selected comp. PNG bytes are owned
// by the result; callers must recheck source/output snapshots before any writes.
type Change struct {
	Comp    compplan.Comp
	Version string
	PNG     []byte
}

// Result contains complete staged changes, verified reused targets and cache warnings.
// A failed Pull returns no Changes, and never writes files.
type Result struct {
	Changes  []Change
	Reused   []compplan.Comp
	Warnings []error
}
