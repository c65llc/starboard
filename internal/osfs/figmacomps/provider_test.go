// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package figmacomps_test

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"image"
	"image/png"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/c65llc/starboard/internal/compplan"
	"github.com/c65llc/starboard/internal/compsync"
	"github.com/c65llc/starboard/internal/figmaclient"
	"github.com/c65llc/starboard/internal/osfs/figmacomps"
)

const fixtureCredential = "fixture-value"
const firstFrame = "https://figma.com/design/KeyA/First?node-id=1-2"
const secondFrame = "https://figma.com/design/KeyA/Second?node-id=2-3"

type transportFunc func(*http.Request) (*http.Response, error)

func (transport transportFunc) RoundTrip(request *http.Request) (*http.Response, error) {
	return transport(request)
}

type downloaderFunc func(context.Context, figmaclient.RenderedImage) ([]byte, error)

func (download downloaderFunc) Download(ctx context.Context, reference figmaclient.RenderedImage) ([]byte, error) {
	return download(ctx, reference)
}

func makeAPI(t *testing.T, handler http.HandlerFunc) *figmaclient.Client {
	t.Helper()
	server := httptest.NewTLSServer(handler)
	t.Cleanup(server.Close)
	address, err := url.Parse(server.URL)
	if err != nil {
		t.Fatal(err)
	}
	client, err := figmaclient.New(fixtureCredential, transportFunc(func(request *http.Request) (*http.Response, error) {
		if request.URL.Host != "api.figma.com" || request.URL.Scheme != "https" || request.Header.Get("X-Figma-Token") != fixtureCredential {
			t.Fatal("wrong authenticated API origin/header")
		}
		cloned := request.Clone(request.Context())
		destination := *request.URL
		destination.Host = address.Host
		cloned.URL = &destination
		return server.Client().Transport.RoundTrip(cloned)
	}))
	if err != nil {
		t.Fatal(err)
	}
	return client
}

func makePNG(t *testing.T, width, height int) []byte {
	t.Helper()
	var buffer bytes.Buffer
	if err := png.Encode(&buffer, image.NewNRGBA(image.Rect(0, 0, width, height))); err != nil {
		t.Fatal(err)
	}
	return buffer.Bytes()
}

func TestProviderShouldBatchAndStageDecodedPNGsThroughTheApplication(t *testing.T) {
	calls := map[string]int{}
	api := makeAPI(t, func(writer http.ResponseWriter, request *http.Request) {
		calls[request.URL.Path]++
		switch request.URL.Path {
		case "/v1/files/KeyA/meta":
			_, _ = fmt.Fprint(writer, `{"file":{"version":"v2"}}`)
		case "/v1/files/KeyA/nodes":
			if request.URL.Query().Get("ids") != "1:2,2:3" || request.URL.Query().Get("version") != "v2" {
				t.Fatal("geometry batch not pinned")
			}
			_, _ = fmt.Fprint(writer, `{"nodes":{"1:2":{"document":{"id":"1:2","absoluteBoundingBox":{"width":100,"height":50}}},"2:3":{"document":{"id":"2:3","absoluteBoundingBox":{"width":100,"height":50}}}}}`)
		case "/v1/images/KeyA":
			if request.URL.Query().Get("ids") != "1:2,2:3" || request.URL.Query().Get("version") != "v2" || request.URL.Query().Get("scale") != "2" {
				t.Fatal("image batch not pinned")
			}
			_, _ = fmt.Fprint(writer, `{"images":{"1:2":"https://images.example/a?signature=private-reference","2:3":"https://images.example/b?signature=private-reference"}}`)
		default:
			t.Fatalf("unexpected path %s", request.URL.Path)
		}
	})
	imageBytes := makePNG(t, 200, 100)
	downloads := 0
	provider, err := figmacomps.NewWith(api, downloaderFunc(func(_ context.Context, reference figmaclient.RenderedImage) ([]byte, error) {
		downloads++
		if strings.Contains(fmt.Sprintf("%v %#v", reference, reference), "private-reference") {
			t.Fatal("reference leaked")
		}
		return imageBytes, nil
	}))
	if err != nil {
		t.Fatal(err)
	}
	service := compsync.Service{Versions: provider, Frames: provider, Images: provider}
	result, err := service.Pull(context.Background(), []compplan.Comp{{Screen: "plans.first", FormFactor: "phone", URL: firstFrame, File: "docs/first.png", Width: 200, Height: 100}, {Screen: "plans.second", FormFactor: "phone", URL: secondFrame, File: "docs/second.png", Width: 200, Height: 100}})
	if err != nil || len(result.Changes) != 2 || downloads != 2 || calls["/v1/files/KeyA/meta"] != 1 || calls["/v1/files/KeyA/nodes"] != 1 || calls["/v1/images/KeyA"] != 1 {
		t.Fatalf("changes=%d downloads=%d calls=%v error=%v", len(result.Changes), downloads, calls, err)
	}
	if !bytes.Equal(result.Changes[0].PNG, imageBytes) || result.Changes[0].Version != "v2" {
		t.Fatal("provider bytes/version changed")
	}
}

func TestProviderShouldReadEnvironmentAndRejectMissingDependencies(t *testing.T) {
	t.Setenv("FIGMA_TOKEN", "")
	if _, err := figmacomps.New(); err == nil || !strings.Contains(err.Error(), "FIGMA_TOKEN") {
		t.Fatalf("missing token=%v", err)
	}
	t.Setenv("FIGMA_TOKEN", fixtureCredential)
	provider, err := figmacomps.New()
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(fmt.Sprintf("%v %+v %#v", provider, provider, provider), fixtureCredential) {
		t.Fatal("credential printed")
	}
	api := makeAPI(t, func(http.ResponseWriter, *http.Request) { t.Fatal("constructor made a request") })
	for _, test := range []struct {
		api      *figmaclient.Client
		download figmacomps.Downloader
	}{{nil, downloaderFunc(func(context.Context, figmaclient.RenderedImage) ([]byte, error) { return nil, nil })}, {api, nil}} {
		_, err := figmacomps.NewWith(test.api, test.download)
		var configuration *figmacomps.ConfigurationError
		if !errors.As(err, &configuration) || !strings.Contains(err.Error(), "retry") {
			t.Fatalf("configuration=%v", err)
		}
	}
}

func TestProviderShouldPreserveRateLimitErrorsAcrossEveryPort(t *testing.T) {
	api := makeAPI(t, func(writer http.ResponseWriter, _ *http.Request) {
		writer.Header().Set("Retry-After", "7")
		writer.WriteHeader(http.StatusTooManyRequests)
		_, _ = fmt.Fprint(writer, fixtureCredential)
	})
	provider, err := figmacomps.NewWith(api, downloaderFunc(func(context.Context, figmaclient.RenderedImage) ([]byte, error) {
		t.Fatal("download after API failure")
		return nil, nil
	}))
	if err != nil {
		t.Fatal(err)
	}
	for _, operation := range []func() error{
		func() error { _, err := provider.Version(context.Background(), firstFrame); return err },
		func() error { _, err := provider.Bounds(context.Background(), []string{firstFrame}, "v2"); return err },
		func() error {
			_, err := provider.Render(context.Background(), []string{firstFrame}, "v2", 1)
			return err
		},
	} {
		err := operation()
		var request *figmaclient.RequestError
		if !errors.As(err, &request) || request.StatusCode != 429 || request.RetryAfter != 7*time.Second || strings.Contains(fmt.Sprintf("%v %#v", err, err), fixtureCredential) {
			t.Fatalf("rate limit error=%v", err)
		}
	}
}

func TestProviderShouldRejectAnUnconfiguredReceiverAcrossEveryPort(t *testing.T) {
	for _, provider := range []*figmacomps.Provider{nil, {}} {
		_, versionErr := provider.Version(context.Background(), firstFrame)
		_, boundsErr := provider.Bounds(context.Background(), []string{firstFrame}, "v2")
		_, imageErr := provider.Render(context.Background(), []string{firstFrame}, "v2", 1)
		for _, err := range []error{versionErr, boundsErr, imageErr} {
			var configuration *figmacomps.ConfigurationError
			if !errors.As(err, &configuration) {
				t.Fatalf("configuration=%v", err)
			}
		}
	}
}

func TestProviderShouldDiscardEarlierImagesWhenALaterDownloadFails(t *testing.T) {
	api := makeAPI(t, func(writer http.ResponseWriter, _ *http.Request) {
		_, _ = fmt.Fprint(writer, `{"images":{"1:2":"https://images.example/a","2:3":"https://images.example/b"}}`)
	})
	cause := errors.New("download interrupted")
	calls := 0
	provider, err := figmacomps.NewWith(api, downloaderFunc(func(context.Context, figmaclient.RenderedImage) ([]byte, error) {
		calls++
		if calls == 2 {
			return nil, cause
		}
		return makePNG(t, 200, 100), nil
	}))
	if err != nil {
		t.Fatal(err)
	}
	images, err := provider.Render(context.Background(), []string{firstFrame, secondFrame}, "v2", 2)
	if !errors.Is(err, cause) || images != nil || calls != 2 {
		t.Fatalf("images=%v calls=%d error=%v", images, calls, err)
	}
}

func TestProviderShouldRejectInvalidPNGAndRetainItsDecoderCause(t *testing.T) {
	api := makeAPI(t, func(writer http.ResponseWriter, _ *http.Request) {
		_, _ = fmt.Fprint(writer, `{"images":{"1:2":"https://images.example/a"}}`)
	})
	provider, err := figmacomps.NewWith(api, downloaderFunc(func(context.Context, figmaclient.RenderedImage) ([]byte, error) {
		return []byte("invalid PNG fixture"), nil
	}))
	if err != nil {
		t.Fatal(err)
	}
	images, err := provider.Render(context.Background(), []string{firstFrame}, "v2", 1)
	var imageError *figmacomps.ImageError
	if images != nil || !errors.As(err, &imageError) || errors.Unwrap(err) == nil || !strings.Contains(fmt.Sprintf("%v %#v", err, err), "retry") {
		t.Fatalf("images=%v error=%v", images, err)
	}
}

func TestProviderShouldReportActualUndersizedPNGDimensions(t *testing.T) {
	api := makeAPI(t, func(writer http.ResponseWriter, _ *http.Request) {
		_, _ = fmt.Fprint(writer, `{"images":{"1:2":"https://images.example/a"}}`)
	})
	data := makePNG(t, 2, 3)
	provider, err := figmacomps.NewWith(api, downloaderFunc(func(context.Context, figmaclient.RenderedImage) ([]byte, error) { return data, nil }))
	if err != nil {
		t.Fatal(err)
	}
	images, err := provider.Render(context.Background(), []string{firstFrame}, "v2", 4)
	if err != nil || images["1:2"].Width != 2 || images["1:2"].Height != 3 || !bytes.Equal(images["1:2"].Bytes, data) {
		t.Fatalf("image=%v error=%v", images["1:2"], err)
	}
}
