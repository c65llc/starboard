// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package cli

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"io/fs"
	"maps"
	"path"
	"slices"
	"strings"

	"github.com/c65llc/starboard/core"
	"github.com/c65llc/starboard/internal/design"
	"github.com/c65llc/starboard/internal/diag"
	"github.com/c65llc/starboard/internal/generate"
	"github.com/c65llc/starboard/internal/osfs"
)

var sceneExportCommand = Command{
	Name: "export", Summary: "Export renderer-resolved design documents.",
	Subcommands: []Command{{Name: "scene", Summary: "Print screen/form-factor and shared widget scenes as a JSON array.", Flags: []Flag{
		{Name: "screen", Arg: "ID", Summary: "export only screen ID, plus the shared widgets (default: every screen)"},
		{Name: "form-factor", Arg: "F", Summary: "export each screen at configured form factor F (default: each screen's factors)"},
		{Name: "out", Arg: "DIR", Summary: "write one JSON per scene into existing DIR instead of stdout"},
		{Name: "theme", Summary: "export the linked design system's resolved tokens and provenance, at its base modes"},
		{Name: "mode", Arg: "AXIS=VALUE", Repeat: true, Summary: "export with mode axis AXIS set to VALUE; repeat for more axes; implies --theme"},
	}}},
}

func runExportScene(inv *invocation) int {
	if !inv.noArgs() {
		return ExitUsage
	}
	d, p, ds, err := inv.load()
	if err != nil {
		return inv.fail(err)
	}
	defer func() { _ = d.Close() }()
	if p == nil || hasErrors(ds) {
		diag.WriteText(inv.stderr, errorsOnly(ds))
		return ExitFindings
	}
	ids := slices.Sorted(maps.Keys(p.Registry.Screens))
	if id := inv.value("screen"); id != "" {
		if _, ok := p.Registry.Screens[id]; !ok {
			return inv.usageError("unknown screen %s; choose %s", id, orList(ids))
		}
		ids = []string{id}
	}
	factor := inv.value("form-factor")
	if factor != "" {
		if _, ok := p.Config.FormFactors[factor]; !ok {
			return inv.usageError("unknown form factor %s; choose %s", factor, orList(slices.Sorted(maps.Keys(p.Config.FormFactors))))
		}
	}
	// Core tolerates stale app mode choices, but CLI requests must be validated
	// against the linked contract before building any scenes or writing files.
	if _, code := inv.renderStyle(p); code != ExitOK {
		return code
	}
	var theme *core.Theme
	if *inv.bools["theme"] || len(*inv.lists["mode"]) > 0 {
		theme = &core.Theme{Modes: map[string]string{}}
		for _, mode := range *inv.lists["mode"] {
			axis, value, _ := strings.Cut(mode, "=")
			theme.Modes[axis] = value
		}
	}
	files := core.Files{}
	for name, data := range p.HostFiles() {
		files[name] = string(data)
	}
	if theme != nil {
		// HostFiles carries registry/base sources, not the linked design system.
		// Include only its locator and contract so core resolves the same tokens.
		if p.Config.Design.Contract == "" {
			name := path.Join(p.Config.Design.Path, "airframe.yaml")
			data, readErr := fs.ReadFile(p.FS, name)
			if readErr != nil {
				return inv.usageError("cannot read design locator %s: %v; check the linked design files and retry", name, readErr)
			}
			files[name] = string(data)
		}
		name, locateErr := design.Locate(p.FS, *p.Config.Design)
		if locateErr != nil {
			return inv.usageError("cannot locate design contract: %v; check design.path and design.contract, then retry", locateErr)
		}
		data, readErr := fs.ReadFile(p.FS, name)
		if readErr != nil {
			return inv.usageError("cannot read design contract %s: %v; rebuild the design system and retry", name, readErr)
		}
		files[name] = string(data)
	}
	documents := []core.SceneDocument{}
	for _, id := range ids {
		factors := generate.FormFactors(p, p.Registry.Screens[id])
		if factor != "" {
			factors = []string{factor}
		}
		slices.Sort(factors)
		for _, ff := range factors {
			document, sceneErr := core.Scene(files, id, ff, theme)
			if sceneErr != nil {
				return inv.usageError("cannot export screen %s: %v; run starboard lint, fix the reported input and retry", id, sceneErr)
			}
			documents = append(documents, document)
		}
	}
	for _, id := range slices.Sorted(maps.Keys(p.Registry.Widgets)) {
		document, sceneErr := core.WidgetScene(files, id, theme)
		if sceneErr != nil {
			return inv.usageError("cannot export widget %s: %v; run starboard lint, fix the reported input and retry", id, sceneErr)
		}
		documents = append(documents, document)
	}
	if directory := inv.value("out"); directory != "" {
		return inv.writeSceneFiles(directory, documents)
	}
	data, err := json.MarshalIndent(documents, "", "  ")
	if err != nil {
		return inv.usageError("cannot encode scenes: %v; check the project's dimensions and retry", err)
	}
	_, _ = fmt.Fprintln(inv.stdout, string(data))
	return ExitOK
}

func (inv *invocation) writeSceneFiles(directory string, documents []core.SceneDocument) int {
	outputs := map[string][]byte{}
	for _, document := range documents {
		kind, identity := "widget", document.Widget
		if document.Screen != "" {
			kind, identity = "screen", document.Screen+"\x00"+document.FormFactor
		}
		// Fixed ASCII hash names cannot escape DIR or collide with platform device names.
		name := fmt.Sprintf("%s.%x.json", kind, sha256.Sum256([]byte(identity)))
		data, err := json.MarshalIndent(document, "", "  ")
		if err != nil {
			return inv.usageError("cannot encode %s: %v; check the project's dimensions and retry", name, err)
		}
		outputs[name] = append(data, '\n')
	}
	output, err := osfs.Open(directory)
	if err != nil {
		return inv.usageError("cannot open output directory %q: %v; create it with mkdir and retry", directory, err)
	}
	defer func() { _ = output.Close() }()
	for _, name := range slices.Sorted(maps.Keys(outputs)) {
		if err := output.WriteFile(name, outputs[name]); err != nil {
			return inv.usageError("cannot write %s: %v; check output permissions and retry", name, err)
		}
		_, _ = fmt.Fprintln(inv.stdout, name)
	}
	return ExitOK
}
