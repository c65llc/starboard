// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package cli

import (
	"bytes"
	"encoding/json"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/c65llc/starboard/internal/compplan"
	"github.com/c65llc/starboard/internal/compsync"
	"github.com/c65llc/starboard/internal/osfs"
	"github.com/c65llc/starboard/internal/project"
	"github.com/c65llc/starboard/internal/registry"
)

func TestCompsPullShouldBatchAndWriteOriginalPNGsBeforeVersionsThenReuse(t *testing.T) {
	directory := t.TempDir()
	write(t, directory, map[string]string{"starboard.yaml": compsCheckConfig, "docs/screens.yaml": compsCheckScreens})
	service, calls, imageBytes := makeCompsPullService(t, nil)
	factory := func() (compsync.Service, error) { return service, nil }
	code, output, errorOutput := runCompsWithService(directory, factory, "comps", "pull", "--json")
	if code != ExitOK || errorOutput != "" || calls.metadata.Load() != 1 || calls.geometry.Load() != 1 || calls.images.Load() != 1 || calls.downloads.Load() != 2 {
		t.Fatalf("pull code=%d meta=%d geometry=%d images=%d downloads=%d output=%s errors=%s", code, calls.metadata.Load(), calls.geometry.Load(), calls.images.Load(), calls.downloads.Load(), output, errorOutput)
	}
	var report struct {
		Written  []string
		Reused   []struct{ Screen, FormFactor, File string }
		Warnings []string
	}
	if err := json.Unmarshal([]byte(output), &report); err != nil {
		t.Fatal(err)
	}
	if len(report.Written) != 3 || report.Written[2] != "docs/screens.yaml" || len(report.Reused) != 0 || len(report.Warnings) != 0 {
		t.Fatalf("report=%+v", report)
	}
	for _, name := range []string{"design/first.png", "design/second.png"} {
		if !bytes.Equal([]byte(read(t, directory, name)), imageBytes) {
			t.Fatalf("original PNG bytes changed at %s", name)
		}
	}
	source := read(t, directory, "docs/screens.yaml")
	parsed, diagnostics := registry.Parse([]byte(source))
	if len(diagnostics) != 0 || parsed.Screens["plans.first"].Comp.Figma["phone"].Version != "v2" || parsed.Screens["plans.second"].Comp.Figma["phone"].Version != "v2" {
		t.Fatalf("versions=%v diagnostics=%v", parsed, diagnostics)
	}
	cache := read(t, directory, ".starboard/figma-comps.json")
	code, output, errorOutput = runCompsWithService(directory, factory, "comps", "pull", "--json")
	if code != ExitOK || errorOutput != "" || calls.metadata.Load() != 2 || calls.geometry.Load() != 1 || calls.images.Load() != 1 || calls.downloads.Load() != 2 {
		t.Fatalf("reuse code=%d output=%s errors=%s", code, output, errorOutput)
	}
	if err := json.Unmarshal([]byte(output), &report); err != nil {
		t.Fatal(err)
	}
	if len(report.Written) != 0 || len(report.Reused) != 2 || report.Reused[0].Screen != "plans.first" || read(t, directory, "docs/screens.yaml") != source || read(t, directory, ".starboard/figma-comps.json") != cache {
		t.Fatalf("reuse report=%+v", report)
	}
	if strings.Contains(output, "figma.com") || strings.Contains(output, "private-reference") || strings.Contains(output, "fixture-credential") {
		t.Fatal("pull report leaked provider data")
	}
}

func TestCompsPullShouldRejectSourceOrImageChangesWhileTheProviderIsRunning(t *testing.T) {
	for _, name := range []string{"docs/screens.yaml", "design/first.png"} {
		t.Run(name, func(t *testing.T) {
			directory := t.TempDir()
			write(t, directory, map[string]string{"starboard.yaml": compsCheckConfig, "docs/screens.yaml": compsCheckScreens})
			service, _, _ := makeCompsPullService(t, func() { write(t, directory, map[string]string{name: "newer human content"}) })
			code, output, errorOutput := runCompsWithService(directory, func() (compsync.Service, error) { return service, nil }, "comps", "pull", "--json")
			var report struct{ Written []string }
			if err := json.Unmarshal([]byte(output), &report); err != nil {
				t.Fatal(err)
			}
			if code != ExitUsage || len(report.Written) != 0 || !strings.Contains(errorOutput, "changed") || read(t, directory, name) != "newer human content" {
				t.Fatalf("conflict code=%d output=%s errors=%s", code, output, errorOutput)
			}
		})
	}
}

func TestCompsPullShouldFetchFreshPNGsAndWarnWhenExistingCacheIsMalformed(t *testing.T) {
	directory := t.TempDir()
	write(t, directory, map[string]string{"starboard.yaml": compsCheckConfig, "docs/screens.yaml": compsCheckScreens})
	service, calls, _ := makeCompsPullService(t, nil)
	factory := func() (compsync.Service, error) { return service, nil }
	code, _, errorOutput := runCompsWithService(directory, factory, "comps", "pull")
	if code != ExitOK {
		t.Fatalf("initial code=%d errors=%s", code, errorOutput)
	}
	write(t, directory, map[string]string{".starboard/figma-comps.json": "{"})
	source := read(t, directory, "docs/screens.yaml")
	code, output, errorOutput := runCompsWithService(directory, factory, "comps", "pull", "--json")
	var report struct {
		Written  []string
		Warnings []string
		Pulled   int
	}
	if err := json.Unmarshal([]byte(output), &report); err != nil {
		t.Fatal(err)
	}
	if code != ExitOK || report.Pulled != 2 || len(report.Written) != 0 || len(report.Warnings) == 0 || calls.images.Load() != 2 || read(t, directory, "docs/screens.yaml") != source || read(t, directory, ".starboard/figma-comps.json") != "{" || !strings.Contains(errorOutput, "warning:") {
		t.Fatalf("malformed cache code=%d output=%s errors=%s", code, output, errorOutput)
	}
}

func TestCompsPullShouldRefuseManagedOutputAliasesBeforeConstructingAProvider(t *testing.T) {
	directory := t.TempDir()
	screens := strings.Replace(compsCheckScreens, "design/second.png", "alias/first.png", 1)
	write(t, directory, map[string]string{"starboard.yaml": compsCheckConfig, "docs/screens.yaml": screens, "design/first.png": "designer image"})
	createCaptureDirectoryAlias(t, filepath.Join(directory, "alias"), filepath.Join(directory, "design"))
	code, _, errorOutput := runCompsWithService(directory, func() (compsync.Service, error) {
		t.Fatal("aliased managed destinations reached provider")
		return compsync.Service{}, nil
	}, "comps", "pull", "--screen", "plans.first")
	if code != ExitUsage || !strings.Contains(errorOutput, "retry") || read(t, directory, "design/first.png") != "designer image" || read(t, directory, "docs/screens.yaml") != screens {
		t.Fatalf("alias preflight code=%d errors=%s", code, errorOutput)
	}
}

func TestCompsPullShouldHandleEmptySelectionsAndTokenFailureWithoutCreatingOutputs(t *testing.T) {
	directory := t.TempDir()
	legacy := strings.ReplaceAll(compsCheckScreens, `{figma: "https://figma.com/design/KeyA/First?node-id=1-2", file: design/first.png, version: "v1"}`, "design/legacy.png")
	write(t, directory, map[string]string{"starboard.yaml": compsCheckConfig, "docs/screens.yaml": legacy})
	code, output, errorOutput := runCompsWithService(directory, func() (compsync.Service, error) {
		t.Fatal("empty selection constructed provider")
		return compsync.Service{}, nil
	}, "comps", "pull", "--screen", "plans.first", "--json")
	if code != ExitOK || errorOutput != "" || !strings.Contains(output, `"written":[]`) {
		t.Fatalf("empty pull code=%d output=%s errors=%s", code, output, errorOutput)
	}
	t.Setenv("FIGMA_TOKEN", "")
	code, _, errorOutput = run("--dir", directory, "comps", "pull", "--screen", "plans.second")
	if code != ExitUsage || !strings.Contains(errorOutput, "FIGMA_TOKEN") {
		t.Fatalf("token failure code=%d errors=%s", code, errorOutput)
	}
}

func TestCompsPullShouldRejectInvalidInputsBeforeConstructingAProvider(t *testing.T) {
	for _, test := range []struct {
		name, config, screens string
		args                  []string
		want                  int
	}{
		{name: "syntax", config: "[", screens: compsCheckScreens, want: ExitFindings},
		{name: "unknown screen", config: compsCheckConfig, screens: compsCheckScreens, args: []string{"--screen", "plans.unknown"}, want: ExitUsage},
		{name: "positional argument", config: compsCheckConfig, screens: compsCheckScreens, args: []string{"plans.first"}, want: ExitUsage},
		{name: "invalid selected URL", config: compsCheckConfig, screens: strings.Replace(compsCheckScreens, "https://figma.com/design/KeyA/First?node-id=1-2", "https://example.com/invalid", 1), want: ExitUsage},
		{name: "invalid unselected URL", config: compsCheckConfig, screens: strings.Replace(compsCheckScreens, "https://figma.com/design/KeyA/Second?node-id=2-3", "https://example.com/invalid", 1), args: []string{"--screen", "plans.first"}, want: ExitUsage},
	} {
		t.Run(test.name, func(t *testing.T) {
			directory := t.TempDir()
			write(t, directory, map[string]string{"starboard.yaml": test.config, "docs/screens.yaml": test.screens})
			arguments := append([]string{"comps", "pull"}, test.args...)
			code, _, errorOutput := runCompsWithService(directory, func() (compsync.Service, error) {
				t.Fatal("invalid input reached provider")
				return compsync.Service{}, nil
			}, arguments...)
			if code != test.want || errorOutput == "" {
				t.Fatalf("code=%d errors=%s", code, errorOutput)
			}
		})
	}
	directory := t.TempDir()
	code, _, errorOutput := runCompsWithService(directory, func() (compsync.Service, error) {
		t.Fatal("missing project reached provider")
		return compsync.Service{}, nil
	}, "comps", "pull")
	if code != ExitUsage || !strings.Contains(errorOutput, "starboard.yaml") {
		t.Fatalf("code=%d errors=%s", code, errorOutput)
	}
}

func TestCompsPullShouldPreserveProjectAndExposeRetryAfterOnProviderFailure(t *testing.T) {
	directory := t.TempDir()
	write(t, directory, map[string]string{"starboard.yaml": compsCheckConfig, "docs/screens.yaml": compsCheckScreens})
	service, calls := makeCompsCheckService(t, "", 429)
	code, output, errorOutput := runCompsWithService(directory, func() (compsync.Service, error) { return service, nil }, "comps", "pull", "--json")
	var report compPullReport
	if err := json.Unmarshal([]byte(output), &report); err != nil {
		t.Fatal(err)
	}
	if code != ExitUsage || calls.Load() != 1 || len(report.Written) != 0 || report.Pulled != 0 || !strings.Contains(errorOutput, "7s") || strings.Contains(errorOutput, "fixture-credential") || read(t, directory, "docs/screens.yaml") != compsCheckScreens {
		t.Fatalf("code=%d output=%s errors=%s", code, output, errorOutput)
	}
}

func TestCompsPullShouldSupportCanonicalSharedDestinationsAndPlainReuseReports(t *testing.T) {
	directory := t.TempDir()
	screens := strings.ReplaceAll(compsCheckScreens, "design/second.png", "design/first.png")
	screens = strings.ReplaceAll(screens, "Second?node-id=2-3", "Second?node-id=1-2")
	write(t, directory, map[string]string{"starboard.yaml": compsCheckConfig, "docs/screens.yaml": screens})
	service, calls, _ := makeCompsPullService(t, nil)
	factory := func() (compsync.Service, error) { return service, nil }
	code, output, errorOutput := runCompsWithService(directory, factory, "comps", "pull")
	if code != ExitOK || errorOutput != "" || calls.downloads.Load() != 1 || !strings.Contains(output, "pulled 2 Figma comps; reused 0; wrote 2 project files") {
		t.Fatalf("code=%d output=%s errors=%s", code, output, errorOutput)
	}
	code, output, errorOutput = runCompsWithService(directory, factory, "comps", "pull")
	if code != ExitOK || errorOutput != "" || calls.downloads.Load() != 1 || !strings.Contains(output, "pulled 0 Figma comps; reused 2; wrote 0 project files") {
		t.Fatalf("code=%d output=%s errors=%s", code, output, errorOutput)
	}
}

func TestCompsPullShouldReportEmptySelectionInPlainText(t *testing.T) {
	directory := t.TempDir()
	screens := strings.ReplaceAll(compsCheckScreens, `{figma: "https://figma.com/design/KeyA/First?node-id=1-2", file: design/first.png, version: "v1"}`, "design/legacy.png")
	write(t, directory, map[string]string{"starboard.yaml": compsCheckConfig, "docs/screens.yaml": screens})
	code, output, errorOutput := runCompsWithService(directory, func() (compsync.Service, error) {
		t.Fatal("empty selection reached provider")
		return compsync.Service{}, nil
	}, "comps", "pull", "--screen", "plans.first")
	if code != ExitOK || errorOutput != "" || !strings.Contains(output, "no Figma comps selected") {
		t.Fatalf("code=%d output=%s errors=%s", code, output, errorOutput)
	}
}

func TestCompsPullShouldRefuseLoadedSourceDestinationsAndUnreadableParents(t *testing.T) {
	for _, test := range []struct{ name, first, second, source, want string }{
		{"source alias", "design/first.png", "design/second.png", "design/first.png", "aliases loaded source"},
		{"managed parent is file", "blocked/first.png", "design/second.png", "starboard.yaml", "cannot verify Figma comp destinations"},
		{"selected parent is file", "blocked/first.png", "blocked/first.png", "starboard.yaml", "cannot verify comp"},
	} {
		t.Run(test.name, func(t *testing.T) {
			files := project.MemFS{"starboard.yaml": []byte(compsCheckConfig), "docs/screens.yaml": []byte(compsCheckScreens)}
			p, diagnostics, err := project.Load(files)
			if err != nil || hasErrors(diagnostics) {
				t.Fatalf("project=%v diagnostics=%v", err, diagnostics)
			}
			first := p.Registry.Screens["plans.first"].Comp.Figma["phone"]
			first.File = test.first
			p.Registry.Screens["plans.first"].Comp.Figma["phone"] = first
			second := p.Registry.Screens["plans.second"].Comp.Figma["phone"]
			second.File = test.second
			if test.first == test.second {
				second.URL = first.URL
			}
			p.Registry.Screens["plans.second"].Comp.Figma["phone"] = second
			p.Sources = map[string][]byte{test.source: []byte("loaded source")}
			directory := t.TempDir()
			write(t, directory, map[string]string{"blocked": "file, not directory"})
			confined, err := osfs.Open(directory)
			if err != nil {
				t.Fatal(err)
			}
			defer func() { _ = confined.Close() }()
			selected := []compplan.Comp{{Screen: "plans.first", FormFactor: "phone", URL: first.URL, File: first.File, Width: 20, Height: 10}}
			err = validateCompPullDestinations(confined, p, selected)
			if err == nil || !strings.Contains(err.Error(), test.want) || !strings.Contains(err.Error(), "retry") {
				t.Fatalf("destination error=%v", err)
			}
		})
	}
}

func TestCompsPullShouldKeepCommittedFilesWhenOutputWritingFails(t *testing.T) {
	directory := t.TempDir()
	write(t, directory, map[string]string{"starboard.yaml": compsCheckConfig, "docs/screens.yaml": compsCheckScreens})
	service, _, imageBytes := makeCompsPullService(t, nil)
	var errorOutput bytes.Buffer
	code := runWithCompService([]string{"--dir", directory, "comps", "pull", "--json"}, strings.NewReader(""), errWriter{}, &errorOutput, func() (compsync.Service, error) { return service, nil })
	parsed, diagnostics := registry.Parse([]byte(read(t, directory, "docs/screens.yaml")))
	if code != ExitUsage || !strings.Contains(errorOutput.String(), "writing output") || len(diagnostics) != 0 || parsed.Screens["plans.first"].Comp.Figma["phone"].Version != "v2" || !bytes.Equal([]byte(read(t, directory, "design/first.png")), imageBytes) {
		t.Fatalf("code=%d diagnostics=%v errors=%s", code, diagnostics, errorOutput.String())
	}
}

func TestCompsPullShouldRejectFinalSourceSymlinksBeforeProviderConstruction(t *testing.T) {
	for _, format := range []string{"plain", "json"} {
		t.Run(format, func(t *testing.T) {
			directory := t.TempDir()
			write(t, directory, map[string]string{"starboard.yaml": compsCheckConfig, "design/first.png": compsCheckScreens, "docs/unrelated.txt": "preserve me"})
			link := filepath.Join(directory, "docs", "screens.yaml")
			if err := os.Symlink(filepath.Join("..", "design", "first.png"), link); err != nil {
				t.Fatalf("create regression source symlink: %v", err)
			}
			service, calls, _ := makeCompsPullService(t, nil)
			constructions := 0
			arguments := []string{"comps", "pull", "--screen", "plans.first"}
			if format == "json" {
				arguments = append(arguments, "--json")
			}
			code, output, errorOutput := runCompsWithService(directory, func() (compsync.Service, error) { constructions++; return service, nil }, arguments...)
			if code != ExitUsage || constructions != 0 || calls.metadata.Load() != 0 || calls.downloads.Load() != 0 || output != "" || !strings.Contains(errorOutput, "aliases loaded source") || !strings.Contains(errorOutput, "retry") {
				t.Errorf("code=%d constructions=%d requests=%d downloads=%d output=%s errors=%s", code, constructions, calls.metadata.Load(), calls.downloads.Load(), output, errorOutput)
			}
			if read(t, directory, "docs/screens.yaml") != compsCheckScreens || read(t, directory, "design/first.png") != compsCheckScreens {
				t.Error("loaded registry bytes were destroyed through the source symlink")
			}
			if read(t, directory, "docs/unrelated.txt") != "preserve me" {
				t.Error("unrelated source changed")
			}
			info, err := os.Lstat(link)
			if err != nil || info.Mode()&os.ModeSymlink == 0 {
				t.Fatalf("source link changed: info=%v error=%v", info, err)
			}
		})
	}
}

func TestCompsPullShouldPreserveUnrelatedFinalSymlinkTargets(t *testing.T) {
	for _, location := range []string{"source", "output"} {
		t.Run(location, func(t *testing.T) {
			directory := t.TempDir()
			if location == "source" {
				write(t, directory, map[string]string{"starboard.yaml": compsCheckConfig, "reference/registry.yaml": compsCheckScreens, "docs/unrelated.txt": "preserve me"})
				if err := os.Symlink(filepath.Join("..", "reference", "registry.yaml"), filepath.Join(directory, "docs", "screens.yaml")); err != nil {
					t.Fatalf("create unrelated source symlink: %v", err)
				}
			} else {
				write(t, directory, map[string]string{"starboard.yaml": compsCheckConfig, "docs/screens.yaml": compsCheckScreens, "design/original.png": "designer bytes"})
				if err := os.Symlink("original.png", filepath.Join(directory, "design", "first.png")); err != nil {
					t.Fatalf("create unrelated output symlink: %v", err)
				}
			}
			service, calls, imageBytes := makeCompsPullService(t, nil)
			code, _, errorOutput := runCompsWithService(directory, func() (compsync.Service, error) { return service, nil }, "comps", "pull", "--screen", "plans.first", "--json")
			if code != ExitOK || errorOutput != "" || calls.downloads.Load() != 1 || !bytes.Equal([]byte(read(t, directory, "design/first.png")), imageBytes) {
				t.Fatalf("code=%d downloads=%d errors=%s", code, calls.downloads.Load(), errorOutput)
			}
			if location == "source" && read(t, directory, "reference/registry.yaml") != compsCheckScreens {
				t.Error("unrelated source target was overwritten")
			}
			if location == "output" && read(t, directory, "design/original.png") != "designer bytes" {
				t.Error("unrelated output target was overwritten")
			}
			parsed, diagnostics := registry.Parse([]byte(read(t, directory, "docs/screens.yaml")))
			if len(diagnostics) != 0 || parsed.Screens["plans.first"].Comp.Figma["phone"].Version != "v2" {
				t.Fatalf("registry versions not recorded: diagnostics=%v", diagnostics)
			}
		})
	}
}

func TestCompPullPreflightShouldRetainReadableIdentityFailureCauses(t *testing.T) {
	files := project.MemFS{"starboard.yaml": []byte(compsCheckConfig), "docs/screens.yaml": []byte(compsCheckScreens)}
	p, diagnostics, err := project.Load(files)
	if err != nil || hasErrors(diagnostics) {
		t.Fatalf("load=%v diagnostics=%v", err, diagnostics)
	}
	p.Sources = map[string][]byte{"loop.yaml": []byte("loaded before the source link changed")}
	directory := t.TempDir()
	write(t, directory, map[string]string{"design/first.png": "original PNG"})
	if err := os.Symlink("loop.yaml", filepath.Join(directory, "loop.yaml")); err != nil {
		t.Fatalf("create metadata failure fixture: %v", err)
	}
	confined, err := osfs.Open(directory)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = confined.Close() }()
	_, original := confined.SameFile("design/first.png", "loop.yaml")
	var originalPathError *fs.PathError
	if !errors.As(original, &originalPathError) {
		t.Fatalf("fixture did not produce original metadata cause: %v", original)
	}
	selected, err := selectFigmaComps(p, []string{"plans.first"})
	if err != nil {
		t.Fatal(err)
	}
	err = validateCompPullDestinations(confined, p, selected)
	if !errors.Is(err, originalPathError.Err) || !strings.Contains(err.Error(), "loop.yaml") || !strings.Contains(err.Error(), "retry") {
		t.Fatalf("original readable identity cause lost: %v", err)
	}
	if read(t, directory, "design/first.png") != "original PNG" {
		t.Error("failed preflight wrote the PNG")
	}
}

func TestCompsPullShouldProtectPenpotManagedDestinationsBeforeProviderConstruction(t *testing.T) {
	for _, testCase := range []struct {
		name, penpotFile, want string
		alias                  bool
	}{
		{name: "same path", penpotFile: "design/first.png", want: "Penpot"},
		{name: "directory alias", penpotFile: "alias/first.png", want: "Penpot", alias: true},
		{name: "unreadable parent", penpotFile: "blocked/first.png", want: "verify"},
		{name: "independent path", penpotFile: "design/second.png"},
	} {
		t.Run(testCase.name, func(t *testing.T) {
			directory := t.TempDir()
			screens := strings.Replace(compsCheckScreens, `{figma: "https://figma.com/design/KeyA/Second?node-id=2-3", file: design/second.png}`,
				`{penpot: "`+penpotBoardURL+`", file: `+testCase.penpotFile+`, version: "123"}`, 1)
			write(t, directory, map[string]string{"starboard.yaml": compsCheckConfig, "docs/screens.yaml": screens, "design/first.png": "first original image", "design/second.png": "Penpot original image", "blocked": "not a directory"})
			if testCase.alias {
				createCaptureDirectoryAlias(t, filepath.Join(directory, "alias"), filepath.Join(directory, "design"))
			}
			service, calls, _ := makeCompsPullService(t, nil)
			constructions := 0
			code, _, errorOutput := runCompsWithService(directory, func() (compsync.Service, error) {
				constructions++
				return service, nil
			}, "comps", "pull", "--screen", "plans.first")
			if testCase.want == "" {
				if code != ExitOK || constructions != 1 || read(t, directory, "design/second.png") != "Penpot original image" {
					t.Fatalf("independent comp failed: code=%d constructions=%d errors=%s", code, constructions, errorOutput)
				}
				return
			}
			if code != ExitUsage || constructions != 0 || calls.metadata.Load() != 0 || !strings.Contains(errorOutput, testCase.want) || !strings.Contains(errorOutput, "retry") || read(t, directory, "design/first.png") != "first original image" || read(t, directory, "docs/screens.yaml") != screens {
				t.Fatalf("conflict reached write/provider: code=%d constructions=%d errors=%s", code, constructions, errorOutput)
			}
		})
	}
}
