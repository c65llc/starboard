// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package cli

import (
	"context"
	"fmt"
	"maps"
	"slices"

	"github.com/c65llc/starboard/internal/compplan"
	"github.com/c65llc/starboard/internal/diag"
	"github.com/c65llc/starboard/internal/osfs"
	"github.com/c65llc/starboard/internal/project"
)

func runCompsPull(inv *invocation) int {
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
		_, _ = fmt.Fprintln(inv.stderr, "Fix the named project inputs and retry comps pull")
		return ExitFindings
	}
	comps, err := selectFigmaComps(p, *inv.lists["screen"])
	if err != nil {
		return inv.fail(err)
	}
	if len(comps) > 0 {
		if err := validateCompPullDestinations(directory, p, comps); err != nil {
			return inv.fail(err)
		}
	}
	return inv.executeCompPull(context.Background(), directory, p, comps)
}

func validateCompPullDestinations(directory *osfs.Dir, p *project.Project, selected []compplan.Comp) error {
	// A primary write must respect every managed destination, even when --screen
	// selects only one of its owners. Canonical shared paths remain supported.
	all, err := selectFigmaComps(p, nil)
	if err != nil {
		return err
	}
	for index, left := range all {
		for _, right := range all[:index] {
			if left.File == right.File {
				continue
			}
			conflict, err := directory.DestinationConflicts(left.File, right.File)
			if err != nil {
				return fmt.Errorf("cannot verify Figma comp destinations; check their parent directories and retry: %w", err)
			}
			if conflict {
				return fmt.Errorf("comp paths %q and %q alias the same destination; use one identical path for a shared frame or separate PNG paths, then retry", left.File, right.File)
			}
		}
	}
	penpotFiles := map[string]bool{}
	for _, screen := range p.Registry.Screens {
		for _, source := range screen.Comp.Penpot {
			penpotFiles[source.File] = true
		}
	}
	penpotPaths := slices.Sorted(maps.Keys(penpotFiles))
	for _, comp := range all {
		// Even an identical path cannot be shared across design providers:
		// pulling Figma must never replace a Penpot-authored baseline.
		for _, penpotPath := range penpotPaths {
			conflict, err := directory.DestinationConflicts(comp.File, penpotPath)
			if err != nil {
				return fmt.Errorf("cannot verify Figma comp %q against Penpot comp %q; check their parent directories and retry: %w", comp.File, penpotPath, err)
			}
			if conflict {
				return fmt.Errorf("comp from Figma %q and Penpot comp %q alias the same destination; choose separate PNG paths and retry", comp.File, penpotPath)
			}
		}
	}
	for _, comp := range selected {
		for _, name := range slices.Sorted(maps.Keys(p.Sources)) {
			conflict, err := directory.DestinationConflicts(comp.File, name)
			if err == nil && !conflict {
				// Loading follows a final source symlink; replacement-slot checks do not.
				conflict, err = directory.SameFile(comp.File, name)
			}
			if err != nil {
				return fmt.Errorf("cannot verify comp %q against loaded source %q; check their paths and symlink targets, then retry: %w", comp.File, name, err)
			}
			if conflict {
				return fmt.Errorf("comp %q aliases loaded source %q; choose a separate PNG path and retry", comp.File, name)
			}
		}
	}
	return nil
}
