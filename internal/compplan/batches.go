// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package compplan

import (
	"fmt"
	"io/fs"
	"maps"
	"path"
	"slices"
	"strings"

	"github.com/c65llc/starboard/internal/figma"
)

// Comp is one selected Figma comp with a normalized project-relative PNG path
// and its configured target dimensions. Version is the last recorded file version.
type Comp struct {
	Screen, FormFactor, URL, File, Version string
	Width, Height                          int
}

// PlannedComp retains authored values alongside the canonical remote identity.
type PlannedComp struct {
	Comp
	Source figma.Source
}

// Batch groups one file's sorted unique node IDs and deterministic comp targets.
type Batch struct {
	FileKey string
	NodeIDs []string
	Comps   []PlannedComp
}

// BuildBatches validates the complete selection before producing any request
// plan. It rejects invalid identities/dimensions/paths/URLs, duplicate targets and
// different frames sharing a case-equivalent destination with PlanningError. Parser causes remain
// available through errors.As. Empty input returns no batches. Input is unchanged.
func BuildBatches(comps []Comp) ([]Batch, error) {
	files := map[string]*Batch{}
	destinations := map[string]figma.Source{}
	targets := map[[2]string]bool{}
	for _, comp := range comps {
		if comp.Screen == "" || comp.FormFactor == "" || comp.Width <= 0 || comp.Height <= 0 {
			return nil, &PlanningError{detail: "A selected comp has missing identity or invalid target dimensions. Fix its screen, form factor, width and height, then retry"}
		}
		if !fs.ValidPath(comp.File) || strings.ContainsAny(comp.File, "\\:\x00") || !strings.EqualFold(path.Ext(comp.File), ".png") {
			return nil, &PlanningError{detail: "A selected comp needs a normalized project-relative PNG path using / and no parent segments. Fix its file path and retry"}
		}
		source, err := figma.ParseSource(comp.URL)
		if err != nil {
			return nil, &PlanningError{detail: "A selected comp has an invalid frame URL: " + err.Error() + "; fix the source and retry", cause: err}
		}
		target := [2]string{comp.Screen, comp.FormFactor}
		if targets[target] {
			return nil, &PlanningError{detail: fmt.Sprintf("Comp %s/%s is selected twice. Remove the duplicate target and retry", comp.Screen, comp.FormFactor)}
		}
		targets[target] = true
		for destination, previous := range destinations {
			if strings.EqualFold(destination, comp.File) && previous != source {
				return nil, &PlanningError{detail: fmt.Sprintf("PNG %s is shared by different Figma frames. Give each frame its own output path and retry", comp.File)}
			}
		}
		destinations[comp.File] = source
		batch := files[source.FileKey]
		if batch == nil {
			batch = &Batch{FileKey: source.FileKey}
			files[source.FileKey] = batch
		}
		batch.NodeIDs = append(batch.NodeIDs, source.NodeID)
		batch.Comps = append(batch.Comps, PlannedComp{Comp: comp, Source: source})
	}
	batches := make([]Batch, 0, len(files))
	for _, key := range slices.Sorted(maps.Keys(files)) {
		batch := files[key]
		slices.Sort(batch.NodeIDs)
		batch.NodeIDs = slices.Compact(batch.NodeIDs)
		slices.SortFunc(batch.Comps, func(left, right PlannedComp) int {
			if order := strings.Compare(left.Screen, right.Screen); order != 0 {
				return order
			}
			return strings.Compare(left.FormFactor, right.FormFactor)
		})
		batches = append(batches, *batch)
	}
	return batches, nil
}
