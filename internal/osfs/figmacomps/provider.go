// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Package figmacomps composes the environment-backed Figma API and anonymous PNG
// downloader for the comp synchronization application. It never writes files.
package figmacomps

import (
	"bytes"
	"context"
	"image/png"
	"os"
	"sort"

	"github.com/c65llc/starboard/internal/compsync"
	"github.com/c65llc/starboard/internal/figmaclient"
)

// Downloader retrieves original PNG bytes from an opaque provider reference.
// Implementations must enforce bounded, validated public HTTPS downloads.
type Downloader interface {
	Download(context.Context, figmaclient.RenderedImage) ([]byte, error)
}

// Provider adapts authenticated batched metadata/render requests and anonymous
// image downloads to the application ports. Construct with New or NewWith.
type Provider struct {
	api       *figmaclient.Client
	downloads Downloader
}

// ConfigurationError identifies incomplete provider composition.
type ConfigurationError struct{}

// Error explains how to repair provider composition.
func (*ConfigurationError) Error() string {
	return "Figma comp provider is incomplete. Configure its API client and PNG downloader, then retry"
}

// ImageError retains a PNG decoder cause without exposing response contents.
type ImageError struct{ cause error }

// Error identifies an invalid rendered PNG and the next step.
func (ImageError) Error() string {
	return "Figma returned an invalid PNG. Render the selected frames again and retry"
}

// GoString keeps decoder causes out of debug formatting.
func (e ImageError) GoString() string { return e.Error() }

// Unwrap preserves the original decoder cause for errors.Is and errors.As.
func (e *ImageError) Unwrap() error { return e.cause }

// String returns a safe provider description without environment credentials.
func (Provider) String() string { return "Figma comp provider" }

// GoString returns a safe debug description without retained dependencies.
func (Provider) GoString() string { return "figmacomps.Provider{}" }

// New reads FIGMA_TOKEN and composes the bounded API client and public PNG
// downloader. It returns the client's actionable error for missing/invalid tokens.
func New() (*Provider, error) {
	api, err := figmaclient.New(os.Getenv("FIGMA_TOKEN"), nil)
	if err != nil {
		return nil, err
	}
	return NewWith(api, figmaclient.NewPNGDownloader())
}

// NewWith composes trusted dependencies without making requests. A missing
// dependency returns ConfigurationError. Applications normally use New; injected
// downloaders must preserve the public-network and bounded-PNG contract.
func NewWith(api *figmaclient.Client, downloads Downloader) (*Provider, error) {
	provider := &Provider{api: api, downloads: downloads}
	if err := provider.validate(); err != nil {
		return nil, err
	}
	return provider, nil
}

func (p *Provider) validate() error {
	if p == nil || p.api == nil || p.downloads == nil {
		return &ConfigurationError{}
	}
	return nil
}

// Version reads the opaque file version for a validated frame address. It returns
// the underlying typed source or request error, including RetryAfter when present.
func (p *Provider) Version(ctx context.Context, address string) (string, error) {
	if err := p.validate(); err != nil {
		return "", err
	}
	metadata, err := p.api.FileMetadata(ctx, address)
	return metadata.Version, err
}

// Bounds reads one version-pinned frame batch and projects design dimensions.
// Source and request failures retain their original typed error and cause.
func (p *Provider) Bounds(ctx context.Context, addresses []string, version string) (map[string]compsync.Size, error) {
	if err := p.validate(); err != nil {
		return nil, err
	}
	frames, err := p.api.FrameBounds(ctx, addresses, version)
	if err != nil {
		return nil, err
	}
	sizes := make(map[string]compsync.Size, len(frames))
	for id, frame := range frames {
		sizes[id] = compsync.Size{Width: frame.Width, Height: frame.Height}
	}
	return sizes, nil
}

// Render requests one pinned image batch, downloads each reference anonymously,
// and returns original PNG bytes with decoded dimensions. Any failure returns no
// partial map and preserves its cause; no files or cache entries are written.
func (p *Provider) Render(ctx context.Context, addresses []string, version string, scale float64) (map[string]compsync.RenderedPNG, error) {
	if err := p.validate(); err != nil {
		return nil, err
	}
	references, err := p.api.RenderImages(ctx, addresses, version, scale)
	if err != nil {
		return nil, err
	}
	ids := make([]string, 0, len(references))
	for id := range references {
		ids = append(ids, id)
	}
	sort.Strings(ids)
	images := make(map[string]compsync.RenderedPNG, len(ids))
	for _, id := range ids {
		data, err := p.downloads.Download(ctx, references[id])
		if err != nil {
			return nil, err
		}
		configuration, err := png.DecodeConfig(bytes.NewReader(data))
		if err != nil {
			return nil, &ImageError{cause: err}
		}
		images[id] = compsync.RenderedPNG{Bytes: data, Width: configuration.Width, Height: configuration.Height}
	}
	return images, nil
}
