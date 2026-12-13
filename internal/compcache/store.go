// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Package compcache maintains disposable fingerprint-only Figma comp state.
// Callers must surface failures as warnings and preserve primary project writes.
package compcache

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"image/png"
	"io"
	"io/fs"

	"github.com/c65llc/starboard/internal/compplan"
)

const cachePath = ".starboard/figma-comps.json"
const cacheLimit = 1 << 20
const imageLimit = 32 << 20

// Writer atomically replaces a project-relative file with the supplied bytes.
type Writer interface{ WriteFile(string, []byte) error }

// Entry identifies a successfully committed comp PNG, its remote version and
// the expected hexadecimal SHA-256 digest computed from immutable staged bytes.
// Never derive ExpectedImageDigest by rereading the destination after Apply.
type Entry struct {
	Comp                compplan.Comp
	Version             string
	ExpectedImageDigest string
}

// Store reads committed PNGs and the derived cache through a confined project FS.
// It retains no mutable in-memory cache; callers must serialize project writes.
type Store struct{ Files fs.FS }

type document struct {
	Version int               `json:"version"`
	Entries map[string]string `json:"entries"`
}

// CacheError reports an actionable derived-state failure with its original cause.
type CacheError struct {
	operation string
	cause     error
}

// Error explains the failed cache operation and how to recover.
func (e *CacheError) Error() string {
	message := "Figma comp cache " + e.operation + " failed"
	if e.cause != nil {
		message += ": " + e.cause.Error()
	}
	return message + ". Check the ignored cache and committed PNG files, then retry"
}

// Unwrap retains the original filesystem, JSON, PNG or planning cause.
func (e *CacheError) Unwrap() error { return e.cause }

func failure(operation string, cause error) error {
	return &CacheError{operation: operation, cause: cause}
}
func key(comp compplan.Comp) string { return fmt.Sprintf("%q/%q", comp.Screen, comp.FormFactor) }

// Reusable checks canonical source/version/dimensions/path and the current PNG
// digest. Missing cache or output is a miss; invalid/unreadable state returns a
// CacheError for the caller to warn about before fetching fresh bytes.
func (s Store) Reusable(ctx context.Context, comp compplan.Comp, version string) (bool, error) {
	if err := s.validate(ctx, comp, version); err != nil {
		return false, err
	}
	cache, err := s.load()
	if err != nil {
		return false, err
	}
	recorded, exists := cache.Entries[key(comp)]
	if !exists {
		return false, nil
	}
	fingerprint, err := s.fingerprint(comp, version)
	if errors.Is(err, fs.ErrNotExist) {
		return false, nil
	}
	if err != nil {
		return false, failure("PNG verification", err)
	}
	if err := ctx.Err(); err != nil {
		return false, failure("cancellation", err)
	}
	return fingerprint == recorded, nil
}

// Record merges fingerprints for successfully committed PNGs and atomically
// writes only derived cache JSON. It never writes PNGs or registry versions.
// Validate/snapshot project writes before calling; failures remain best-effort.
func (s Store) Record(ctx context.Context, writer Writer, entries []Entry) error {
	if writer == nil {
		return failure("configuration", nil)
	}
	expected := make([]string, len(entries))
	for index, entry := range entries {
		if err := s.validate(ctx, entry.Comp, entry.Version); err != nil {
			return err
		}
		fingerprint, err := compplan.CacheFingerprint(entry.Comp, entry.Version, entry.ExpectedImageDigest)
		if err != nil {
			return failure("staged PNG digest", err)
		}
		expected[index] = fingerprint
	}
	if len(entries) == 0 {
		return nil
	}
	cache, err := s.load()
	if err != nil {
		return err
	}
	for index, entry := range entries {
		fingerprint, err := s.fingerprint(entry.Comp, entry.Version)
		if err != nil {
			return failure("PNG verification", err)
		}
		if fingerprint != expected[index] {
			return failure("PNG differs from the staged image", nil)
		}
		cache.Entries[key(entry.Comp)] = fingerprint
	}
	// The fixed document contains only integers and string maps, so JSON encoding
	// cannot fail; do not invent an unreachable error branch.
	data, _ := json.MarshalIndent(cache, "", "  ")
	data = append(data, '\n')
	if len(data) > cacheLimit {
		return failure("size limit", nil)
	}
	if err := ctx.Err(); err != nil {
		return failure("cancellation", err)
	}
	if err := writer.WriteFile(cachePath, data); err != nil {
		return failure("write", err)
	}
	return nil
}

func (s Store) validate(ctx context.Context, comp compplan.Comp, version string) error {
	if ctx == nil || s.Files == nil {
		return failure("configuration", nil)
	}
	if err := ctx.Err(); err != nil {
		return failure("cancellation", err)
	}
	// Preflight even on a cache miss: an invalid destination must never reach FS.
	if _, err := compplan.CacheFingerprint(comp, version, fmt.Sprintf("%064x", 0)); err != nil {
		return failure("input", err)
	}
	return nil
}

func (s Store) load() (document, error) {
	data, err := readBounded(s.Files, cachePath, cacheLimit)
	if errors.Is(err, fs.ErrNotExist) {
		return document{Version: 1, Entries: map[string]string{}}, nil
	}
	if err != nil {
		return document{}, failure("read", err)
	}
	var cache document
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&cache); err != nil {
		return document{}, failure("decoding", err)
	}
	if err := decoder.Decode(new(any)); err != io.EOF {
		return document{}, failure("trailing data", err)
	}
	if cache.Version != 1 || cache.Entries == nil {
		return document{}, failure("unsupported format", nil)
	}
	for _, fingerprint := range cache.Entries {
		if len(fingerprint) != 64 {
			return document{}, failure("invalid fingerprint", nil)
		}
		if _, err := hex.DecodeString(fingerprint); err != nil {
			return document{}, failure("invalid fingerprint", err)
		}
	}
	return cache, nil
}

func (s Store) fingerprint(comp compplan.Comp, version string) (string, error) {
	data, err := readBounded(s.Files, comp.File, imageLimit)
	if err != nil {
		return "", err
	}
	configuration, err := png.DecodeConfig(bytes.NewReader(data))
	if err != nil {
		return "", err
	}
	if configuration.Width < comp.Width || configuration.Height < comp.Height || int64(configuration.Width)*int64(configuration.Height) > 32000000 {
		return "", failure("PNG dimensions", nil)
	}
	if _, err := png.Decode(bytes.NewReader(data)); err != nil {
		return "", err
	}
	digest := sha256.Sum256(data)
	return compplan.CacheFingerprint(comp, version, hex.EncodeToString(digest[:]))
}

func readBounded(files fs.FS, name string, limit int64) ([]byte, error) {
	file, err := files.Open(name)
	if err != nil {
		return nil, err
	}
	data, readErr := io.ReadAll(io.LimitReader(file, limit+1))
	if err := errors.Join(readErr, file.Close()); err != nil {
		return nil, err
	}
	if int64(len(data)) > limit {
		return nil, failure("size limit", nil)
	}
	return data, nil
}
