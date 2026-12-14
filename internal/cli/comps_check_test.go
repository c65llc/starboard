// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package cli

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/c65llc/starboard/internal/compsync"
	"github.com/c65llc/starboard/internal/figmaclient"
	"github.com/c65llc/starboard/internal/osfs/figmacomps"
)

const compsCheckConfig = `version: 1
content: docs
areas: [plans]
formFactors:
  phone: {width: 20, height: 10}
`
const compsCheckScreens = `screens:
  plans.first:
    title: First
    area: plans
    presentation: root
    comp:
      phone: {figma: "https://figma.com/design/KeyA/First?node-id=1-2", file: design/first.png, version: "v1"}
  plans.second:
    title: Second
    area: plans
    presentation: sheet
    comp:
      phone: {figma: "https://figma.com/design/KeyA/Second?node-id=2-3", file: design/second.png}
`

type compsTransport func(*http.Request) (*http.Response, error)

func (transport compsTransport) RoundTrip(request *http.Request) (*http.Response, error) {
	return transport(request)
}

type forbiddenCompDownload struct{ t *testing.T }

func (download forbiddenCompDownload) Download(context.Context, figmaclient.RenderedImage) ([]byte, error) {
	download.t.Fatal("metadata check downloaded an image")
	return nil, nil
}

func makeCompsCheckService(t *testing.T, version string, status int) (compsync.Service, *atomic.Int32) {
	t.Helper()
	calls := new(atomic.Int32)
	server := httptest.NewTLSServer(http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		calls.Add(1)
		if request.URL.Path != "/v1/files/KeyA/meta" {
			t.Errorf("metadata check requested %s", request.URL.Path)
			writer.WriteHeader(500)
			return
		}
		if status != 200 {
			writer.Header().Set("Retry-After", "7")
			writer.WriteHeader(status)
			_, _ = fmt.Fprint(writer, "fixture-credential")
			return
		}
		_, _ = fmt.Fprintf(writer, `{"file":{"version":%q}}`, version)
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
	provider, err := figmacomps.NewWith(api, forbiddenCompDownload{t})
	if err != nil {
		t.Fatal(err)
	}
	return compsync.Service{Versions: provider, Frames: provider, Images: provider}, calls
}

func runCompsWithService(directory string, factory func() (compsync.Service, error), arguments ...string) (int, string, string) {
	var output, errors bytes.Buffer
	args := append([]string{"--dir", directory}, arguments...)
	code := runWithCompService(args, strings.NewReader(""), &output, &errors, factory)
	return code, output.String(), errors.String()
}

func TestCompsCheckShouldBatchMetadataAndReportStaleTargetsWithoutLocalImages(t *testing.T) {
	directory := t.TempDir()
	cache := "malformed cache must remain unread and unchanged"
	write(t, directory, map[string]string{"starboard.yaml": compsCheckConfig, "docs/screens.yaml": compsCheckScreens, ".starboard/figma-comps.json": cache})
	service, calls := makeCompsCheckService(t, "v2", 200)
	factories := 0
	code, output, errors := runCompsWithService(directory, func() (compsync.Service, error) { factories++; return service, nil }, "comps", "check", "--json")
	if code != ExitFindings || errors != "" || calls.Load() != 1 || factories != 1 {
		t.Fatalf("code=%d metadata=%d factories=%d output=%s errors=%s", code, calls.Load(), factories, output, errors)
	}
	var report struct {
		Stale []struct{ Screen, FormFactor, File, RecordedVersion, CurrentVersion string }
	}
	if err := json.Unmarshal([]byte(output), &report); err != nil {
		t.Fatal(err)
	}
	if len(report.Stale) != 2 || report.Stale[0].Screen != "plans.first" || report.Stale[0].RecordedVersion != "v1" || report.Stale[1].RecordedVersion != "" || report.Stale[1].CurrentVersion != "v2" {
		t.Fatalf("report=%+v", report)
	}
	if strings.Contains(output, "figma.com") || strings.Contains(output, "fixture-credential") {
		t.Fatal("report disclosed a source URL or credential")
	}
	if read(t, directory, "docs/screens.yaml") != compsCheckScreens || read(t, directory, ".starboard/figma-comps.json") != cache {
		t.Fatal("metadata check wrote source or cache")
	}
}

func TestCompsCheckShouldValidateSelectorsAndEmptySelectionsBeforeProviderConstruction(t *testing.T) {
	directory := t.TempDir()
	write(t, directory, map[string]string{"starboard.yaml": compsCheckConfig, "docs/screens.yaml": strings.ReplaceAll(compsCheckScreens, `{figma: "https://figma.com/design/KeyA/First?node-id=1-2", file: design/first.png, version: "v1"}`, "design/legacy.png")})
	factory := func() (compsync.Service, error) {
		t.Fatal("provider constructed before empty/invalid selection was handled")
		return compsync.Service{}, nil
	}
	code, output, errors := runCompsWithService(directory, factory, "comps", "check", "--screen", "plans.first")
	if code != ExitOK || !strings.Contains(output, "no Figma comps") || errors != "" {
		t.Fatalf("empty code=%d output=%s errors=%s", code, output, errors)
	}
	code, _, errors = runCompsWithService(directory, factory, "comps", "check", "--screen", "plans.unknown")
	if code != ExitUsage || !strings.Contains(errors, "plans.unknown") {
		t.Fatalf("unknown code=%d errors=%s", code, errors)
	}
}

func TestCompsCheckShouldDeduplicateSelectorsAndReportCurrentVersions(t *testing.T) {
	directory := t.TempDir()
	write(t, directory, map[string]string{"starboard.yaml": compsCheckConfig, "docs/screens.yaml": compsCheckScreens})
	service, calls := makeCompsCheckService(t, "v1", 200)
	code, output, errors := runCompsWithService(directory, func() (compsync.Service, error) { return service, nil }, "comps", "check", "--screen", "plans.first", "--screen", "plans.first")
	if code != ExitOK || calls.Load() != 1 || errors != "" || !strings.Contains(output, "current") {
		t.Fatalf("current code=%d calls=%d output=%s errors=%s", code, calls.Load(), output, errors)
	}
}

func TestCompsCheckShouldRequireTokenOnlyAfterValidNonemptyPreflight(t *testing.T) {
	t.Setenv("FIGMA_TOKEN", "")
	directory := t.TempDir()
	write(t, directory, map[string]string{"starboard.yaml": compsCheckConfig, "docs/screens.yaml": compsCheckScreens})
	code, _, errors := run("--dir", directory, "comps", "check")
	if code != ExitUsage || !strings.Contains(errors, "FIGMA_TOKEN") || !strings.Contains(errors, "retry") {
		t.Fatalf("missing token code=%d errors=%s", code, errors)
	}
	invalid := strings.Replace(compsCheckScreens, "https://figma.com/design/KeyA/First?node-id=1-2", "https://example.com/not-figma", 1)
	write(t, directory, map[string]string{"docs/screens.yaml": invalid})
	code, _, errors = runCompsWithService(directory, func() (compsync.Service, error) {
		t.Fatal("invalid source reached provider")
		return compsync.Service{}, nil
	}, "comps", "check")
	if code != ExitUsage || !strings.Contains(errors, "frame URL") {
		t.Fatalf("invalid source code=%d errors=%s", code, errors)
	}
}

func TestCompsCheckShouldRejectMalformedProjectsAndArgumentsBeforeTheProvider(t *testing.T) {
	for _, test := range []struct {
		name, config, screens string
		args                  []string
		want                  int
	}{
		{name: "invalid config", config: "[", screens: compsCheckScreens, want: ExitFindings},
		{name: "invalid dimensions", config: strings.Replace(compsCheckConfig, "width: 20", "width: 0", 1), screens: compsCheckScreens, want: ExitFindings},
		{name: "invalid path", config: compsCheckConfig, screens: strings.Replace(compsCheckScreens, "design/first.png", "../escape.png", 1), want: ExitFindings},
		{name: "unknown form factor", config: compsCheckConfig, screens: strings.ReplaceAll(compsCheckScreens, "      phone:", "      undefined:"), want: ExitUsage},
		{name: "positional argument", config: compsCheckConfig, screens: compsCheckScreens, args: []string{"plans.first"}, want: ExitUsage},
	} {
		t.Run(test.name, func(t *testing.T) {
			directory := t.TempDir()
			write(t, directory, map[string]string{"starboard.yaml": test.config, "docs/screens.yaml": test.screens})
			arguments := append([]string{"comps", "check"}, test.args...)
			code, _, errorOutput := runCompsWithService(directory, func() (compsync.Service, error) {
				t.Fatal("invalid input constructed the provider")
				return compsync.Service{}, nil
			}, arguments...)
			if code != test.want || errorOutput == "" {
				t.Fatalf("code=%d errors=%s", code, errorOutput)
			}
		})
	}
	directory := t.TempDir()
	code, _, errorOutput := runCompsWithService(directory, func() (compsync.Service, error) {
		t.Fatal("missing project constructed provider")
		return compsync.Service{}, nil
	}, "comps", "check")
	if code != ExitUsage || !strings.Contains(errorOutput, "starboard.yaml") {
		t.Fatalf("missing project code=%d errors=%s", code, errorOutput)
	}
}

func TestCompsCheckShouldReportProviderFailuresWithoutResponseCredentials(t *testing.T) {
	for _, status := range []int{401, 429} {
		t.Run(fmt.Sprint(status), func(t *testing.T) {
			directory := t.TempDir()
			write(t, directory, map[string]string{"starboard.yaml": compsCheckConfig, "docs/screens.yaml": compsCheckScreens})
			service, calls := makeCompsCheckService(t, "", status)
			code, output, errorOutput := runCompsWithService(directory, func() (compsync.Service, error) { return service, nil }, "comps", "check")
			if code != ExitUsage || output != "" || calls.Load() != 1 || !strings.Contains(errorOutput, "retry") || strings.Contains(errorOutput, "fixture-credential") {
				t.Fatalf("code=%d output=%s errors=%s", code, output, errorOutput)
			}
			if status == 429 && !strings.Contains(errorOutput, "7") {
				t.Fatalf("RetryAfter missing: %s", errorOutput)
			}
			if read(t, directory, "docs/screens.yaml") != compsCheckScreens {
				t.Fatal("failed provider changed registry")
			}
		})
	}
}

func TestCompsCheckShouldReportUnpulledVersionsAndEmptyJSONArrays(t *testing.T) {
	directory := t.TempDir()
	write(t, directory, map[string]string{"starboard.yaml": compsCheckConfig, "docs/screens.yaml": compsCheckScreens})
	service, _ := makeCompsCheckService(t, "v2", 200)
	code, output, errorOutput := runCompsWithService(directory, func() (compsync.Service, error) { return service, nil }, "comps", "check", "--screen", "plans.second")
	if code != ExitFindings || errorOutput != "" || !strings.Contains(output, "unpulled") {
		t.Fatalf("unpulled code=%d output=%s errors=%s", code, output, errorOutput)
	}
	service, _ = makeCompsCheckService(t, "v1", 200)
	code, output, errorOutput = runCompsWithService(directory, func() (compsync.Service, error) { return service, nil }, "comps", "check", "--screen", "plans.first", "--json")
	if code != ExitOK || errorOutput != "" || !strings.Contains(output, `"stale":[]`) {
		t.Fatalf("current JSON code=%d output=%s errors=%s", code, output, errorOutput)
	}
	legacy := strings.ReplaceAll(compsCheckScreens, `{figma: "https://figma.com/design/KeyA/First?node-id=1-2", file: design/first.png, version: "v1"}`, "design/legacy.png")
	write(t, directory, map[string]string{"docs/screens.yaml": legacy})
	code, output, errorOutput = runCompsWithService(directory, func() (compsync.Service, error) {
		t.Fatal("empty JSON constructed provider")
		return compsync.Service{}, nil
	}, "comps", "check", "--screen", "plans.first", "--json")
	if code != ExitOK || errorOutput != "" || !strings.Contains(output, `"checked":0`) {
		t.Fatalf("empty JSON code=%d output=%s errors=%s", code, output, errorOutput)
	}
}

func TestCompsCheckShouldKeepOutputErrorsAndDefaultServiceComposition(t *testing.T) {
	directory := t.TempDir()
	write(t, directory, map[string]string{"starboard.yaml": compsCheckConfig, "docs/screens.yaml": compsCheckScreens})
	service, _ := makeCompsCheckService(t, "v1", 200)
	var errorOutput bytes.Buffer
	code := runWithCompService([]string{"--dir", directory, "comps", "check", "--screen", "plans.first", "--json"}, strings.NewReader(""), errWriter{}, &errorOutput, func() (compsync.Service, error) { return service, nil })
	if code != ExitUsage || !strings.Contains(errorOutput.String(), "writing output") {
		t.Fatalf("output failure code=%d errors=%s", code, errorOutput.String())
	}
	t.Setenv("FIGMA_TOKEN", "fixture-credential")
	invocation := invocation{}
	defaults, err := invocation.compService()
	if err != nil || defaults.Versions == nil || defaults.Frames == nil || defaults.Images == nil || defaults.Reuse != nil {
		t.Fatalf("default provider composition=%v error=%v", defaults, err)
	}
	cause := errors.New("fixture factory unavailable")
	code, _, output := runCompsWithService(directory, func() (compsync.Service, error) { return compsync.Service{}, cause }, "comps", "check")
	if code != ExitUsage || !strings.Contains(output, cause.Error()) {
		t.Fatalf("factory failure code=%d errors=%s", code, output)
	}
}
