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
