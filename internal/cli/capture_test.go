// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package cli

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/c65llc/starboard/internal/capture"
)

const captureConfig = `version: 1
platforms:
  web:
    formFactors: [web-wide, phone]
areas: [trip]
capture:
  command: capture-it
`

const captureTwoPlatforms = `version: 1
platforms:
  ios:
    formFactors: [phone]
  web:
    formFactors: [web-wide]
areas: [trip]
capture:
  command: capture-it
`

const captureScreens = `screens:
  trip.timeline:
    title: Timeline
    area: trip
    presentation: root
  trip.new:
    title: New
    area: trip
    presentation: sheet
    status: proposed
`

var png = "\x89PNG\r\n\x1a\nrest"

// exitError is an error from a program that ran and exited non-zero.
type exitError struct{ code int }

func (e exitError) Error() string { return fmt.Sprintf("exit status %d", e.code) }
func (e exitError) ExitCode() int { return e.code }

// fakeShell stands in for the capture command: it reads the plan from the
// environment and writes every shot's file except those in skip.
func fakeShell(t *testing.T, skip map[string]bool, ran *[]string) func(string, string, []string, io.Writer, io.Writer) error {
	return func(dir, command string, env []string, stdout, _ io.Writer) error {
		*ran = append(*ran, command)
		vars := map[string]string{}
		for _, kv := range env {
			k, v, _ := strings.Cut(kv, "=")
			vars[k] = v
		}
		assert.True(t, filepath.IsAbs(vars["STARBOARD_CAPTURE_DIR"]))
		data, err := os.ReadFile(vars["STARBOARD_CAPTURE_PLAN"])
		require.NoError(t, err)
		var plan capture.Plan
		require.NoError(t, json.Unmarshal(data, &plan))
		for _, s := range plan.Shots {
			if !skip[s.File] {
				write(t, dir, map[string]string{s.File: png})
			}
		}
		_, _ = io.WriteString(stdout, "shot\n")
		return nil
	}
}

func stubProcesses(t *testing.T, sh func(string, string, []string, io.Writer, io.Writer) error,
	prog func(string, []string, io.Writer, io.Writer, string, ...string) error) {
	oldShell, oldRun := shell, runProgram
	t.Cleanup(func() { shell, runProgram = oldShell, oldRun })
	shell, runProgram = sh, prog
}

func noProgram(t *testing.T) func(string, []string, io.Writer, io.Writer, string, ...string) error {
	return func(string, []string, io.Writer, io.Writer, string, ...string) error {
		t.Error("no program should run")
		return nil
	}
}

func captureProject(t *testing.T, cfg string) string {
	dir := t.TempDir()
	write(t, dir, map[string]string{"starboard.yaml": cfg, "docs/flows/screens.yaml": captureScreens})
	return dir
}

func TestCaptureRunsTheCommand(t *testing.T) {
	var ran []string
	stubProcesses(t, fakeShell(t, nil, &ran), noProgram(t))
	dir := captureProject(t, captureConfig)
	code, out, errOut := run("--dir", dir, "capture")
	assert.Equal(t, ExitOK, code, errOut)
	assert.Equal(t, []string{"capture-it"}, ran)
	assert.Equal(t, "captured 2 of 2 screenshots in .starboard/captures\npass --pass N to record them as Gantry evidence frames\n", out)
	assert.Equal(t, "shot\n", errOut, "the command's output goes to stderr")
	var plan capture.Plan
	require.NoError(t, json.Unmarshal([]byte(read(t, dir, ".starboard/captures/plan.json")), &plan))
	assert.Len(t, plan.Shots, 2)
}

func TestCaptureOnePlatform(t *testing.T) {
	var ran []string
	stubProcesses(t, fakeShell(t, nil, &ran), noProgram(t))
	dir := captureProject(t, captureTwoPlatforms)
	code, out, errOut := run("--dir", dir, "capture", "--platform", "web")
	assert.Equal(t, ExitOK, code, errOut)
	assert.Equal(t, "captured 1 of 1 screenshots in .starboard/captures\npass --pass N to record them as Gantry evidence frames\n", out)
	var plan capture.Plan
	require.NoError(t, json.Unmarshal([]byte(read(t, dir, ".starboard/captures/plan.json")), &plan))
	require.Len(t, plan.Shots, 1)
	assert.Equal(t, "web", plan.Shots[0].Platform)
}

func TestCaptureUnknownPlatform(t *testing.T) {
	var ran []string
	stubProcesses(t, fakeShell(t, nil, &ran), noProgram(t))
	code, _, errOut := run("--dir", captureProject(t, captureTwoPlatforms), "capture", "--platform", "windows")
	assert.Equal(t, ExitUsage, code)
	assert.Contains(t, errOut, "unknown platform windows; starboard.yaml configures ios, web")
	assert.Empty(t, ran, "nothing runs for a platform the project does not have")
}

func TestCaptureRecordsFramesWithAPass(t *testing.T) {
	var ran []string
	var calls [][]string
	stubProcesses(t, fakeShell(t, map[string]bool{".starboard/captures/web/trip.timeline.phone.png": true}, &ran),
		func(_ string, _ []string, _, _ io.Writer, name string, args ...string) error {
			calls = append(calls, append([]string{name}, args...))
			return nil
		})
	dir := captureProject(t, captureConfig)
	code, out, errOut := run("--dir", dir, "capture", "--pass", "004", "--gantry", "/opt/gantry", "trip.timeline")
	assert.Equal(t, ExitFindings, code)
	assert.Contains(t, errOut, "starboard capture: .starboard/captures/web/trip.timeline.phone.png was not written (trip.timeline on web at phone)\n")
	assert.Equal(t, "captured 1 of 2 screenshots in .starboard/captures\nrecorded 1 frames in pass 004\n", out)
	assert.Equal(t, [][]string{{"/opt/gantry", "evidence", "ls", "--pass", "004"}, {"/opt/gantry", "evidence", "add", ".starboard/captures/web/trip.timeline.web-wide.png",
		"--pass", "004", "--platform", "web", "--device", "web-wide", "--appearance", "light",
		"--label", "004-web-trip-timeline-web-wide"}}, calls)
}

func TestCaptureGantryRefusesAFrame(t *testing.T) {
	var ran []string
	stubProcesses(t, fakeShell(t, nil, &ran), func(_ string, _ []string, _, _ io.Writer, name string, args ...string) error {
		assert.Equal(t, "gantry", name)
		if strings.Contains(args[2], "phone") {
			return exitError{1}
		}
		return nil
	})
	code, out, errOut := run("--dir", captureProject(t, captureConfig), "capture", "--pass", "001")
	assert.Equal(t, ExitFindings, code)
	assert.Contains(t, errOut, "gantry evidence add .starboard/captures/web/trip.timeline.phone.png failed")
	assert.Contains(t, out, "recorded 1 frames in pass 001\n")
}

func TestCaptureGantryMissing(t *testing.T) {
	var ran []string
	stubProcesses(t, fakeShell(t, nil, &ran), func(string, []string, io.Writer, io.Writer, string, ...string) error {
		return errors.New("executable file not found")
	})
	code, _, errOut := run("--dir", captureProject(t, captureConfig), "capture", "--pass", "001")
	assert.Equal(t, ExitUsage, code)
	assert.Contains(t, errOut, "cannot run gantry; install Gantry or pass --gantry with its path")
	assert.Empty(t, ran, "nothing is captured")
}

func TestCaptureChecksThePassFirst(t *testing.T) {
	var ran []string
	stubProcesses(t, fakeShell(t, nil, &ran), func(_ string, _ []string, _, stderr io.Writer, _ string, args ...string) error {
		assert.Equal(t, "ls", args[1], "only the check runs")
		_, _ = io.WriteString(stderr, "gantry: no pass 001-x\n")
		return exitError{1}
	})
	code, _, errOut := run("--dir", captureProject(t, captureConfig), "capture", "--pass", "001-x")
	assert.Equal(t, ExitUsage, code)
	assert.Contains(t, errOut, "gantry: no pass 001-x\n")
	assert.Contains(t, errOut, "gantry cannot record into pass 001-x")
	assert.Empty(t, ran, "nothing is captured")
}

func TestCaptureNoRun(t *testing.T) {
	stubProcesses(t, func(string, string, []string, io.Writer, io.Writer) error {
		t.Error("--no-run must not run the command")
		return nil
	}, noProgram(t))
	cfg := strings.Replace(captureConfig, "capture:\n  command: capture-it\n", "", 1)
	dir := captureProject(t, cfg)
	write(t, dir, map[string]string{".starboard/captures/web/trip.timeline.web-wide.png": png})
	code, out, errOut := run("--dir", dir, "capture", "--no-run")
	assert.Equal(t, ExitFindings, code)
	assert.Contains(t, errOut, "trip.timeline.phone.png was not written")
	assert.Contains(t, out, "captured 1 of 2")

	write(t, dir, map[string]string{".starboard/captures/web/trip.timeline.web-wide.png": "GIF"})
	code, out, _ = run("--dir", dir, "capture", "--no-run")
	assert.Equal(t, ExitFindings, code)
	assert.Equal(t, "captured 0 of 2 screenshots in .starboard/captures\n", out, "no hint to record nothing")
}

func TestCaptureErrors(t *testing.T) {
	stubProcesses(t, func(string, string, []string, io.Writer, io.Writer) error {
		return exitError{3}
	}, noProgram(t))
	noCommand := strings.Replace(captureConfig, "capture:\n  command: capture-it\n", "", 1)
	for _, tc := range []struct {
		name, cfg string
		args      []string
		code      int
		msg       string
	}{
		{"no capture section", noCommand, nil, ExitUsage, "starboard.yaml has no capture.command"},
		{"dir outside", captureConfig + "  dir: ../out\n", nil, ExitUsage, `capture.dir "../out" must be a folder inside the project`},
		{"dir is the project", captureConfig + "  dir: .\n", nil, ExitUsage, `capture.dir "." must be a folder inside the project`},
		{"unknown screen", captureConfig, []string{"trip.gone"}, ExitUsage, "unknown screen trip.gone"},
		{"command fails", captureConfig, nil, ExitUsage, "capture.command failed: exit status 3"},
		{"config does not load", "version: [1\n", nil, ExitFindings, "yaml-syntax"},
		{"screens do not load", captureConfig, nil, ExitFindings, "yaml-syntax"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			dir := captureProject(t, tc.cfg)
			if tc.name == "screens do not load" {
				write(t, dir, map[string]string{"docs/flows/screens.yaml": "screens: [\n"})
			}
			code, _, errOut := run(append([]string{"--dir", dir, "capture"}, tc.args...)...)
			assert.Equal(t, tc.code, code, errOut)
			assert.Contains(t, errOut, tc.msg)
		})
	}
}

func TestCaptureClearsLastRun(t *testing.T) {
	var ran []string
	stubProcesses(t, fakeShell(t, map[string]bool{".starboard/captures/web/trip.timeline.phone.png": true}, &ran), noProgram(t))
	dir := captureProject(t, captureConfig)
	write(t, dir, map[string]string{".starboard/captures/web/trip.timeline.phone.png": png})
	code, out, errOut := run("--dir", dir, "capture")
	assert.Equal(t, ExitFindings, code)
	assert.Contains(t, errOut, "trip.timeline.phone.png was not written", "last run's screenshot does not pass for this one")
	assert.Equal(t, "captured 1 of 2 screenshots in .starboard/captures\npass --pass N to record them as Gantry evidence frames\n", out)
}

func TestCaptureNothingShipped(t *testing.T) {
	stubProcesses(t, func(string, string, []string, io.Writer, io.Writer) error {
		t.Error("nothing to run")
		return nil
	}, noProgram(t))
	code, out, _ := run("--dir", captureProject(t, captureConfig), "capture", "trip.new")
	assert.Equal(t, ExitOK, code)
	assert.Equal(t, "nothing to capture: no screen is shipped on a platform with form factors\n", out)
}

func TestCapturePlanCannotBeWritten(t *testing.T) {
	stubProcesses(t, func(string, string, []string, io.Writer, io.Writer) error { return nil }, noProgram(t))
	dir := captureProject(t, captureConfig)
	write(t, dir, map[string]string{".starboard/captures": "a file, not a folder"})
	code, _, errOut := run("--dir", dir, "capture")
	assert.Equal(t, ExitUsage, code)
	assert.NotEmpty(t, errOut)
}

func TestCaptureNoProject(t *testing.T) {
	code, _, _ := run("--dir", filepath.Join(t.TempDir(), "gone"), "capture")
	assert.Equal(t, ExitUsage, code)
}

func TestCaptureComps(t *testing.T) {
	var ran []string
	stubProcesses(t, fakeShell(t, nil, &ran), noProgram(t))
	dir := captureProject(t, captureConfig)
	code, out, errOut := run("--dir", dir, "capture", "--comps")
	assert.Equal(t, ExitOK, code, errOut)
	assert.Contains(t, out, "wrote 2 comps\ndeclared comps for 1 screens in docs/flows/screens.yaml; run starboard generate\n")
	assert.Equal(t, png, read(t, dir, "docs/flows/comps/trip.timeline.phone.png"))
	assert.Equal(t, png, read(t, dir, "docs/flows/comps/trip.timeline.web-wide.png"))
	screens := read(t, dir, "docs/flows/screens.yaml")
	assert.Contains(t, screens, "    comp:\n      phone: docs/flows/comps/trip.timeline.phone.png\n      web-wide: docs/flows/comps/trip.timeline.web-wide.png\n")
	code, _, errOut = run("--dir", dir, "lint")
	assert.NotContains(t, errOut, "comp-", "the declared comps resolve")
	_ = code

	// A second run overwrites the same comps and declares nothing.
	code, out, errOut = run("--dir", dir, "capture", "--comps")
	assert.Equal(t, ExitOK, code, errOut)
	assert.Equal(t, "captured 2 of 2 screenshots in .starboard/captures\nwrote 2 comps\n", out)
}

func TestCaptureCompsReplacesAPendingComp(t *testing.T) {
	var ran []string
	stubProcesses(t, fakeShell(t, nil, &ran), noProgram(t))
	dir := t.TempDir()
	screens := strings.Replace(captureScreens, "    presentation: root\n", "    presentation: root\n    comp: pending\n", 1)
	write(t, dir, map[string]string{"starboard.yaml": captureConfig, "docs/flows/screens.yaml": screens})
	code, out, errOut := run("--dir", dir, "capture", "--comps")
	assert.Equal(t, ExitOK, code, errOut)
	assert.Contains(t, out, "wrote 2 comps\ndeclared comps for 1 screens")
	got := read(t, dir, "docs/flows/screens.yaml")
	assert.NotContains(t, got, "pending")
	assert.Contains(t, got, "    comp:\n      phone: docs/flows/comps/trip.timeline.phone.png\n")
}

func TestCaptureCompsLeavesOtherCompsAlone(t *testing.T) {
	for name, tc := range map[string]struct {
		comp, msg string
		wrote     int
	}{
		"html board":  {"    comp:\n      phone: designs/tl.png\n      web-wide: designs/tl.html\n", "trip.timeline's web-wide comp is designs/tl.html, not a PNG; left alone", 1},
		"one for all": {"    comp: designs/tl.png\n", "trip.timeline has one comp, designs/tl.png, for every form factor", 0},
	} {
		t.Run(name, func(t *testing.T) {
			var ran []string
			stubProcesses(t, fakeShell(t, nil, &ran), noProgram(t))
			dir := t.TempDir()
			screens := strings.Replace(captureScreens, "    presentation: root\n", "    presentation: root\n"+tc.comp, 1)
			write(t, dir, map[string]string{"starboard.yaml": captureConfig, "docs/flows/screens.yaml": screens, "designs/tl.png": "old", "designs/tl.html": "<html>"})
			code, out, errOut := run("--dir", dir, "capture", "--comps")
			assert.Equal(t, ExitFindings, code)
			assert.Contains(t, errOut, tc.msg)
			assert.Contains(t, out, fmt.Sprintf("wrote %d comps\n", tc.wrote))
			assert.Equal(t, screens, read(t, dir, "docs/flows/screens.yaml"), "nothing is declared")
			assert.Equal(t, "<html>", read(t, dir, "designs/tl.html"))
			if tc.wrote == 1 {
				assert.Equal(t, png, read(t, dir, "designs/tl.png"), "a PNG comp is replaced")
			}
		})
	}
}

func TestCaptureCompsNotWithPass(t *testing.T) {
	stubProcesses(t, func(string, string, []string, io.Writer, io.Writer) error {
		t.Error("nothing is captured")
		return nil
	}, noProgram(t))
	for _, option := range []string{"--comps", "--local-comps-only"} {
		code, _, errOut := run("--dir", captureProject(t, captureConfig), "capture", option, "--pass", "001")
		assert.Equal(t, ExitUsage, code)
		assert.Contains(t, errOut, "--comps and --pass do not go together")
	}
}

func TestCaptureCompsSharedFormFactor(t *testing.T) {
	var ran []string
	stubProcesses(t, fakeShell(t, nil, &ran), noProgram(t))
	dir := t.TempDir()
	config := strings.Replace(captureConfig, "areas:", "  ios:\n    formFactors: [phone]\nareas:", 1)
	write(t, dir, map[string]string{"starboard.yaml": config, "docs/flows/screens.yaml": captureScreens})
	code, out, errOut := run("--dir", dir, "capture", "--comps")
	assert.Equal(t, ExitFindings, code)
	assert.Contains(t, errOut, "trip.timeline ships on web and ios, which share the phone form factor, so which capture is its phone comp is ambiguous; left alone")
	assert.Equal(t, 1, strings.Count(errOut, "ambiguous"), "said once per screen and form factor")
	assert.Contains(t, out, "wrote 1 comps\n")
	assert.Equal(t, png, read(t, dir, "docs/flows/comps/trip.timeline.web-wide.png"))
	_, err := os.Stat(filepath.Join(dir, "docs/flows/comps/trip.timeline.phone.png"))
	assert.True(t, os.IsNotExist(err), "no phone comp")
}

func TestCaptureCompsShouldPreserveFigmaSourceWhileDeclaringAnotherFactor(t *testing.T) {
	var ran []string
	stubProcesses(t, fakeShell(t, nil, &ran), noProgram(t))
	dir := t.TempDir()
	source := "    comp:\n      phone: {figma: \"https://www.figma.com/design/ExampleKey/Plans?node-id=1-2\", file: designs/phone.png, version: \"123\"}\n"
	screens := strings.Replace(captureScreens, "    presentation: root\n", "    presentation: root\n"+source, 1)
	write(t, dir, map[string]string{"starboard.yaml": captureConfig, "docs/flows/screens.yaml": screens, "designs/phone.png": "designer image"})
	code, out, errOut := run("--dir", dir, "capture", "--comps")
	assert.Equal(t, ExitFindings, code)
	assert.Contains(t, errOut, "Figma")
	assert.Contains(t, errOut, "Refresh the committed PNG")
	assert.Contains(t, out, "wrote 1 comps")
	assert.Equal(t, "designer image", read(t, dir, "designs/phone.png"))
	assert.Equal(t, png, read(t, dir, "docs/flows/comps/trip.timeline.web-wide.png"))
	got := read(t, dir, "docs/flows/screens.yaml")
	assert.Contains(t, got, "figma:")
	assert.Contains(t, got, "file: designs/phone.png")
	assert.Contains(t, got, "version: \"123\"")
}

func TestCaptureLocalCompsShouldPreserveFigmaAndWriteIndependentFactors(t *testing.T) {
	for _, options := range [][]string{{"--local-comps-only"}, {"--comps", "--local-comps-only"}, {"--local-comps-only", "--no-run"}} {
		t.Run(strings.Join(options, " "), func(t *testing.T) {
			var ran []string
			stubProcesses(t, fakeShell(t, nil, &ran), noProgram(t))
			directory := t.TempDir()
			source := "    comp:\n      phone: {figma: 'https://figma.com/design/ExampleKey/X?node-id=1-2', file: designs/phone.png, version: '123'}\n"
			screens := strings.Replace(captureScreens, "    presentation: root\n", "    presentation: root\n"+source, 1)
			write(t, directory, map[string]string{"starboard.yaml": captureConfig, "docs/flows/screens.yaml": screens, "designs/phone.png": "designer image", ".starboard/captures/web/trip.timeline.phone.png": png, ".starboard/captures/web/trip.timeline.web-wide.png": png})
			code, output, errors := run(append([]string{"--dir", directory, "capture"}, options...)...)
			assert.Equal(t, ExitOK, code, errors)
			assert.Contains(t, output, "wrote 1 comps")
			assert.Equal(t, "designer image", read(t, directory, "designs/phone.png"))
			assert.Equal(t, png, read(t, directory, "docs/flows/comps/trip.timeline.web-wide.png"))
			registry := read(t, directory, "docs/flows/screens.yaml")
			assert.Contains(t, registry, "figma:")
			assert.Contains(t, registry, "file: designs/phone.png")
			assert.Contains(t, registry, "version: \"123\"")
		})
	}
}

func TestCaptureLocalCompsShouldStillFailMissingProviderScreenshots(t *testing.T) {
	var ran []string
	stubProcesses(t, fakeShell(t, map[string]bool{".starboard/captures/web/trip.timeline.phone.png": true}, &ran), noProgram(t))
	directory := captureProject(t, captureConfig)
	screens := strings.Replace(captureScreens, "    presentation: root\n", "    presentation: root\n    comp: {phone: {figma: 'https://figma.com/design/ExampleKey/X?node-id=1-2', file: designs/phone.png}}\n", 1)
	write(t, directory, map[string]string{"docs/flows/screens.yaml": screens, "designs/phone.png": "designer image"})
	code, output, errors := run("--dir", directory, "capture", "--local-comps-only")
	assert.Equal(t, ExitFindings, code)
	assert.Contains(t, errors, "was not written")
	assert.Contains(t, output, "wrote 1 comps")
	assert.Equal(t, "designer image", read(t, directory, "designs/phone.png"))
}

func TestCaptureLocalCompsShouldSkipOnlyExplicitProviderOwnership(t *testing.T) {
	for name, testCase := range map[string]struct {
		config, comp, problem string
		code                  int
	}{
		"shared provider factor": {config: strings.Replace(captureConfig, "areas:", "  ios:\n    formFactors: [phone]\nareas:", 1), comp: "    comp: {phone: {figma: 'https://figma.com/design/ExampleKey/X?node-id=1-2', file: designs/phone.png}}\n", code: ExitOK},
		"ambiguous local factor": {config: strings.Replace(captureConfig, "areas:", "  ios:\n    formFactors: [phone]\nareas:", 1), problem: "ambiguous", code: ExitFindings},
		"HTML comp":              {config: captureConfig, comp: "    comp: {phone: designs/phone.html}\n", problem: "not a PNG", code: ExitFindings},
		"shared local comp":      {config: captureConfig, comp: "    comp: designs/phone.png\n", problem: "one comp", code: ExitFindings},
	} {
		t.Run(name, func(t *testing.T) {
			var ran []string
			stubProcesses(t, fakeShell(t, nil, &ran), noProgram(t))
			directory := t.TempDir()
			screens := strings.Replace(captureScreens, "    presentation: root\n", "    presentation: root\n"+testCase.comp, 1)
			write(t, directory, map[string]string{"starboard.yaml": testCase.config, "docs/flows/screens.yaml": screens, "designs/phone.png": "original PNG", "designs/phone.html": "original HTML"})
			code, _, errors := run("--dir", directory, "capture", "--local-comps-only")
			assert.Equal(t, testCase.code, code, errors)
			if testCase.problem != "" {
				assert.Contains(t, errors, testCase.problem)
			}
			assert.Equal(t, "original PNG", read(t, directory, "designs/phone.png"))
			assert.Equal(t, "original HTML", read(t, directory, "designs/phone.html"))
		})
	}
}
