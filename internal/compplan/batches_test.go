// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package compplan_test

import (
	"errors"
	"reflect"
	"testing"

	"github.com/c65llc/starboard/internal/compplan"
	"github.com/c65llc/starboard/internal/figma"
)

func sampleComp() compplan.Comp {
	return compplan.Comp{Screen: "plans.home", FormFactor: "phone", URL: "https://www.figma.com/design/KeyA/Home?node-id=1-2", File: "docs/comps/home.png", Width: 390, Height: 844}
}

func TestBuildBatchesCanonicalizesDeduplicatesAndSortsWithoutMutation(t *testing.T) {
	first := sampleComp()
	second := first
	second.Screen = "plans.other"
	second.URL = "https://figma.com/file/KeyA/Cosmetic?node-id=1:2&t=sharing"
	second.FormFactor = "desktop"
	third := first
	third.Screen = "plans.third"
	third.URL = "https://figma.com/design/KeyA/X?node-id=2-3"
	third.File = "docs/comps/third.png"
	fourth := first
	fourth.Screen = "plans.fourth"
	fourth.URL = "https://figma.com/design/KeyB/X?node-id=9-1"
	fourth.File = "docs/comps/fourth.png"
	input := []compplan.Comp{fourth, third, second, first}
	before := append([]compplan.Comp(nil), input...)
	batches, err := compplan.BuildBatches(input)
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(input, before) {
		t.Fatal("input mutated")
	}
	if len(batches) != 2 || batches[0].FileKey != "KeyA" || batches[1].FileKey != "KeyB" {
		t.Fatalf("batches=%+v", batches)
	}
	if !reflect.DeepEqual(batches[0].NodeIDs, []string{"1:2", "2:3"}) {
		t.Fatalf("nodes=%v", batches[0].NodeIDs)
	}
	if len(batches[0].Comps) != 3 || batches[0].Comps[0].Screen != "plans.home" || batches[0].Comps[1].Screen != "plans.other" || batches[0].Comps[2].Screen != "plans.third" {
		t.Fatalf("comps=%+v", batches[0].Comps)
	}
	if batches[0].Comps[0].Source != (figma.Source{FileKey: "KeyA", NodeID: "1:2"}) {
		t.Fatal("wrong source identity")
	}
	empty, err := compplan.BuildBatches(nil)
	if err != nil || len(empty) != 0 {
		t.Fatalf("empty=%v error=%v", empty, err)
	}
}

func TestBuildBatchesRefusesInvalidBoundariesAndAmbiguousOutputs(t *testing.T) {
	original := sampleComp()
	var invalid []compplan.Comp
	for _, file := range []string{"", "../outside.png", "/absolute.png", "x\\y.png", "C:drive.png", "a\x00.png", "docs/source.yaml"} {
		entry := original
		entry.File = file
		invalid = append(invalid, entry)
	}
	for _, change := range []func(*compplan.Comp){func(c *compplan.Comp) { c.Screen = "" }, func(c *compplan.Comp) { c.FormFactor = "" }, func(c *compplan.Comp) { c.Width = 0 }, func(c *compplan.Comp) { c.Height = -1 }, func(c *compplan.Comp) { c.URL = "https://figma.com/design/KeyA/X?node-id=1-2&token=private" }} {
		entry := original
		change(&entry)
		invalid = append(invalid, entry)
	}
	for _, entry := range invalid {
		_, err := compplan.BuildBatches([]compplan.Comp{entry})
		var failure *compplan.PlanningError
		if !errors.As(err, &failure) {
			t.Fatalf("entry=%+v error=%v", entry, err)
		}
	}
	for _, url := range []string{"https://figma.com/design/KeyA/X?node-id=9-1", "https://figma.com/design/OtherKey/X?node-id=1-2"} {
		conflict := original
		conflict.Screen = "plans.other"
		conflict.URL = url
		if _, err := compplan.BuildBatches([]compplan.Comp{original, conflict}); err == nil {
			t.Fatal("ambiguous output accepted")
		}
	}
	if _, err := compplan.BuildBatches([]compplan.Comp{original, original}); err == nil {
		t.Fatal("duplicate target accepted")
	}
	invalidURL := original
	invalidURL.URL = "%"
	_, err := compplan.BuildBatches([]compplan.Comp{invalidURL})
	var sourceError *figma.InvalidSourceError
	if !errors.As(err, &sourceError) {
		t.Fatalf("source cause lost: %v", err)
	}
}

func TestBuildBatchesOrdersFormFactorsWithinOneScreen(t *testing.T) {
	phone := sampleComp()
	desktop := phone
	desktop.FormFactor = "desktop"
	batches, err := compplan.BuildBatches([]compplan.Comp{phone, desktop})
	if err != nil {
		t.Fatal(err)
	}
	if len(batches) != 1 || len(batches[0].Comps) != 2 || batches[0].Comps[0].FormFactor != "desktop" || batches[0].Comps[1].FormFactor != "phone" {
		t.Fatalf("batches=%+v", batches)
	}
}

func TestBuildBatchesRejectsCaseEquivalentDestinationsForDifferentFrames(t *testing.T) {
	for _, paths := range [][2]string{
		{"docs/comps/Home.png", "docs/comps/home.png"},
		{"Docs/Comps/home.png", "docs/comps/home.png"},
		{"docs/comps/home.PNG", "docs/comps/home.png"},
		{"docs/comps/Σ.png", "docs/comps/ς.png"},
	} {
		for _, url := range []string{"https://figma.com/design/KeyA/X?node-id=9-1", "https://figma.com/design/OtherKey/X?node-id=1-2"} {
			t.Run(paths[0]+"/"+url, func(t *testing.T) {
				first := sampleComp()
				first.File = paths[0]
				second := first
				second.Screen = "plans.other"
				second.File = paths[1]
				second.URL = url
				input := []compplan.Comp{first, second}
				before := append([]compplan.Comp(nil), input...)
				batches, err := compplan.BuildBatches(input)
				var failure *compplan.PlanningError
				if !errors.As(err, &failure) || batches != nil {
					t.Fatalf("case-equivalent output slots accepted: batches=%+v error=%v", batches, err)
				}
				if !reflect.DeepEqual(input, before) {
					t.Fatal("authored paths or input changed during refusal")
				}
			})
		}
	}
}

func TestBuildBatchesPreservesCaseEquivalentPathsForOneCanonicalFrame(t *testing.T) {
	first := sampleComp()
	first.File = "Docs/Comps/Home.PNG"
	second := first
	second.Screen = "plans.other"
	second.File = "docs/comps/home.png"
	second.URL = "https://figma.com/file/KeyA/Cosmetic?node-id=1:2"
	batches, err := compplan.BuildBatches([]compplan.Comp{first, second})
	if err != nil {
		t.Fatal(err)
	}
	if len(batches) != 1 || len(batches[0].Comps) != 2 || batches[0].Comps[0].File != first.File || batches[0].Comps[1].File != second.File {
		t.Fatalf("authored paths changed: %+v", batches)
	}
}
