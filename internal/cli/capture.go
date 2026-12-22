// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package cli

import (
	"cmp"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"maps"
	"path"
	"path/filepath"
	"slices"
	"strings"

	"github.com/c65llc/starboard/core"

	"github.com/c65llc/starboard/internal/capture"
	"github.com/c65llc/starboard/internal/config"
	"github.com/c65llc/starboard/internal/diag"
	"github.com/c65llc/starboard/internal/osfs"
	"github.com/c65llc/starboard/internal/project"
	"github.com/c65llc/starboard/internal/registry"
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
	p, ds, err := loadDir(d)
	if err != nil {
		return inv.fail(err)
	}
	if p == nil || hasErrors(ds) {
		// A registry that did not load cleanly would plan too few shots.
		diag.WriteText(inv.stderr, errorsOnly(ds))
		return ExitFindings
	}
	noRun := *inv.bools["no-run"]
	localCompsOnly := *inv.bools["local-comps-only"]
	comps := *inv.bools["comps"] || localCompsOnly
	if comps && inv.value("pass") != "" {
		return inv.captureError("--comps and --pass do not go together: a comp is what the build is compared with, a frame is what the build showed")
	}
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
	plan, err := capture.Build(p, capture.Options{Dir: c.Dir, Appearance: c.Appearance, Pass: pass, Screens: inv.args, Platforms: *inv.lists["platform"]})
	if err != nil {
		return inv.captureError("%v", err)
	}
	managedFiles := collectManagedCompFiles(p)
	for _, shot := range plan.Shots {
		provider, err := managedCompDestination(d, managedFiles, shot.File)
		if err != nil {
			return inv.captureError("cannot verify %s protection for screenshot %s: %v; check capture.dir and comp file paths, then retry", provider, shot.File, err)
		}
		if provider != "" {
			return inv.captureError("planned screenshot %s is a %s-managed comp; change capture.dir or the comp file path, then retry", shot.File, provider)
		}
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
	if comps {
		n, declared, compProblems, err := writeComps(d, p, plan, bad, localCompsOnly)
		if err != nil {
			return inv.fail(err)
		}
		for _, pr := range compProblems {
			_, _ = fmt.Fprintf(inv.stderr, "starboard capture: %s\n", pr)
		}
		failed += len(compProblems)
		_, _ = fmt.Fprintf(inv.stdout, "wrote %d comps\n", n)
		if declared > 0 {
			_, _ = fmt.Fprintf(inv.stdout, "declared comps for %d screens in %s; run starboard generate\n", declared, path.Join(path.Clean(p.Config.Content), "screens.yaml"))
		}
	} else if pass != "" {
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

type captureWriteFS interface {
	project.WriteFS
	DestinationConflicts(string, string) (bool, error)
}

// writeComps copies each captured shot (bad ones aside) to its screen's
// comp for that form factor, and declares <content>/comps/<screen>.<ff>.png
// in screens.yaml for a form factor with none. A comp that is not a PNG
// (an HTML board, a JPEG from a designer) or one comp for every form
// factor is left alone, with a problem each: the capture cannot stand in
// for it. It returns how many comps it wrote and for how many screens it
// declared one. With localCompsOnly, explicitly provider-owned factors are
// intentionally skipped; filesystem aliases and capture failures still fail.
func writeComps(d captureWriteFS, p *project.Project, plan capture.Plan, bad map[string]bool, localCompsOnly bool) (written, declared int, problems []string, err error) {
	content := path.Clean(p.Config.Content)
	declare := map[string]map[string]any{} // screen -> its comp map, when it gains a form factor
	managedFiles := collectManagedCompFiles(p)
	// A comp is keyed by form factor, not platform: when two platforms share
	// a form factor, which capture is the comp is ambiguous, so take neither.
	platforms := map[[2]string][]string{}
	for _, s := range plan.Shots {
		k := [2]string{s.Screen, s.FormFactor}
		if !slices.Contains(platforms[k], s.Platform) {
			platforms[k] = append(platforms[k], s.Platform)
		}
	}
	for _, s := range plan.Shots {
		if bad[s.File] {
			continue
		}
		c := p.Registry.Screens[s.Screen].Comp
		provider := compProvider(c, s.FormFactor)
		// Provider-owned factors have no local baseline to choose between platforms.
		if localCompsOnly && provider != "" {
			continue
		}
		if ps := platforms[[2]string{s.Screen, s.FormFactor}]; len(ps) > 1 {
			if ps[0] == s.Platform {
				problems = append(problems, fmt.Sprintf("%s ships on %s, which share the %s form factor, so which capture is its %s comp is ambiguous; left alone", s.Screen, strings.Join(ps, " and "), s.FormFactor, s.FormFactor))
			}
			continue
		}
		dest := c.Per[s.FormFactor]
		shouldDeclare := dest == ""
		switch {
		case provider != "":
			problems = append(problems, fmt.Sprintf("%s's %s comp is managed by %s; left alone. Refresh the committed PNG from its %s %s", s.Screen, s.FormFactor, provider, provider, providerObject(provider)))
			continue
		case c.All != "":
			problems = append(problems, fmt.Sprintf("%s has one comp, %s, for every form factor; give it one per form factor to capture comps (%s at %s left alone)", s.Screen, c.All, s.Platform, s.FormFactor))
			continue
		case dest != "" && !strings.EqualFold(path.Ext(dest), ".png"):
			problems = append(problems, fmt.Sprintf("%s's %s comp is %s, not a PNG; left alone", s.Screen, s.FormFactor, dest))
			continue
		case dest == "":
			dest = path.Join(content, "comps", s.Screen+"."+s.FormFactor+".png")
		}
		provider, err = managedCompDestination(d, managedFiles, dest)
		if err != nil {
			return written, 0, problems, fmt.Errorf("cannot verify %s protection for comp %s; check its parent directory and retry: %w", provider, dest, err)
		}
		if provider != "" {
			problems = append(problems, fmt.Sprintf("%s's %s capture cannot replace comp %s because it is managed by %s; left alone. Choose a different comp path or refresh the PNG from its %s %s", s.Screen, s.FormFactor, dest, provider, provider, providerObject(provider)))
			continue
		}
		if shouldDeclare {
			if declare[s.Screen] == nil {
				declare[s.Screen] = c.Values()
			}
			declare[s.Screen][s.FormFactor] = dest
		}
		data, err := fs.ReadFile(d, s.File)
		if err != nil {
			return written, 0, problems, err
		}
		if err := d.WriteFile(dest, data); err != nil {
			return written, 0, problems, err
		}
		written++
	}
	if len(declare) == 0 {
		return written, 0, problems, nil
	}
	files := core.Files{}
	for name, data := range p.Sources {
		files[name] = string(data)
	}
	var ops []core.EditOp
	for _, id := range slices.Sorted(maps.Keys(declare)) {
		ops = append(ops, core.EditOp{Op: "set", Screen: id, Key: "comp", Value: declare[id]})
	}
	res, err := core.Edit(files, ops)
	if err != nil {
		return written, 0, problems, err
	}
	for _, name := range slices.Sorted(maps.Keys(res.Files)) {
		if err := d.WriteFile(name, []byte(res.Files[name])); err != nil {
			return written, 0, problems, err
		}
	}
	return written, len(declare), problems, nil
}

// compProvider identifies the remote owner of a form-factor comp, if any.
func compProvider(comp registry.Comp, formFactor string) string {
	if _, ok := comp.Figma[formFactor]; ok {
		return "Figma"
	}
	if _, ok := comp.Penpot[formFactor]; ok {
		return "Penpot"
	}
	return ""
}

func providerObject(provider string) string {
	if provider == "Penpot" {
		return "board"
	}
	return "frame"
}

func collectManagedCompFiles(p *project.Project) map[string]string {
	managed := map[string]string{}
	for _, screen := range p.Registry.Screens {
		for formFactor := range screen.Comp.Figma {
			managed[screen.Comp.Per[formFactor]] = "Figma"
		}
	}
	for _, screen := range p.Registry.Screens {
		for formFactor := range screen.Comp.Penpot {
			file := screen.Comp.Per[formFactor]
			if _, exists := managed[file]; !exists {
				managed[file] = "Penpot"
			}
		}
	}
	return managed
}

func managedCompDestination(directory interface {
	DestinationConflicts(string, string) (bool, error)
}, managed map[string]string, destination string) (string, error) {
	if provider := managed[destination]; provider != "" {
		return provider, nil
	}
	for _, name := range slices.Sorted(maps.Keys(managed)) {
		conflicts, err := directory.DestinationConflicts(destination, name)
		if err != nil || conflicts {
			return managed[name], err
		}
	}
	return "", nil
}
