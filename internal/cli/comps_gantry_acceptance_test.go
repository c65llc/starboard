//go:build gantryintegration

// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package cli

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"image"
	"image/color"
	imagepng "image/png"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/c65llc/starboard/internal/compsync"
	"github.com/c65llc/starboard/internal/registry"
)

func TestFigmaCompsShouldFlowThroughRealGantryFidelity(t *testing.T) {
	binary := os.Getenv("STARBOARD_GANTRY_ACCEPTANCE_BINARY")
	if !filepath.IsAbs(binary) {
		t.Fatal("set STARBOARD_GANTRY_ACCEPTANCE_BINARY to an absolute trusted Gantry executable path, then rerun the gantryintegration lane")
	}
	information, err := os.Stat(binary) //nolint:gosec // G703: this opt-in test intentionally reads an absolute operator-supplied trusted tool path.
	if err != nil || !information.Mode().IsRegular() {
		t.Fatalf("Gantry acceptance executable is unavailable (%v); build a trusted consumer and fix STARBOARD_GANTRY_ACCEPTANCE_BINARY, then retry", err)
	}
	directory := t.TempDir()
	screens := `screens:
  plans.first:
    title: First
    area: plans
    presentation: root
    comp:
      phone: {figma: "https://figma.com/design/KeyA/First?node-id=1-2", file: design/first.png, version: "v1"}
`
	write(t, directory, map[string]string{
		"starboard.yaml":     compsCheckConfig,
		"docs/screens.yaml":  screens,
		"gantry.yaml":        "version: 1\nplatforms:\n  web: {}\nappearances: [light]\napps: [tasks]\nevidence:\n  store: { backend: lfs }\n",
		".gitattributes":     "docs/design/evidence/blobs/** filter=lfs diff=lfs merge=lfs -text\n",
		".fixture-gitconfig": "",
	})
	environment := gantryAcceptanceEnvironment(filepath.Join(directory, ".fixture-gitconfig"))
	git, err := exec.LookPath("git")
	if err != nil {
		t.Fatalf("Git is required for the isolated evidence fixture: %v; install Git and retry", err)
	}
	var visibleOutput strings.Builder
	run := func(program string, args ...string) (int, string, string) {
		code, output, errorOutput := runGantryAcceptanceCommand(t, directory, environment, program, args...)
		visibleOutput.WriteString(output)
		visibleOutput.WriteString(errorOutput)
		return code, output, errorOutput
	}
	requireSuccess := func(program string, args ...string) {
		code, output, errorOutput := run(program, args...)
		if code != 0 || errorOutput != "" {
			t.Fatalf("%s %v code=%d output=%s errors=%s", filepath.Base(program), args, code, output, errorOutput)
		}
	}
	requireSuccess(git, "init", "--quiet", "--initial-branch=main")
	requireSuccess(git, "-c", "commit.gpgsign=false", "-c", "core.hooksPath="+filepath.Join(directory, ".git", "no-hooks"), "-c", "user.name=Starboard fixture", "-c", "user.email=fixture@example.invalid", "commit", "--quiet", "--allow-empty", "--message", "fixture")

	service, calls, originalPNG := makeCompsPullService(t, nil)
	pull := func(wantedPaths []string) {
		code, output, errorOutput := runCompsWithService(directory, func() (compsync.Service, error) { return service, nil }, "comps", "pull", "--json")
		visibleOutput.WriteString(output)
		visibleOutput.WriteString(errorOutput)
		var report compPullReport
		if err := json.Unmarshal([]byte(output), &report); err != nil {
			t.Fatal(err)
		}
		if code != ExitOK || errorOutput != "" || report.Pulled != 1 || !slices.Equal(report.Written, wantedPaths) || len(report.Warnings) != 0 || len(report.Reused) != 0 {
			t.Fatalf("pull code=%d report=%+v errors=%s", code, report, errorOutput)
		}
	}
	pull([]string{"design/first.png", "docs/screens.yaml"})
	if !bytes.Equal([]byte(read(t, directory, "design/first.png")), originalPNG) {
		t.Fatal("pulled PNG did not preserve the provider's original bytes")
	}
	source := read(t, directory, "docs/screens.yaml")
	parsed, diagnostics := registry.Parse([]byte(source))
	if len(diagnostics) != 0 || parsed.Screens["plans.first"].Comp.Figma["phone"].Version != "v2" {
		t.Fatalf("recorded version missing; diagnostics=%v source=%s", diagnostics, source)
	}
	requireSuccess(binary, "--dir", directory, "new", "pass", "fixture", "--title", "Figma fixture")
	requireSuccess(binary, "--dir", directory, "evidence", "add", filepath.Join(directory, "design", "first.png"), "--platform", "web", "--appearance", "light", "--pass", "001", "--device", "phone", "--app", "tasks", "--label", "001-web-plans-first-phone")

	compare := func(wantedCode, wantedFindings int) {
		code, output, errorOutput := run(binary, "--dir", directory, "fidelity", "--pass", "001", "--out", "shots")
		var report struct {
			Gate     string
			Scanned  struct{ Items int }
			Findings []struct{ Message string }
			Selftest *struct{ OK bool }
		}
		if err := json.Unmarshal([]byte(output), &report); err != nil {
			t.Fatalf("fidelity JSON: %v; code=%d output=%s errors=%s", err, code, output, errorOutput)
		}
		if code != wantedCode || errorOutput != "" || report.Gate != "fidelity" || report.Scanned.Items != 1 || len(report.Findings) != wantedFindings || report.Selftest == nil || !report.Selftest.OK {
			t.Fatalf("fidelity code=%d report=%+v output=%s errors=%s", code, report, output, errorOutput)
		}
		if wantedFindings > 0 && (!strings.Contains(report.Findings[0].Message, "plans.first") || !strings.Contains(report.Findings[0].Message, "drifts")) {
			t.Fatalf("wrong fidelity finding: %+v", report.Findings)
		}
		if read(t, directory, "docs/screens.yaml") != source {
			t.Fatal("the consumer or recovery rewrote Figma source metadata")
		}
	}
	compare(0, 0)
	artifact := read(t, directory, "shots/001-web-plans-first-phone.png")
	if _, err := imagepng.Decode(strings.NewReader(artifact)); err != nil {
		t.Fatalf("fidelity did not write a complete PNG comparison: %v", err)
	}

	changed := image.NewNRGBA(image.Rect(0, 0, 20, 10))
	for y := range 10 {
		for x := range 20 {
			shade := color.NRGBA{R: 255, A: 255}
			if (x+y)%2 == 0 {
				shade = color.NRGBA{R: 255, G: 255, B: 255, A: 255}
			}
			changed.SetNRGBA(x, y, shade)
		}
	}
	var changedPNG bytes.Buffer
	if err := imagepng.Encode(&changedPNG, changed); err != nil {
		t.Fatal(err)
	}
	write(t, directory, map[string]string{"design/first.png": changedPNG.String()})
	compare(1, 1)
	if calls.metadata.Load() != 1 || calls.geometry.Load() != 1 || calls.images.Load() != 1 || calls.downloads.Load() != 1 {
		t.Fatal("Gantry performed an unexpected Figma fetch")
	}
	pull([]string{"design/first.png"})
	compare(0, 0)
	if calls.metadata.Load() != 2 || calls.geometry.Load() != 2 || calls.images.Load() != 2 || calls.downloads.Load() != 2 || !bytes.Equal([]byte(read(t, directory, "design/first.png")), originalPNG) {
		t.Fatal("changed PNG digest did not force a fresh original-image pull")
	}
	for _, forbidden := range []string{"fixture-credential", "private-reference", "X-Figma-Token"} {
		if strings.Contains(visibleOutput.String(), forbidden) {
			t.Fatalf("cross-tool output exposed %s", forbidden)
		}
	}
}

func gantryAcceptanceEnvironment(configuration string) []string {
	environment := []string{}
	for _, entry := range os.Environ() {
		key, _, _ := strings.Cut(entry, "=")
		if strings.HasPrefix(key, "GIT_") || key == "FIGMA_TOKEN" || key == "GITHUB_TOKEN" || key == "GH_TOKEN" {
			continue
		}
		environment = append(environment, entry)
	}
	return append(environment, "GIT_CONFIG_NOSYSTEM=1", "GIT_CONFIG_GLOBAL="+configuration, "GIT_TERMINAL_PROMPT=0")
}

func runGantryAcceptanceCommand(t *testing.T, directory string, environment []string, program string, args ...string) (int, string, string) {
	t.Helper()
	ctx, cancel := context.WithTimeout(t.Context(), 30*time.Second)
	defer cancel()
	command := exec.CommandContext(ctx, program, args...) //nolint:gosec // G204: only trusted Gantry/resolved Git test tools run with argument arrays, never a shell.
	command.Dir = directory
	command.Env = environment
	var output, errorOutput bytes.Buffer
	command.Stdout = &output
	command.Stderr = &errorOutput
	err := command.Run()
	if ctx.Err() != nil {
		t.Fatalf("%s did not finish: %v; verify the trusted binary and retry", filepath.Base(program), ctx.Err())
	}
	code := 0
	if err != nil {
		var failure *exec.ExitError
		if !errors.As(err, &failure) {
			t.Fatalf("cannot run %s: %v; verify the trusted executable and retry", filepath.Base(program), err)
		}
		code = failure.ExitCode()
	}
	return code, output.String(), errorOutput.String()
}
