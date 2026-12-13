// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package cli

import (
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
	for _, options := range [][]string{nil, {"--comps"}, {"--no-run"}, {"--comps", "--no-run"}} {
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
