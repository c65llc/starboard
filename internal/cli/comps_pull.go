// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package cli

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io/fs"

	"github.com/c65llc/starboard/internal/compapply"
	"github.com/c65llc/starboard/internal/compcache"
	"github.com/c65llc/starboard/internal/compplan"
	"github.com/c65llc/starboard/internal/project"
)

type compPullFilesystem interface {
	fs.FS
	compapply.Writer
}
type compTargetReport struct {
	Screen     string `json:"screen"`
	FormFactor string `json:"formFactor"`
	File       string `json:"file"`
}
type compPullReport struct {
	Version  int                `json:"version"`
	Pulled   int                `json:"pulled"`
	Written  []string           `json:"written"`
	Reused   []compTargetReport `json:"reused"`
	Warnings []string           `json:"warnings"`
}

func (inv *invocation) executeCompPull(ctx context.Context, files compPullFilesystem, p *project.Project, comps []compplan.Comp) int {
	report := compPullReport{Version: 1, Written: []string{}, Reused: []compTargetReport{}, Warnings: []string{}}
	if len(comps) == 0 {
		return inv.finishCompPull(report, nil)
	}
	sources := map[string]string{}
	for name, data := range p.Sources {
		sources[name] = string(data)
	}
	transaction, err := compapply.Prepare(ctx, files, sources, comps)
	if err != nil {
		return inv.finishCompPull(report, err)
	}
	service, err := inv.compService()
	if err != nil {
		return inv.finishCompPull(report, err)
	}
	cache := compcache.Store{Files: files}
	service.Reuse = cache
	pulled, err := service.Pull(ctx, comps)
	for _, warning := range pulled.Warnings {
		report.Warnings = append(report.Warnings, warning.Error())
	}
	if err != nil {
		return inv.finishCompPull(report, err)
	}
	for _, comp := range pulled.Reused {
		report.Reused = append(report.Reused, compTargetReport{Screen: comp.Screen, FormFactor: comp.FormFactor, File: comp.File})
	}
	applied, err := transaction.Apply(ctx, files, pulled.Changes)
	report.Written = append(report.Written, applied.Written...)
	if err != nil {
		return inv.finishCompPull(report, err)
	}
	report.Pulled = len(pulled.Changes)
	entries := make([]compcache.Entry, 0, len(pulled.Changes))
	for _, change := range pulled.Changes {
		digest := sha256.Sum256(change.PNG)
		entries = append(entries, compcache.Entry{Comp: change.Comp, Version: change.Version, ExpectedImageDigest: hex.EncodeToString(digest[:])})
	}
	if err := cache.Record(ctx, files, entries); err != nil {
		report.Warnings = append(report.Warnings, err.Error())
	}
	return inv.finishCompPull(report, nil)
}

func (inv *invocation) finishCompPull(report compPullReport, err error) int {
	for _, warning := range report.Warnings {
		_, _ = fmt.Fprintf(inv.stderr, "warning: %s\n", warning)
	}
	if *inv.bools["json"] {
		_ = json.NewEncoder(inv.stdout).Encode(report)
	} else {
		for _, name := range report.Written {
			_, _ = fmt.Fprintf(inv.stdout, "wrote %q\n", name)
		}
		if err == nil {
			if report.Pulled == 0 && len(report.Reused) == 0 {
				_, _ = fmt.Fprintln(inv.stdout, "no Figma comps selected")
			} else {
				_, _ = fmt.Fprintf(inv.stdout, "pulled %d Figma comps; reused %d; wrote %d project files\n", report.Pulled, len(report.Reused), len(report.Written))
			}
		}
	}
	if err != nil {
		return inv.fail(err)
	}
	return ExitOK
}
