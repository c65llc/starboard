// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package cli

import (
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"go.yaml.in/yaml/v3"
)

func TestCaptureCompsShouldProtectManagedFilesAcrossRegistryAliases(t *testing.T) {
	source := func(file string) string {
		return "{figma: 'https://www.figma.com/design/ExampleKey/Plans?node-id=1-2', file: " + file + ", version: '123'}"
	}
	for name, testCase := range map[string]struct {
		timeline, newScreen, managedFile string
		writes                           int
	}{
		"same screen alias":                   {timeline: "    comp:\n      phone: " + source("designs/shared.png") + "\n      web-wide: designs/shared.png\n", managedFile: "designs/shared.png"},
		"another screen outside capture plan": {timeline: "    comp: {phone: designs/shared.png, web-wide: designs/shared.png}\n", newScreen: "    comp: {phone: " + source("designs/shared.png") + "}\n", managedFile: "designs/shared.png"},
		"new declaration alias":               {timeline: "    comp: {phone: " + source("docs/flows/comps/trip.timeline.web-wide.png") + "}\n", managedFile: "docs/flows/comps/trip.timeline.web-wide.png"},
		"independent declaration still works": {newScreen: "    comp: {phone: " + source("docs/flows/comps/trip.timeline.phone.png") + "}\n", managedFile: "docs/flows/comps/trip.timeline.phone.png", writes: 1},
	} {
		t.Run(name, func(t *testing.T) {
			var ran []string
			stubProcesses(t, fakeShell(t, nil, &ran), noProgram(t))
			directory := t.TempDir()
			screens := strings.Replace(captureScreens, "    presentation: root\n", "    presentation: root\n"+testCase.timeline, 1)
			screens = strings.Replace(screens, "    status: proposed\n", "    status: proposed\n"+testCase.newScreen, 1)
			write(t, directory, map[string]string{"starboard.yaml": captureConfig, "docs/flows/screens.yaml": screens, testCase.managedFile: "designer image"})
			code, output, errors := run("--dir", directory, "capture", "--comps")
			assert.Equal(t, ExitFindings, code)
			assert.Contains(t, errors, "Figma")
			assert.Equal(t, "designer image", read(t, directory, testCase.managedFile))
			if testCase.writes == 0 {
				assert.Contains(t, output, "wrote 0 comps")
				assert.Equal(t, screens, read(t, directory, "docs/flows/screens.yaml"), "blocked destinations must not be declared")
			} else {
				assert.Contains(t, output, "wrote 1 comps")
				assert.Equal(t, png, read(t, directory, "docs/flows/comps/trip.timeline.web-wide.png"))
				var document struct {
					Screens map[string]struct{ Comp map[string]any }
				}
				assert.NoError(t, yaml.Unmarshal([]byte(read(t, directory, "docs/flows/screens.yaml")), &document))
				assert.Equal(t, map[string]any{"web-wide": "docs/flows/comps/trip.timeline.web-wide.png"}, document.Screens["trip.timeline"].Comp, "only the independent destination may be declared")
			}
		})
	}
}

func TestCaptureShouldRefuseManagedScreenshotCollisionsBeforeAnyWriteOrCommand(t *testing.T) {
	for _, options := range [][]string{nil, {"--comps"}, {"--no-run"}, {"--comps", "--no-run"}, {"--local-comps-only"}, {"--local-comps-only", "--no-run"}} {
		t.Run(strings.Join(options, " "), func(t *testing.T) {
			var ran []string
			stubProcesses(t, fakeShell(t, nil, &ran), noProgram(t))
			directory := t.TempDir()
			managed := ".starboard/captures/web/trip.timeline.phone.png"
			otherShot := ".starboard/captures/web/trip.timeline.web-wide.png"
			planFile := ".starboard/captures/plan.json"
			screens := strings.Replace(captureScreens, "    status: proposed\n", "    status: proposed\n    comp: {phone: {figma: 'https://figma.com/design/ExampleKey/X?node-id=1-2', file: "+managed+"}}\n", 1)
			originals := map[string]string{"starboard.yaml": captureConfig, "docs/flows/screens.yaml": screens, managed: png + "designer image", otherShot: png + "old screenshot", planFile: "previous plan"}
			write(t, directory, originals)
			arguments := append([]string{"--dir", directory, "capture"}, options...)
			code, output, errors := run(arguments...)
			assert.Equal(t, ExitUsage, code)
			assert.Empty(t, output)
			assert.Contains(t, errors, "Figma")
			assert.Contains(t, errors, "capture.dir")
			assert.Empty(t, ran, "capture.command must not run on a conflicting plan")
			for name, content := range originals {
				assert.Equal(t, content, read(t, directory, name), "conflict must preserve %s", name)
			}
		})
	}
}

func TestCaptureShouldRefuseDirectoryAliasCollisionsBeforeAnyWrite(t *testing.T) {
	for _, options := range [][]string{nil, {"--comps"}, {"--no-run"}, {"--comps", "--no-run"}, {"--local-comps-only"}, {"--local-comps-only", "--no-run"}} {
		t.Run(strings.Join(options, " "), func(t *testing.T) {
			var ran []string
			stubProcesses(t, fakeShell(t, nil, &ran), noProgram(t))
			directory := t.TempDir()
			managed := "designs/trip.timeline.phone.png"
			planFile := ".starboard/captures/plan.json"
			screens := strings.Replace(captureScreens, "    status: proposed\n", "    status: proposed\n    comp: {phone: {figma: 'https://figma.com/design/ExampleKey/X?node-id=1-2', file: "+managed+"}}\n", 1)
			originals := map[string]string{"starboard.yaml": captureConfig, "docs/flows/screens.yaml": screens, managed: png + "designer image", planFile: "previous plan"}
			write(t, directory, originals)
			link := filepath.Join(directory, ".starboard", "captures", "web")
			target := filepath.Join(directory, "designs")
			createCaptureDirectoryAlias(t, link, target)
			arguments := append([]string{"--dir", directory, "capture"}, options...)
			code, output, errors := run(arguments...)
			assert.Equal(t, ExitUsage, code)
			assert.Empty(t, output)
			assert.Contains(t, errors, "Figma")
			assert.Empty(t, ran, "capture command must not run when its output aliases a managed PNG")
			for name, data := range originals {
				assert.Equal(t, data, read(t, directory, name), "alias collision must preserve %s", name)
			}
		})
	}
}

func createCaptureDirectoryAlias(t *testing.T, link, target string) {
	t.Helper()
	if runtime.GOOS == "windows" {
		command := exec.Command("powershell.exe", "-NoProfile", "-NonInteractive", "-Command", `New-Item -ItemType Junction -Path $env:STARBOARD_TEST_ALIAS_LINK -Target $env:STARBOARD_TEST_ALIAS_TARGET -ErrorAction Stop | Out-Null`)
		command.Env = append(os.Environ(), "STARBOARD_TEST_ALIAS_LINK="+link, "STARBOARD_TEST_ALIAS_TARGET="+target)
		output, err := command.CombinedOutput()
		if err != nil {
			t.Fatalf("create test directory junction: %v: %s", err, output)
		}
		return
	}
	relative, err := filepath.Rel(filepath.Dir(link), target)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(relative, link); err != nil {
		t.Fatal(err)
	}
}

func TestCaptureCompsShouldPreserveManagedPNGAcrossDirectoryAliases(t *testing.T) {
	for _, options := range [][]string{{"--comps"}, {"--comps", "--no-run"}, {"--local-comps-only"}, {"--local-comps-only", "--no-run"}} {
		t.Run(strings.Join(options, " "), func(t *testing.T) {
			var ran []string
			stubProcesses(t, fakeShell(t, nil, &ran), noProgram(t))
			directory := t.TempDir()
			managed := "designs/shared.png"
			screens := strings.Replace(captureScreens, "    presentation: root\n", "    presentation: root\n    comp: {phone: alias/shared.png, web-wide: alias/shared.png}\n", 1)
			screens = strings.Replace(screens, "    status: proposed\n", "    status: proposed\n    comp: {phone: {figma: 'https://figma.com/design/ExampleKey/X?node-id=1-2', file: "+managed+"}}\n", 1)
			write(t, directory, map[string]string{"starboard.yaml": captureConfig, "docs/flows/screens.yaml": screens, managed: "designer image", ".starboard/captures/web/trip.timeline.phone.png": png, ".starboard/captures/web/trip.timeline.web-wide.png": png})
			createCaptureDirectoryAlias(t, filepath.Join(directory, "alias"), filepath.Join(directory, "designs"))
			arguments := append([]string{"--dir", directory, "capture"}, options...)
			code, output, errors := run(arguments...)
			if runtime.GOOS == "windows" {
				assert.Equal(t, ExitUsage, code, "Go Root must refuse the absolute junction")
				assert.Contains(t, errors, "retry")
			} else {
				assert.Equal(t, ExitFindings, code)
				assert.Contains(t, output, "wrote 0 comps")
			}
			assert.Contains(t, errors, "Figma")
			assert.Equal(t, "designer image", read(t, directory, managed))
			assert.Equal(t, screens, read(t, directory, "docs/flows/screens.yaml"))
		})
	}
}

func TestCaptureShouldRefuseUnverifiableEscapingAliasesBeforeWritingThePlan(t *testing.T) {
	directory := t.TempDir()
	outside := t.TempDir()
	managed := "designs/shared.png"
	planFile := ".starboard/captures/plan.json"
	screens := strings.Replace(captureScreens, "    status: proposed\n", "    status: proposed\n    comp: {phone: {figma: 'https://figma.com/design/ExampleKey/X?node-id=1-2', file: "+managed+"}}\n", 1)
	originals := map[string]string{"starboard.yaml": captureConfig, "docs/flows/screens.yaml": screens, managed: "designer image", planFile: "previous plan"}
	write(t, directory, originals)
	createCaptureDirectoryAlias(t, filepath.Join(directory, ".starboard", "captures", "web"), outside)
	var ran []string
	stubProcesses(t, fakeShell(t, nil, &ran), noProgram(t))
	code, output, errors := run("--dir", directory, "capture")
	assert.Equal(t, ExitUsage, code)
	assert.Empty(t, output)
	assert.Contains(t, errors, "Figma")
	assert.Contains(t, errors, "retry")
	assert.Empty(t, ran)
	for name, data := range originals {
		assert.Equal(t, data, read(t, directory, name), "unverifiable alias must preserve %s", name)
	}
}

func TestCaptureCompsShouldSurfaceUnverifiableDestinationCauses(t *testing.T) {
	directory := t.TempDir()
	outside := t.TempDir()
	managed := "designs/shared.png"
	screens := strings.Replace(captureScreens, "    presentation: root\n", "    presentation: root\n    comp: {phone: alias/shared.png, web-wide: alias/shared.png}\n", 1)
	screens = strings.Replace(screens, "    status: proposed\n", "    status: proposed\n    comp: {phone: {figma: 'https://figma.com/design/ExampleKey/X?node-id=1-2', file: "+managed+"}}\n", 1)
	write(t, directory, map[string]string{"starboard.yaml": captureConfig, "docs/flows/screens.yaml": screens, managed: "designer image"})
	createCaptureDirectoryAlias(t, filepath.Join(directory, "alias"), outside)
	var ran []string
	stubProcesses(t, fakeShell(t, nil, &ran), noProgram(t))
	code, _, errors := run("--dir", directory, "capture", "--comps")
	assert.Equal(t, ExitUsage, code)
	assert.Contains(t, errors, "Figma")
	assert.Contains(t, errors, "retry")
	assert.Contains(t, errors, "alias")
	assert.Equal(t, "designer image", read(t, directory, managed))
	assert.Equal(t, screens, read(t, directory, "docs/flows/screens.yaml"))
}

func TestCaptureShouldPreserveManagedPNGAcrossFilesystemNormalizedNames(t *testing.T) {
	var ran []string
	stubProcesses(t, fakeShell(t, nil, &ran), noProgram(t))
	directory := t.TempDir()
	formFactor := "phon\u00e9"
	decomposed := "phone\u0301"
	managed := "designs/web/trip.timeline." + decomposed + ".png"
	shot := "designs/web/trip.timeline." + formFactor + ".png"
	planFile := "designs/plan.json"
	config := strings.Replace(strings.Replace(captureConfig, "command: capture-it", "command: capture-it\n  dir: designs", 1), "formFactors: [web-wide, phone]", "formFactors: ["+formFactor+"]", 1) + "formFactors:\n  " + formFactor + ": {width: 20, height: 10}\n"
	screens := strings.Replace(captureScreens, "    status: proposed\n", "    status: proposed\n    comp: {"+formFactor+": {figma: 'https://figma.com/design/ExampleKey/X?node-id=1-2', file: "+managed+"}}\n", 1)
	originals := map[string]string{"starboard.yaml": config, "docs/flows/screens.yaml": screens, managed: png + "designer image", planFile: "previous plan"}
	write(t, directory, originals)
	managedInfo, err := os.Stat(filepath.Join(directory, filepath.FromSlash(managed)))
	if err != nil {
		t.Fatal(err)
	}
	shotInfo, shotErr := os.Stat(filepath.Join(directory, filepath.FromSlash(shot)))
	if shotErr != nil && !os.IsNotExist(shotErr) {
		t.Fatal(shotErr)
	}
	aliases := shotErr == nil && os.SameFile(managedInfo, shotInfo)
	code, output, errors := run("--dir", directory, "capture")
	assert.Equal(t, originals[managed], read(t, directory, managed), "managed image must survive on every filesystem")
	if aliases {
		assert.Equal(t, ExitUsage, code)
		assert.Empty(t, output)
		assert.Contains(t, errors, "Figma")
		assert.Empty(t, ran)
		assert.Equal(t, "previous plan", read(t, directory, planFile))
	} else {
		assert.Equal(t, ExitOK, code, "distinct filenames may be captured without modifying the managed image")
	}
}

const penpotBoardURL = "https://design.penpot.app/#/workspace?file-id=12345678-1234-1234-1234-123456789abc&page-id=23456789-1234-1234-1234-123456789abc&board-id=34567890-1234-1234-1234-123456789abc"

func TestCaptureShouldProtectPenpotBoardCompsAndRetainTheirMetadata(t *testing.T) {
	for _, localOnly := range []bool{false, true} {
		var ran []string
		stubProcesses(t, fakeShell(t, nil, &ran), noProgram(t))
		directory := t.TempDir()
		source := "    comp:\n      phone: {penpot: '" + penpotBoardURL + "', file: designs/phone.png, version: '123'}\n"
		screens := strings.Replace(captureScreens, "    presentation: root\n", "    presentation: root\n"+source, 1)
		write(t, directory, map[string]string{"starboard.yaml": captureConfig, "docs/flows/screens.yaml": screens, "designs/phone.png": "designer image"})
		option := "--comps"
		if localOnly {
			option = "--local-comps-only"
		}
		code, output, errors := run("--dir", directory, "capture", option)
		if localOnly {
			assert.Equal(t, ExitOK, code, errors)
		} else {
			assert.Equal(t, ExitFindings, code)
			assert.Contains(t, errors, "Penpot")
		}
		assert.Contains(t, output, "wrote 1 comps")
		assert.Equal(t, "designer image", read(t, directory, "designs/phone.png"))
		assert.Equal(t, png, read(t, directory, "docs/flows/comps/trip.timeline.web-wide.png"))
		result := read(t, directory, "docs/flows/screens.yaml")
		assert.Contains(t, result, "penpot:")
		assert.Contains(t, result, "version: \"123\"")
	}
}

func TestCaptureShouldRefuseScreenshotAliasingPenpotCompBeforeWritingPlan(t *testing.T) {
	var ran []string
	stubProcesses(t, fakeShell(t, nil, &ran), noProgram(t))
	directory := t.TempDir()
	managed := "designs/trip.timeline.phone.png"
	plan := ".starboard/captures/plan.json"
	screens := strings.Replace(captureScreens, "    status: proposed\n", "    status: proposed\n    comp: {phone: {penpot: '"+penpotBoardURL+"', file: "+managed+"}}\n", 1)
	originals := map[string]string{"starboard.yaml": captureConfig, "docs/flows/screens.yaml": screens, managed: "designer image", plan: "previous plan"}
	write(t, directory, originals)
	createCaptureDirectoryAlias(t, filepath.Join(directory, ".starboard", "captures", "web"), filepath.Join(directory, "designs"))
	code, output, errors := run("--dir", directory, "capture", "--comps")
	assert.Equal(t, ExitUsage, code)
	assert.Empty(t, output)
	assert.Empty(t, ran)
	assert.Contains(t, errors, "Penpot")
	for name, data := range originals {
		assert.Equal(t, data, read(t, directory, name))
	}
}
