// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package compsync

import (
	"context"
	"fmt"
	"slices"
	"strings"

	"github.com/c65llc/starboard/internal/compplan"
)

// Pull validates every target, reads one version per file and stages one image
// batch per file with cache misses, pinned to that version and a sufficient scale.
// Rewriting a shared output refreshes all its selected targets, even cache hits.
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
		cached := make([]bool, len(batch.Comps))
		var refreshing []string
		for index, comp := range batch.Comps {
			if s.Reuse != nil && comp.Version == version {
				hit, err := s.Reuse.Reusable(ctx, comp.Comp, version)
				if err != nil {
					result.Warnings = append(result.Warnings, fmt.Errorf("comp cache %s/%s could not be read; fetching a fresh PNG: %w", comp.Screen, comp.FormFactor, err))
				} else if hit {
					cached[index] = true
					continue
				}
			}
			refreshing = append(refreshing, comp.File)
		}
		for index, comp := range batch.Comps {
			// Replacing a shared PNG must still satisfy every selected user of it.
			if cached[index] && !slices.ContainsFunc(refreshing, func(file string) bool {
				return strings.EqualFold(file, comp.File)
			}) {
				result.Reused = append(result.Reused, comp.Comp)
				continue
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
