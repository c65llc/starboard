// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package cli

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"image/color"
	imagepng "image/png"
	"io/fs"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/c65llc/starboard/internal/compsync"
	"github.com/c65llc/starboard/internal/figmaclient"
	"github.com/c65llc/starboard/internal/osfs/figmacomps"
	"github.com/c65llc/starboard/internal/project"
	"github.com/c65llc/starboard/internal/registry"
)

type pullCallCounts struct{ metadata, geometry, images, downloads atomic.Int32 }
type compFixtureDownload struct {
	calls *pullCallCounts
	data  []byte
}

func (download compFixtureDownload) Download(context.Context, figmaclient.RenderedImage) ([]byte, error) {
	download.calls.downloads.Add(1)
	return bytes.Clone(download.data), nil
}

func makeCompsPullService(t *testing.T, beforeImages func()) (compsync.Service, *pullCallCounts, []byte) {
	t.Helper()
	calls := new(pullCallCounts)
	picture := image.NewNRGBA(image.Rect(0, 0, 20, 10))
	for y := range 10 {
		for x := range 20 {
			picture.SetNRGBA(x, y, color.NRGBA{B: 200, A: 255})
		}
	}
	var imageBytes bytes.Buffer
	if err := imagepng.Encode(&imageBytes, picture); err != nil {
		t.Fatal(err)
	}
	server := httptest.NewTLSServer(http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		switch request.URL.Path {
		case "/v1/files/KeyA/meta":
			calls.metadata.Add(1)
			_, _ = fmt.Fprint(writer, `{"file":{"version":"v2"}}`)
		case "/v1/files/KeyA/nodes":
			calls.geometry.Add(1)
			if request.URL.Query().Get("version") != "v2" {
				t.Error("geometry version not pinned")
			}
			nodes := map[string]any{}
			for _, id := range strings.Split(request.URL.Query().Get("ids"), ",") {
				nodes[id] = map[string]any{"document": map[string]any{"id": id, "absoluteBoundingBox": map[string]int{"width": 10, "height": 5}}}
			}
			_ = json.NewEncoder(writer).Encode(map[string]any{"nodes": nodes})
		case "/v1/images/KeyA":
			calls.images.Add(1)
			if request.URL.Query().Get("version") != "v2" || request.URL.Query().Get("scale") != "2" {
				t.Errorf("image query=%v", request.URL.Query())
			}
			if beforeImages != nil {
				beforeImages()
			}
			images := map[string]string{}
			for _, id := range strings.Split(request.URL.Query().Get("ids"), ",") {
				images[id] = "https://images.example/" + id + "?signature=private-reference"
			}
			_ = json.NewEncoder(writer).Encode(map[string]any{"images": images})
		default:
			t.Errorf("unexpected request %s", request.URL.Path)
			writer.WriteHeader(500)
		}
	}))
	t.Cleanup(server.Close)
	address, err := url.Parse(server.URL)
	if err != nil {
		t.Fatal(err)
	}
	api, err := figmaclient.New("fixture-credential", compsTransport(func(request *http.Request) (*http.Response, error) {
		if request.URL.Scheme != "https" || request.URL.Host != "api.figma.com" || request.Header.Get("X-Figma-Token") != "fixture-credential" {
			t.Error("wrong authenticated API origin/header")
		}
		forwarded := request.Clone(request.Context())
		destination := *request.URL
		destination.Host = address.Host
		forwarded.URL = &destination
		return server.Client().Transport.RoundTrip(forwarded)
	}))
	if err != nil {
		t.Fatal(err)
	}
	provider, err := figmacomps.NewWith(api, compFixtureDownload{calls, imageBytes.Bytes()})
	if err != nil {
		t.Fatal(err)
	}
	return compsync.Service{Versions: provider, Frames: provider, Images: provider}, calls, imageBytes.Bytes()
}

type compPullWriteFixture struct {
	project.MemFS
	failName string
	cause    error
}

func (files *compPullWriteFixture) WriteFile(name string, data []byte) error {
	if name == files.failName {
		return files.cause
	}
	return files.MemFS.WriteFile(name, data)
}

func runCompPullController(t *testing.T, files compPullFilesystem, factory func() (compsync.Service, error), jsonOptions ...bool) (int, string, string) {
	t.Helper()
	p, diagnostics, err := project.Load(files)
	if err != nil || hasErrors(diagnostics) {
		t.Fatalf("fixture project error=%v diagnostics=%v", err, diagnostics)
	}
	comps, err := selectFigmaComps(p, nil)
	if err != nil {
		t.Fatal(err)
	}
	var output, errorOutput bytes.Buffer
	asJSON := true
	if len(jsonOptions) > 0 {
		asJSON = jsonOptions[0]
	}
	command := &invocation{cmd: Command{Name: "comps pull"}, stdout: &output, stderr: &errorOutput, bools: map[string]*bool{"json": &asJSON}, makeCompsService: factory}
	code := command.executeCompPull(context.Background(), files, p, comps)
	return code, output.String(), errorOutput.String()
}

func TestCompsPullShouldReportExactPartialPrimaryWritesAndPreserveVersions(t *testing.T) {
	for _, failName := range []string{"design/first.png", "design/second.png", "docs/screens.yaml"} {
		t.Run(failName, func(t *testing.T) {
			cause := errors.New("fixture atomic write unavailable")
			files := &compPullWriteFixture{MemFS: project.MemFS{"starboard.yaml": []byte(compsCheckConfig), "docs/screens.yaml": []byte(compsCheckScreens)}, failName: failName, cause: cause}
			service, _, imageBytes := makeCompsPullService(t, nil)
			code, output, errorOutput := runCompPullController(t, files, func() (compsync.Service, error) { return service, nil })
			var report struct {
				Written []string
				Pulled  int
			}
			if err := json.Unmarshal([]byte(output), &report); err != nil {
				t.Fatal(err)
			}
			wanted := map[string]int{"design/first.png": 0, "design/second.png": 1, "docs/screens.yaml": 2}[failName]
			if code != ExitUsage || len(report.Written) != wanted || report.Pulled != 0 || !strings.Contains(errorOutput, cause.Error()) || string(files.MemFS["docs/screens.yaml"]) != compsCheckScreens {
				t.Fatalf("partial code=%d output=%s errors=%s", code, output, errorOutput)
			}
			for _, name := range report.Written {
				if !bytes.Equal(files.MemFS[name], imageBytes) {
					t.Fatalf("reported file not committed: %s", name)
				}
			}
			if _, err := fs.Stat(files, ".starboard/figma-comps.json"); !errors.Is(err, fs.ErrNotExist) {
				t.Fatalf("cache written after partial failure: %v", err)
			}
		})
	}
}

func TestCompsPullShouldKeepSuccessfulPrimaryWritesWhenCacheRecordingFails(t *testing.T) {
	cause := errors.New("fixture cache storage unavailable")
	files := &compPullWriteFixture{MemFS: project.MemFS{"starboard.yaml": []byte(compsCheckConfig), "docs/screens.yaml": []byte(compsCheckScreens)}, failName: ".starboard/figma-comps.json", cause: cause}
	service, _, imageBytes := makeCompsPullService(t, nil)
	code, output, errorOutput := runCompPullController(t, files, func() (compsync.Service, error) { return service, nil })
	var report struct {
		Written  []string
		Warnings []string
	}
	if err := json.Unmarshal([]byte(output), &report); err != nil {
		t.Fatal(err)
	}
	if code != ExitOK || len(report.Written) != 3 || len(report.Warnings) != 1 || !strings.Contains(errorOutput, cause.Error()) || !strings.Contains(report.Warnings[0], cause.Error()) {
		t.Fatalf("cache failure code=%d output=%s errors=%s", code, output, errorOutput)
	}
	parsed, diagnostics := registry.Parse(files.MemFS["docs/screens.yaml"])
	if len(diagnostics) != 0 || parsed.Screens["plans.first"].Comp.Figma["phone"].Version != "v2" || !bytes.Equal(files.MemFS["design/first.png"], imageBytes) {
		t.Fatal("cache failure undid primary writes")
	}
}

func TestCompsPullShouldRejectCancelledSnapshotBeforeConstructingProvider(t *testing.T) {
	files := project.MemFS{"starboard.yaml": []byte(compsCheckConfig), "docs/screens.yaml": []byte(compsCheckScreens)}
	p, diagnostics, err := project.Load(files)
	if err != nil || hasErrors(diagnostics) {
		t.Fatalf("project=%v diagnostics=%v", err, diagnostics)
	}
	comps, err := selectFigmaComps(p, nil)
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	var output, errorOutput bytes.Buffer
	asJSON := true
	command := &invocation{cmd: Command{Name: "comps pull"}, stdout: &output, stderr: &errorOutput, bools: map[string]*bool{"json": &asJSON}, makeCompsService: func() (compsync.Service, error) {
		t.Fatal("cancelled snapshot constructed provider")
		return compsync.Service{}, nil
	}}
	code := command.executeCompPull(ctx, files, p, comps)
	var report compPullReport
	if err := json.Unmarshal(output.Bytes(), &report); err != nil {
		t.Fatal(err)
	}
	if code != ExitUsage || len(report.Written) != 0 || !strings.Contains(errorOutput.String(), "context canceled") || string(files["docs/screens.yaml"]) != compsCheckScreens {
		t.Fatalf("code=%d output=%s errors=%s", code, output.String(), errorOutput.String())
	}
}

func TestCompsPullControllerShouldReportProviderConstructionAndRateLimitFailures(t *testing.T) {
	for _, name := range []string{"construction", "rate limit"} {
		t.Run(name, func(t *testing.T) {
			files := project.MemFS{"starboard.yaml": []byte(compsCheckConfig), "docs/screens.yaml": []byte(compsCheckScreens)}
			factory := func() (compsync.Service, error) {
				return compsync.Service{}, errors.New("fixture provider unavailable; check FIGMA_TOKEN and retry")
			}
			if name == "rate limit" {
				service, _ := makeCompsCheckService(t, "", 429)
				factory = func() (compsync.Service, error) { return service, nil }
			}
			code, output, errorOutput := runCompPullController(t, files, factory)
			var report compPullReport
			if err := json.Unmarshal([]byte(output), &report); err != nil {
				t.Fatal(err)
			}
			if code != ExitUsage || len(report.Written) != 0 || report.Pulled != 0 || !strings.Contains(errorOutput, "retry") || strings.Contains(errorOutput, "fixture-credential") || string(files["docs/screens.yaml"]) != compsCheckScreens {
				t.Fatalf("code=%d output=%s errors=%s", code, output, errorOutput)
			}
			if name == "rate limit" && !strings.Contains(errorOutput, "7s") {
				t.Fatalf("missing Retry-After: %s", errorOutput)
			}
		})
	}
}

func TestCompsPullControllerShouldReuseCommittedPNGsAndReportPlainStatus(t *testing.T) {
	files := project.MemFS{"starboard.yaml": []byte(compsCheckConfig), "docs/screens.yaml": []byte(compsCheckScreens)}
	service, calls, _ := makeCompsPullService(t, nil)
	factory := func() (compsync.Service, error) { return service, nil }
	code, output, errorOutput := runCompPullController(t, files, factory, false)
	if code != ExitOK || errorOutput != "" || !strings.Contains(output, "pulled 2 Figma comps; reused 0; wrote 3 project files") {
		t.Fatalf("code=%d output=%s errors=%s", code, output, errorOutput)
	}
	code, output, errorOutput = runCompPullController(t, files, factory, false)
	if code != ExitOK || errorOutput != "" || calls.metadata.Load() != 2 || calls.images.Load() != 1 || !strings.Contains(output, "pulled 0 Figma comps; reused 2; wrote 0 project files") {
		t.Fatalf("code=%d output=%s errors=%s", code, output, errorOutput)
	}
}

func TestCompsPullControllerShouldHandleEmptySelectionWithoutConstructingProvider(t *testing.T) {
	screens := strings.ReplaceAll(compsCheckScreens, `{figma: "https://figma.com/design/KeyA/First?node-id=1-2", file: design/first.png, version: "v1"}`, "design/first.png")
	screens = strings.ReplaceAll(screens, `{figma: "https://figma.com/design/KeyA/Second?node-id=2-3", file: design/second.png}`, "design/second.png")
	files := project.MemFS{"starboard.yaml": []byte(compsCheckConfig), "docs/screens.yaml": []byte(screens)}
	code, output, errorOutput := runCompPullController(t, files, func() (compsync.Service, error) {
		t.Fatal("empty selection constructed provider")
		return compsync.Service{}, nil
	}, false)
	if code != ExitOK || errorOutput != "" || !strings.Contains(output, "no Figma comps selected") || len(files) != 2 {
		t.Fatalf("code=%d output=%s errors=%s", code, output, errorOutput)
	}
}

func TestCompsPullControllerShouldWarnAndFetchWhenDerivedCacheIsMalformed(t *testing.T) {
	files := project.MemFS{"starboard.yaml": []byte(compsCheckConfig), "docs/screens.yaml": []byte(compsCheckScreens)}
	service, calls, _ := makeCompsPullService(t, nil)
	factory := func() (compsync.Service, error) { return service, nil }
	code, _, errorOutput := runCompPullController(t, files, factory)
	if code != ExitOK || errorOutput != "" {
		t.Fatalf("initial code=%d errors=%s", code, errorOutput)
	}
	source := bytes.Clone(files["docs/screens.yaml"])
	files[".starboard/figma-comps.json"] = []byte("{")
	code, output, errorOutput := runCompPullController(t, files, factory)
	var report compPullReport
	if err := json.Unmarshal([]byte(output), &report); err != nil {
		t.Fatal(err)
	}
	if code != ExitOK || len(report.Written) != 0 || report.Pulled != 2 || len(report.Warnings) != 3 || calls.downloads.Load() != 4 || !strings.Contains(errorOutput, "warning:") || string(files[".starboard/figma-comps.json"]) != "{" || !bytes.Equal(source, files["docs/screens.yaml"]) {
		t.Fatalf("code=%d output=%s errors=%s", code, output, errorOutput)
	}
}
