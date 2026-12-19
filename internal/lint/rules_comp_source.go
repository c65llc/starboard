// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package lint

import (
	"github.com/c65llc/starboard/internal/diag"
	"github.com/c65llc/starboard/internal/figma"
	"github.com/c65llc/starboard/internal/penpot"
	"github.com/c65llc/starboard/internal/project"
	"github.com/c65llc/starboard/internal/registry"
)

func ruleCompSourceInvalid(p *project.Project, _ *Context) []diag.Diagnostic {
	var out []diag.Diagnostic
	screens(p, func(screen *registry.Screen) {
		for _, comp := range screen.Comp.Paths() {
			var provider string
			var err error
			if source, ok := screen.Comp.Figma[comp[0]]; ok {
				provider = "figma"
				_, err = figma.ParseSource(source.URL)
			} else if source, ok := screen.Comp.Penpot[comp[0]]; ok {
				provider = "penpot"
				_, err = penpot.ParseSource(source.URL, p.Config.PenpotBaseURL)
			}
			if err != nil {
				line := screen.FieldLine("comp")
				if _, node := lookup(p.Sources[registryFile(p)], "screens", screen.ID, "comp", comp[0], provider); node != nil {
					line = node.Line
				}
				out = append(out, finding("comp-source-invalid", registryFile(p), line, compPath(screen, comp[0])+"."+provider, "%s", err))
			}
		}
	})
	return out
}
