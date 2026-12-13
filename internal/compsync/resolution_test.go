// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package compsync_test

import (
	"bytes"
	"context"
	"errors"
	"image"
	"image/png"
	"testing"

	"github.com/c65llc/starboard/internal/compsync"
)

func TestPullShouldRejectAnUndersizedValidPNGBeforeStaging(t *testing.T) {
	var buffer bytes.Buffer
	if err := png.Encode(&buffer, image.NewNRGBA(image.Rect(0, 0, 2, 3))); err != nil {
		t.Fatal(err)
	}
	service := workingService(t)
	service.Images = fakeImages(func(context.Context, []string, string, float64) (map[string]compsync.RenderedPNG, error) {
		return map[string]compsync.RenderedPNG{"1:2": {Bytes: buffer.Bytes(), Width: 2, Height: 3}}, nil
	})
	result, err := service.Pull(context.Background(), selected())
	if err == nil || len(result.Changes) != 0 {
		t.Fatalf("undersized PNG accepted: changes=%d error=%v", len(result.Changes), err)
	}
	var operation *compsync.OperationError
	if !errors.As(err, &operation) {
		t.Fatalf("untyped failure: %v", err)
	}
}

func makeRenderedPNG(t *testing.T, width, height int) compsync.RenderedPNG {
	t.Helper()
	var buffer bytes.Buffer
	if err := png.Encode(&buffer, image.NewNRGBA(image.Rect(0, 0, width, height))); err != nil {
		t.Fatal(err)
	}
	return compsync.RenderedPNG{Bytes: buffer.Bytes(), Width: width, Height: height}
}

func TestPullShouldCheckWidthHeightAndEverySharedFrameTarget(t *testing.T) {
	for _, size := range [][2]int{{199, 200}, {200, 99}} {
		service := workingService(t)
		service.Images = fakeImages(func(context.Context, []string, string, float64) (map[string]compsync.RenderedPNG, error) {
			return map[string]compsync.RenderedPNG{"1:2": makeRenderedPNG(t, size[0], size[1])}, nil
		})
		result, err := service.Pull(context.Background(), selected())
		if err == nil || len(result.Changes) != 0 {
			t.Fatalf("size=%v changes=%d error=%v", size, len(result.Changes), err)
		}
	}
	service := workingService(t)
	comps := selected()
	comps[1].Width = 201
	result, err := service.Pull(context.Background(), comps)
	if err == nil || len(result.Changes) != 0 {
		t.Fatalf("larger shared target accepted: changes=%d error=%v", len(result.Changes), err)
	}
	sufficient := makeRenderedPNG(t, 240, 240)
	service.Images = fakeImages(func(context.Context, []string, string, float64) (map[string]compsync.RenderedPNG, error) {
		return map[string]compsync.RenderedPNG{"1:2": sufficient}, nil
	})
	result, err = service.Pull(context.Background(), comps)
	if err != nil || len(result.Changes) != 2 || !bytes.Equal(result.Changes[0].PNG, sufficient.Bytes) {
		t.Fatalf("sufficient original PNG changed: changes=%d error=%v", len(result.Changes), err)
	}
}
