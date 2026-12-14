// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Package compsync stages Figma comp updates without filesystem side effects.
package compsync

import (
	"context"
	"strings"

	"github.com/c65llc/starboard/internal/compplan"
)

// VersionReader reads a file's opaque version using a validated frame URL.
type VersionReader interface {
	Version(context.Context, string) (string, error)
}

// Service orchestrates metadata checks and staged pulls through supplied providers.
type Service struct {
	Versions VersionReader
	Frames   FrameReader
	Images   ImageRenderer
	Reuse    ReuseChecker
}

// OperationError reports an actionable provider/configuration failure with its cause.
type OperationError struct {
	detail string
	cause  error
}

// Error describes the failed stage; provider causes must already redact credentials.
func (e *OperationError) Error() string {
	message := "Comp sync: " + e.detail
	if e.cause != nil {
		message += ": " + e.cause.Error()
	}
	return message + ". Check the selected sources and provider configuration, then retry"
}

// Unwrap preserves the provider or planning cause.
func (e *OperationError) Unwrap() error { return e.cause }

// Stale identifies an unpulled or changed remote file version for a selected comp.
type Stale struct {
	Comp           compplan.Comp
	CurrentVersion string
}

func (s Service) version(ctx context.Context, batch compplan.Batch) (string, error) {
	version, err := s.Versions.Version(ctx, batch.Comps[0].URL)
	if err != nil {
		return "", &OperationError{detail: "Reading the Figma file version failed", cause: err}
	}
	if strings.TrimSpace(version) == "" {
		return "", &OperationError{detail: "The Figma provider returned an empty file version"}
	}
	return version, nil
}

// Check validates all inputs and reads metadata once per file. It reports changed
// or unpulled versions without geometry, image requests, cache access or writes.
// Invalid inputs return PlanningError; provider/configuration errors return OperationError.
func (s Service) Check(ctx context.Context, comps []compplan.Comp) ([]Stale, error) {
	if ctx == nil || s.Versions == nil {
		return nil, &OperationError{detail: "Version checks require a context and metadata provider"}
	}
	batches, err := compplan.BuildBatches(comps)
	if err != nil {
		return nil, err
	}
	findings := []Stale{}
	for _, batch := range batches {
		version, err := s.version(ctx, batch)
		if err != nil {
			return nil, err
		}
		for _, comp := range batch.Comps {
			if comp.Version != version {
				findings = append(findings, Stale{Comp: comp.Comp, CurrentVersion: version})
			}
		}
	}
	return findings, nil
}
