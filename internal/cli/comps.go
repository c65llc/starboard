// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package cli

import (
	"context"
	"encoding/json"
	"fmt"
	"maps"
	"slices"

	"github.com/c65llc/starboard/core"
	"github.com/c65llc/starboard/internal/compplan"
	"github.com/c65llc/starboard/internal/compsync"
	"github.com/c65llc/starboard/internal/diag"
	"github.com/c65llc/starboard/internal/osfs/figmacomps"
	"github.com/c65llc/starboard/internal/project"
)

type compStaleReport struct {
	Screen          string `json:"screen"`
	FormFactor      string `json:"formFactor"`
	File            string `json:"file"`
	RecordedVersion string `json:"recordedVersion"`
	CurrentVersion  string `json:"currentVersion"`
}

type compCheckReport struct {
	Checked int               `json:"checked"`
	Stale   []compStaleReport `json:"stale"`
}

func selectFigmaComps(p *project.Project, selectors []string) ([]compplan.Comp, error) {
	selected := map[string]bool{}
	for _, id := range selectors {
		if _, exists := p.Registry.Screens[id]; !exists {
			return nil, fmt.Errorf("%w: --screen %q; choose an existing screen ID and retry", core.ErrUnknownScreen, id)
		}
		selected[id] = true
	}
	comps := []compplan.Comp{}
	for _, id := range slices.Sorted(maps.Keys(p.Registry.Screens)) {
		if len(selected) > 0 && !selected[id] {
			continue
		}
		screen := p.Registry.Screens[id]
		for _, formFactor := range slices.Sorted(maps.Keys(screen.Comp.Figma)) {
			size, exists := p.Config.FormFactors[formFactor]
			if !exists || size.Width <= 0 || size.Height <= 0 {
				return nil, fmt.Errorf("%w: comp %s/%s needs positive dimensions under formFactors; configure its width and height and retry", core.ErrUnknownFormFactor, id, formFactor)
			}
			source := screen.Comp.Figma[formFactor]
			comps = append(comps, compplan.Comp{Screen: id, FormFactor: formFactor, URL: source.URL, File: source.File, Version: source.Version, Width: size.Width, Height: size.Height})
		}
	}
	if _, err := compplan.BuildBatches(comps); err != nil {
		return nil, err
	}
	return comps, nil
}

func (inv *invocation) compService() (compsync.Service, error) {
	if inv.makeCompsService != nil {
		return inv.makeCompsService()
	}
	provider, err := figmacomps.New()
	if err != nil {
		return compsync.Service{}, err
	}
	return compsync.Service{Versions: provider, Frames: provider, Images: provider}, nil
}

func runCompsCheck(inv *invocation) int {
	if !inv.noArgs() {
		return ExitUsage
	}
	directory, p, diagnostics, err := inv.load()
	if err != nil {
		return inv.fail(err)
	}
	defer func() { _ = directory.Close() }()
	if p == nil || hasErrors(diagnostics) {
		diag.WriteText(inv.stderr, errorsOnly(diagnostics))
		_, _ = fmt.Fprintln(inv.stderr, "Fix the named project inputs and retry comps check")
		return ExitFindings
	}
	comps, err := selectFigmaComps(p, *inv.lists["screen"])
	if err != nil {
		return inv.fail(err)
	}
	report := compCheckReport{Checked: len(comps), Stale: []compStaleReport{}}
	if len(comps) > 0 {
		service, err := inv.compService()
		if err != nil {
			return inv.fail(err)
		}
		stale, err := service.Check(context.Background(), comps)
		if err != nil {
			return inv.fail(err)
		}
		for _, entry := range stale {
			report.Stale = append(report.Stale, compStaleReport{Screen: entry.Comp.Screen, FormFactor: entry.Comp.FormFactor, File: entry.Comp.File, RecordedVersion: entry.Comp.Version, CurrentVersion: entry.CurrentVersion})
		}
	}
	if *inv.bools["json"] {
		_ = json.NewEncoder(inv.stdout).Encode(report)
	} else if len(comps) == 0 {
		_, _ = fmt.Fprintln(inv.stdout, "no Figma comps selected")
	} else if len(report.Stale) == 0 {
		_, _ = fmt.Fprintf(inv.stdout, "checked %d Figma comps; all recorded versions are current\n", len(comps))
	} else {
		for _, entry := range report.Stale {
			recorded := entry.RecordedVersion
			if recorded == "" {
				recorded = "unpulled"
			}
			_, _ = fmt.Fprintf(inv.stdout, "%s/%s: recorded %q, current %q\n", entry.Screen, entry.FormFactor, recorded, entry.CurrentVersion)
		}
	}
	if len(report.Stale) > 0 {
		return ExitFindings
	}
	return ExitOK
}
