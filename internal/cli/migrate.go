// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package cli

import (
	"fmt"

	"github.com/c65llc/starboard/internal/diag"
	"github.com/c65llc/starboard/internal/flows"
	"github.com/c65llc/starboard/internal/format"
)

var migrateCommand = Command{
	Name:    "migrate",
	Summary: "Rewrite files in an older format as the current one.",
	Subcommands: []Command{{
		Name:    "flows",
		Summary: "Rewrite flows with a Mermaid diagram and a Steps heading as sections, listing each file.",
		Flags:   []Flag{{Name: "check", Summary: "list the flows migrate would rewrite, change nothing, and exit 1 if any"}},
	}},
}

// runMigrateFlows rewrites every flow it can. One it cannot convert is left
// as it is, reported, and fails the run; the others are still rewritten.
func runMigrateFlows(inv *invocation) int {
	if !inv.noArgs() {
		return ExitUsage
	}
	d, p, ds, err := inv.load()
	if err != nil {
		return inv.fail(err)
	}
	defer func() { _ = d.Close() }()
	if p == nil {
		diag.WriteText(inv.stderr, ds)
		return ExitFindings
	}
	isCheck := *inv.bools["check"]
	code := ExitOK
	for _, name := range p.FlowFiles {
		out, isChanged, err := flows.MigrateFile(p.Sources[name])
		if err == nil && isChanged {
			out, err = format.Flow(out)
		}
		if err != nil {
			_, _ = fmt.Fprintf(inv.stderr, "cannot convert %s: %v\n", name, err)
			code = ExitFindings
			continue
		}
		if !isChanged {
			continue
		}
		if isCheck {
			code = ExitFindings
		} else if err := d.WriteFile(name, out); err != nil {
			return inv.fail(err)
		}
		_, _ = fmt.Fprintln(inv.stdout, name)
	}
	return code
}
