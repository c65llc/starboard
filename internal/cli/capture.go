// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package cli

import (
	"cmp"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"path"
	"path/filepath"

	"github.com/c65llc/starboard/internal/capture"
	"github.com/c65llc/starboard/internal/config"
	"github.com/c65llc/starboard/internal/diag"
	"github.com/c65llc/starboard/internal/osfs"
	"github.com/c65llc/starboard/internal/project"
)

// shell and runProgram start processes; tests replace them.
var (
	shell      = osfs.Shell
	runProgram = osfs.Run
)

// runCapture writes the capture plan, runs capture.command to follow it,
// checks that every planned PNG was written and, with --pass, records each
// one as a Gantry evidence frame.
func runCapture(inv *invocation) int {
	d, root, err := inv.root()
	if err != nil {
		return inv.fail(err)
	}
	defer func() { _ = d.Close() }()
	p, ds, err := project.Load(d)
	if err != nil {
		return inv.fail(err)
	}
	if p == nil || hasErrors(ds) {
		// A registry that did not load cleanly would plan too few shots.
		diag.WriteText(inv.stderr, errorsOnly(ds))
		return ExitFindings
	}
	noRun := *inv.bools["no-run"]
	c := p.Config.Capture
	if c == nil {
		if !noRun {
			return inv.captureError("%s has no capture.command; add one that writes the planned screenshots, or pass --no-run to check captures already written", config.FileName)
		}
		c = &config.Capture{Dir: config.DefaultCaptureDir, Appearance: config.DefaultCaptureAppearance}
	}
	if !fs.ValidPath(c.Dir) || c.Dir == "." {
		return inv.captureError("capture.dir %q must be a folder inside the project, written with /", c.Dir)
	}
	pass := inv.value("pass")
	plan, err := capture.Build(p, capture.Options{Dir: c.Dir, Appearance: c.Appearance, Pass: pass, Screens: inv.args})
	if err != nil {
		return inv.captureError("%v", err)
	}
	if len(plan.Shots) == 0 {
		_, _ = fmt.Fprintln(inv.stdout, "nothing to capture: no screen is shipped on a platform with form factors")
		return ExitOK
	}
	gantry := cmp.Or(inv.value("gantry"), "gantry")
	if pass != "" {
		// Check the pass before the capture, which can take minutes, rather
		// than have every frame fail to record into it after.
		err := runProgram(root, nil, io.Discard, inv.stderr, gantry, "evidence", "ls", "--pass", pass)
		var exit interface{ ExitCode() int }
		switch {
		case err != nil && !errors.As(err, &exit):
			return inv.captureError("cannot run %s; install Gantry or pass --gantry with its path", gantry)
		case err != nil:
			return inv.captureError("gantry cannot record into pass %s (its output is above); open one with gantry new pass, or pass the ID of one", pass)
		}
	}
	planFile := path.Join(c.Dir, capture.PlanFile)
	if err := d.WriteFile(planFile, plan.JSON()); err != nil {
		return inv.fail(err)
	}
	if !noRun {
		// Clear last run's screenshots, so a shot the command skips is
		// reported missing rather than passing (or recorded) stale.
		for _, s := range plan.Shots {
			if err := d.Remove(s.File); err != nil {
				return inv.fail(err)
			}
		}
		env := []string{
			"STARBOARD_CAPTURE_PLAN=" + filepath.Join(root, filepath.FromSlash(planFile)),
			"STARBOARD_CAPTURE_DIR=" + filepath.Join(root, filepath.FromSlash(c.Dir)),
		}
		if err := shell(root, c.Command, env, inv.stderr, inv.stderr); err != nil {
			return inv.captureError("capture.command failed: %v; its output is above", err)
		}
	}

	problems := capture.Check(d, plan)
	bad := map[string]bool{}
	for _, pr := range problems {
		bad[pr.Shot.File] = true
		_, _ = fmt.Fprintf(inv.stderr, "starboard capture: %s %s (%s on %s at %s)\n",
			pr.Shot.File, pr.Why, pr.Shot.Screen, pr.Shot.Platform, pr.Shot.FormFactor)
	}
	captured := len(plan.Shots) - len(problems)
	_, _ = fmt.Fprintf(inv.stdout, "captured %d of %d screenshots in %s\n", captured, len(plan.Shots), c.Dir)

	failed := 0
	if pass != "" {
		for _, s := range plan.Shots {
			if bad[s.File] {
				continue
			}
			err := runProgram(root, nil, inv.stdout, inv.stderr, gantry, "evidence", "add", s.File,
				"--pass", pass, "--platform", s.Platform, "--device", s.FormFactor,
				"--appearance", plan.Appearance, "--label", s.Label)
			if err != nil {
				failed++
				_, _ = fmt.Fprintf(inv.stderr, "starboard capture: gantry evidence add %s failed: %v\n", s.File, err)
				var exit interface{ ExitCode() int }
				if !errors.As(err, &exit) {
					return inv.captureError("cannot run %s; install Gantry or pass --gantry with its path", gantry)
				}
			}
		}
		_, _ = fmt.Fprintf(inv.stdout, "recorded %d frames in pass %s\n", captured-failed, pass)
	} else if captured > 0 {
		_, _ = fmt.Fprintln(inv.stdout, "pass --pass N to record them as Gantry evidence frames")
	}
	if len(problems) > 0 || failed > 0 {
		return ExitFindings
	}
	return ExitOK
}

// captureError reports a capture that could not run.
func (inv *invocation) captureError(format string, args ...any) int {
	_, _ = fmt.Fprintf(inv.stderr, "starboard capture: %s\n", fmt.Sprintf(format, args...))
	return ExitUsage
}
