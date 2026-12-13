// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package lint

import (
	"github.com/c65llc/starboard/internal/diag"
	"github.com/c65llc/starboard/internal/figma"
	"github.com/c65llc/starboard/internal/project"
	"github.com/c65llc/starboard/internal/registry"
)

func ruleCompSourceInvalid(p *project.Project, _ *Context) []diag.Diagnostic {
	var out []diag.Diagnostic
	screens(p, func(screen *registry.Screen) {
		for _, comp := range screen.Comp.Paths() {
			source, ok := screen.Comp.Figma[comp[0]]
			if !ok {
				continue
			}
			if _, err := figma.ParseSource(source.URL); err != nil {
				line := screen.FieldLine("comp")
				if _, node := lookup(p.Sources[registryFile(p)], "screens", screen.ID, "comp", comp[0], "figma"); node != nil {
					line = node.Line
				}
				out = append(out, finding("comp-source-invalid", registryFile(p), line, compPath(screen, comp[0])+".figma", "%s", err))
			}
		}
	})
	return out
}
