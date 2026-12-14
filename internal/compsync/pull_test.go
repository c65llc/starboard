// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package compsync_test

import (
	"context"
	"errors"
	"reflect"
	"strings"
	"testing"

	"github.com/c65llc/starboard/internal/compplan"
	"github.com/c65llc/starboard/internal/compsync"
)

type fakeFrames func(context.Context, []string, string) (map[string]compsync.Size, error)

func (f fakeFrames) Bounds(ctx context.Context, addresses []string, version string) (map[string]compsync.Size, error) {
	return f(ctx, addresses, version)
}

type fakeImages func(context.Context, []string, string, float64) (map[string][]byte, error)

func (f fakeImages) Render(ctx context.Context, addresses []string, version string, scale float64) (map[string][]byte, error) {
	return f(ctx, addresses, version, scale)
}

type fakeReuse func(context.Context, compplan.Comp, string) (bool, error)

func (f fakeReuse) Reusable(ctx context.Context, comp compplan.Comp, version string) (bool, error) {
	return f(ctx, comp, version)
}

func TestPullBatchesPinsVersionAndStagesIndependentPNGs(t *testing.T) {
	metadataCalls, geometryCalls, imageCalls := 0, 0, 0
	png := []byte("fixture PNG")
	service := compsync.Service{
		Versions: fakeVersions(func(context.Context, string) (string, error) { metadataCalls++; return "v2", nil }),
		Frames: fakeFrames(func(_ context.Context, addresses []string, version string) (map[string]compsync.Size, error) {
			geometryCalls++
			if len(addresses) != 1 || version != "v2" {
				t.Fatalf("geometry=%v version=%s", addresses, version)
			}
			return map[string]compsync.Size{"1:2": {Width: 100, Height: 100}}, nil
		}),
		Images: fakeImages(func(_ context.Context, addresses []string, version string, scale float64) (map[string][]byte, error) {
			imageCalls++
			if len(addresses) != 1 || version != "v2" || scale != 2 {
				t.Fatalf("images=%v version=%s scale=%v", addresses, version, scale)
			}
			return map[string][]byte{"1:2": png}, nil
		}),
	}
	result, err := service.Pull(context.Background(), selected())
	if err != nil || metadataCalls != 1 || geometryCalls != 1 || imageCalls != 1 || len(result.Changes) != 2 {
		t.Fatalf("result=%+v counts=%v/%v/%v error=%v", result, metadataCalls, geometryCalls, imageCalls, err)
	}
	if result.Changes[0].Version != "v2" || !reflect.DeepEqual(result.Changes[0].PNG, png) {
		t.Fatal("incorrect staged change")
	}
	result.Changes[0].PNG[0] = 'x'
	if result.Changes[1].PNG[0] != 'f' || png[0] != 'f' {
		t.Fatal("staged image alias")
	}
}

func TestPullCacheHitsAvoidRenderAndFailuresDegradeWithCause(t *testing.T) {
	original := errors.New("cache read refused")
	service := compsync.Service{Versions: fakeVersions(func(context.Context, string) (string, error) { return "v2", nil }), Frames: fakeFrames(func(context.Context, []string, string) (map[string]compsync.Size, error) {
		t.Fatal("geometry on hit")
		return nil, nil
	}), Images: fakeImages(func(context.Context, []string, string, float64) (map[string][]byte, error) {
		t.Fatal("render on hit")
		return nil, nil
	}), Reuse: fakeReuse(func(context.Context, compplan.Comp, string) (bool, error) { return true, nil })}
	result, err := service.Pull(context.Background(), selected())
	if err != nil || len(result.Reused) != 2 || len(result.Changes) != 0 {
		t.Fatalf("cache hit=%+v error=%v", result, err)
	}
	service.Reuse = fakeReuse(func(context.Context, compplan.Comp, string) (bool, error) { return false, original })
	service.Frames = fakeFrames(func(context.Context, []string, string) (map[string]compsync.Size, error) {
		return map[string]compsync.Size{"1:2": {Width: 100, Height: 100}}, nil
	})
	service.Images = fakeImages(func(context.Context, []string, string, float64) (map[string][]byte, error) {
		return map[string][]byte{"1:2": []byte("PNG")}, nil
	})
	result, err = service.Pull(context.Background(), selected())
	if err != nil || len(result.Changes) != 2 || len(result.Warnings) != 2 || !errors.Is(result.Warnings[0], original) {
		t.Fatalf("cache degradation=%+v error=%v", result, err)
	}
}

func TestPullRefusesInvalidPreflightBeforeProviders(t *testing.T) {
	service := compsync.Service{Versions: fakeVersions(func(context.Context, string) (string, error) { t.Fatal("metadata before preflight"); return "", nil }), Frames: fakeFrames(func(context.Context, []string, string) (map[string]compsync.Size, error) { return nil, nil }), Images: fakeImages(func(context.Context, []string, string, float64) (map[string][]byte, error) { return nil, nil })}
	comps := selected()
	comps[1].File = "../unsafe.png"
	if _, err := service.Pull(context.Background(), comps); err == nil {
		t.Fatal("invalid selection accepted")
	}
	if _, err := service.Check(context.Background(), comps); err == nil {
		t.Fatal("invalid check accepted")
	}
	if _, err := service.Pull(context.Background(), nil); err != nil {
		t.Fatal(err)
	}
	if _, err := service.Check(context.Background(), nil); err != nil {
		t.Fatal(err)
	}
}

func TestPullRetainsProviderFailureAndNeverReturnsPartialChanges(t *testing.T) {
	original := errors.New("provider unavailable")
	service := compsync.Service{Versions: fakeVersions(func(context.Context, string) (string, error) { return "v2", nil }), Frames: fakeFrames(func(context.Context, []string, string) (map[string]compsync.Size, error) { return nil, original }), Images: fakeImages(func(context.Context, []string, string, float64) (map[string][]byte, error) { return nil, nil })}
	result, err := service.Pull(context.Background(), selected())
	var operation *compsync.OperationError
	if !errors.Is(err, original) || !errors.As(err, &operation) || !strings.Contains(err.Error(), "retry") || len(result.Changes) != 0 {
		t.Fatalf("result=%+v error=%v", result, err)
	}
}

func workingService() compsync.Service {
	return compsync.Service{
		Versions: fakeVersions(func(context.Context, string) (string, error) { return "v2", nil }),
		Frames: fakeFrames(func(context.Context, []string, string) (map[string]compsync.Size, error) {
			return map[string]compsync.Size{"1:2": {Width: 100, Height: 100}}, nil
		}),
		Images: fakeImages(func(context.Context, []string, string, float64) (map[string][]byte, error) {
			return map[string][]byte{"1:2": []byte("fixture PNG")}, nil
		}),
	}
}

func TestSyncRejectsMissingConfiguration(t *testing.T) {
	var missingContext context.Context
	service := workingService()
	if _, err := service.Pull(missingContext, selected()); err == nil {
		t.Fatal("missing pull context")
	}
	if _, err := service.Check(missingContext, selected()); err == nil {
		t.Fatal("missing check context")
	}
	for _, change := range []func(*compsync.Service){func(s *compsync.Service) { s.Versions = nil }, func(s *compsync.Service) { s.Frames = nil }, func(s *compsync.Service) { s.Images = nil }} {
		invalid := workingService()
		change(&invalid)
		if _, err := invalid.Pull(context.Background(), selected()); err == nil {
			t.Fatal("missing provider accepted")
		}
	}
	if _, err := (compsync.Service{}).Check(context.Background(), selected()); err == nil {
		t.Fatal("missing check provider")
	}
}

func TestSyncRetainsMetadataFailuresAndRejectsEmptyVersions(t *testing.T) {
	original := errors.New("metadata unavailable")
	for _, test := range []struct {
		version string
		cause   error
	}{{cause: original}, {version: " \n"}} {
		service := workingService()
		service.Versions = fakeVersions(func(context.Context, string) (string, error) { return test.version, test.cause })
		_, checkError := service.Check(context.Background(), selected())
		result, pullError := service.Pull(context.Background(), selected())
		if checkError == nil || pullError == nil || len(result.Changes) != 0 {
			t.Fatalf("check=%v pull=%v changes=%v", checkError, pullError, result.Changes)
		}
		if test.cause != nil && (!errors.Is(checkError, original) || !errors.Is(pullError, original)) {
			t.Fatal("metadata cause lost")
		}
	}
}

func TestPullRefusesMissingGeometryUnsupportedScaleAndMissingImages(t *testing.T) {
	for _, bounds := range []map[string]compsync.Size{nil, {"1:2": {Width: 1, Height: 1}}} {
		service := workingService()
		service.Frames = fakeFrames(func(context.Context, []string, string) (map[string]compsync.Size, error) { return bounds, nil })
		service.Images = fakeImages(func(context.Context, []string, string, float64) (map[string][]byte, error) {
			t.Fatal("render before valid scale")
			return nil, nil
		})
		if result, err := service.Pull(context.Background(), selected()); err == nil || len(result.Changes) != 0 {
			t.Fatalf("invalid geometry result=%+v error=%v", result, err)
		}
	}
	service := workingService()
	original := errors.New("render unavailable")
	service.Images = fakeImages(func(context.Context, []string, string, float64) (map[string][]byte, error) { return nil, original })
	if _, err := service.Pull(context.Background(), selected()); !errors.Is(err, original) {
		t.Fatalf("render cause=%v", err)
	}
	service.Images = fakeImages(func(context.Context, []string, string, float64) (map[string][]byte, error) { return nil, nil })
	if result, err := service.Pull(context.Background(), selected()); err == nil || len(result.Changes) != 0 {
		t.Fatalf("missing image result=%+v error=%v", result, err)
	}
}

func TestPullColdAndStaleTargetsCannotBeReused(t *testing.T) {
	service := workingService()
	calls := 0
	service.Reuse = fakeReuse(func(context.Context, compplan.Comp, string) (bool, error) { calls++; return false, nil })
	result, err := service.Pull(context.Background(), selected())
	if err != nil || len(result.Changes) != 2 || calls != 2 {
		t.Fatalf("misses=%+v calls=%d error=%v", result, calls, err)
	}
	service.Reuse = fakeReuse(func(context.Context, compplan.Comp, string) (bool, error) {
		t.Fatal("stale version reused")
		return true, nil
	})
	comps := selected()
	for index := range comps {
		comps[index].Version = "old"
	}
	result, err = service.Pull(context.Background(), comps)
	if err != nil || len(result.Changes) != 2 {
		t.Fatalf("stale=%+v error=%v", result, err)
	}
}

func TestPullDiscardsStagedChangesAfterLaterFileFailureAndKeepsCacheWarnings(t *testing.T) {
	service := workingService()
	calls := 0
	original := errors.New("second file unavailable")
	cacheFailure := errors.New("cache unavailable")
	service.Versions = fakeVersions(func(context.Context, string) (string, error) {
		calls++
		if calls == 2 {
			return "", original
		}
		return "v2", nil
	})
	service.Reuse = fakeReuse(func(context.Context, compplan.Comp, string) (bool, error) { return false, cacheFailure })
	comps := selected()
	comps[1].URL = "https://figma.com/design/KeyB/X?node-id=1-2"
	result, err := service.Pull(context.Background(), comps)
	if !errors.Is(err, original) || len(result.Changes) != 0 || len(result.Warnings) != 1 || !errors.Is(result.Warnings[0], cacheFailure) {
		t.Fatalf("partial result=%+v error=%v", result, err)
	}
	service = workingService()
	calls = 0
	service.Versions = fakeVersions(func(context.Context, string) (string, error) { calls++; return "v3", nil })
	findings, err := service.Check(context.Background(), comps)
	if err != nil || calls != 2 || len(findings) != 2 {
		t.Fatalf("two files findings=%+v calls=%d error=%v", findings, calls, err)
	}
}

func TestPullRefreshesEverySelectedTargetSharingARewrittenCachedOutput(t *testing.T) {
	for _, pendingFile := range []string{"docs/comps/shared.png", "Docs/Comps/SHARED.PNG"} {
		t.Run(pendingFile, func(t *testing.T) {
			large := selected()[0]
			large.File = "docs/comps/shared.png"
			large.Width, large.Height = 400, 200
			small := large
			small.Screen = "plans.other"
			small.File, small.Version = pendingFile, "v1"
			small.Width, small.Height = 100, 50
			unrelated := large
			unrelated.Screen, unrelated.File = "plans.unrelated", "docs/comps/unrelated.png"
			input := []compplan.Comp{large, small, unrelated}
			before := append([]compplan.Comp(nil), input...)
			metadataCalls, imageCalls := 0, 0
			service := compsync.Service{
				Versions: fakeVersions(func(context.Context, string) (string, error) { metadataCalls++; return "v2", nil }),
				Reuse:    fakeReuse(func(context.Context, compplan.Comp, string) (bool, error) { return true, nil }),
				Frames: fakeFrames(func(_ context.Context, addresses []string, version string) (map[string]compsync.Size, error) {
					if len(addresses) != 1 || version != "v2" {
						t.Fatalf("geometry=%v version=%s", addresses, version)
					}
					return map[string]compsync.Size{"1:2": {Width: 100, Height: 50}}, nil
				}),
				Images: fakeImages(func(_ context.Context, addresses []string, version string, scale float64) (map[string][]byte, error) {
					imageCalls++
					if scale != 4 || len(addresses) != 1 || version != "v2" {
						t.Fatalf("rewriting a shared output must still satisfy its cached large target: scale=%v nodes=%v version=%s", scale, addresses, version)
					}
					return map[string][]byte{"1:2": []byte("shared PNG")}, nil
				}),
			}
			result, err := service.Pull(context.Background(), input)
			if err != nil || metadataCalls != 1 || imageCalls != 1 || len(result.Changes) != 2 || len(result.Reused) != 1 {
				t.Fatalf("result=%+v metadata=%d images=%d error=%v", result, metadataCalls, imageCalls, err)
			}
			if result.Changes[0].Comp != large || result.Changes[1].Comp != small || result.Reused[0] != unrelated || !reflect.DeepEqual(input, before) {
				t.Fatalf("selection order, authored values or unrelated cache hit changed: %+v", result)
			}
			result.Changes[0].PNG[0] = 'x'
			if result.Changes[1].PNG[0] != 's' {
				t.Fatal("shared-output staged buffers alias")
			}
		})
	}
}
