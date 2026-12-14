// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package compsync_test

import (
	"context"

	"github.com/c65llc/starboard/internal/compplan"
	"github.com/c65llc/starboard/internal/compsync"
)

type fakeFrames func(context.Context, []string, string) (map[string]compsync.Size, error)

func (f fakeFrames) Bounds(ctx context.Context, addresses []string, version string) (map[string]compsync.Size, error) {
	return f(ctx, addresses, version)
}

type fakeImages func(context.Context, []string, string, float64) (map[string]compsync.RenderedPNG, error)

func (f fakeImages) Render(ctx context.Context, addresses []string, version string, scale float64) (map[string]compsync.RenderedPNG, error) {
	return f(ctx, addresses, version, scale)
}

type fakeReuse func(context.Context, compplan.Comp, string) (bool, error)

func (f fakeReuse) Reusable(ctx context.Context, comp compplan.Comp, version string) (bool, error) {
	return f(ctx, comp, version)
}

var (
	_ compsync.FrameReader   = fakeFrames(nil)
	_ compsync.ImageRenderer = fakeImages(nil)
	_ compsync.ReuseChecker  = fakeReuse(nil)
)
