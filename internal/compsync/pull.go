// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package compsync

import (
	"context"
	"fmt"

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

// Pull validates every target, reads one version per file and stages one image
// batch per file with cache misses, pinned to that version and a sufficient scale.
// Cache failures are retained warnings and cause fresh fetching. No changes are
// returned on any provider/planning failure; no file or cache is written here.
func (s Service) Pull(ctx context.Context, comps []compplan.Comp) (Result, error) {
	if ctx == nil || s.Versions == nil || s.Frames == nil || s.Images == nil {
		return Result{}, &OperationError{detail: "Pull requires a context and metadata, geometry and image providers"}
	}
	batches, err := compplan.BuildBatches(comps)
	if err != nil {
		return Result{}, err
	}
	result := Result{}
	for _, batch := range batches {
		version, err := s.version(ctx, batch)
		if err != nil {
			return Result{Warnings: result.Warnings}, err
		}
		var pending []compplan.PlannedComp
		for _, comp := range batch.Comps {
			if s.Reuse != nil && comp.Version == version {
				hit, err := s.Reuse.Reusable(ctx, comp.Comp, version)
				if err != nil {
					result.Warnings = append(result.Warnings, fmt.Errorf("comp cache %s/%s could not be read; fetching a fresh PNG: %w", comp.Screen, comp.FormFactor, err))
				} else if hit {
					result.Reused = append(result.Reused, comp.Comp)
					continue
				}
			}
			pending = append(pending, comp)
		}
		if len(pending) == 0 {
			continue
		}
		changes, err := s.fetch(ctx, pending, version)
		if err != nil {
			return Result{Warnings: result.Warnings}, err
		}
		result.Changes = append(result.Changes, changes...)
	}
	return result, nil
}

func (s Service) fetch(ctx context.Context, comps []compplan.PlannedComp, version string) ([]Change, error) {
	addresses := []string{}
	seen := map[string]bool{}
	for _, comp := range comps {
		if !seen[comp.Source.NodeID] {
			addresses = append(addresses, comp.URL)
			seen[comp.Source.NodeID] = true
		}
	}
	frames, err := s.Frames.Bounds(ctx, addresses, version)
	if err != nil {
		return nil, &OperationError{detail: "Reading frame geometry failed", cause: err}
	}
	targets := make([]compplan.Target, 0, len(comps))
	for _, comp := range comps {
		size := frames[comp.Source.NodeID]
		targets = append(targets, compplan.Target{FrameWidth: size.Width, FrameHeight: size.Height, Width: comp.Width, Height: comp.Height})
	}
	scale, err := compplan.ExportScale(targets)
	if err != nil {
		return nil, &OperationError{detail: "Planning the file export scale failed", cause: err}
	}
	images, err := s.Images.Render(ctx, addresses, version, scale)
	if err != nil {
		return nil, &OperationError{detail: "Rendering the selected PNGs failed", cause: err}
	}
	changes := make([]Change, 0, len(comps))
	for _, comp := range comps {
		image := images[comp.Source.NodeID]
		if len(image.Bytes) == 0 {
			return nil, &OperationError{detail: "The image provider omitted a selected frame PNG"}
		}
		if image.Width < comp.Width || image.Height < comp.Height {
			return nil, &OperationError{detail: fmt.Sprintf("The PNG for %s/%s is %dx%d; it needs at least %dx%d pixels", comp.Screen, comp.FormFactor, image.Width, image.Height, comp.Width, comp.Height)}
		}
		changes = append(changes, Change{Comp: comp.Comp, Version: version, PNG: append([]byte(nil), image.Bytes...)})
	}
	return changes, nil
}
