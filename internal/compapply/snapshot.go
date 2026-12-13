// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Package compapply protects staged comp updates with immutable project snapshots.
package compapply

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"maps"
	"slices"
	"strings"

	"github.com/c65llc/starboard/internal/compplan"
)

const snapshotLimit = 32 << 20

type fileState struct {
	data    []byte
	missing bool
}

// Transaction holds the immutable source and selected-output state captured
// before provider work. It performs no writes and retains no caller-owned bytes.
type Transaction struct {
	files    fs.FS
	original map[string]fileState
	sources  map[string]string
	comps    []compplan.Comp
}

// ConflictError names a source or PNG that changed since loading or preparation.
type ConflictError struct{ Path string }

// Error explains why a stale response cannot be applied and how to recover.
func (e *ConflictError) Error() string {
	return fmt.Sprintf("Comp file %q changed while preparing the update. Reload the project and retry", e.Path)
}

// SnapshotError reports configuration, read or cancellation failure and its cause.
type SnapshotError struct {
	path  string
	cause error
}

// Error reports the failed snapshot boundary with its original cause and next step.
func (e *SnapshotError) Error() string {
	message := "Comp snapshot"
	if e.path != "" {
		message += fmt.Sprintf(" for %q", e.path)
	}
	if e.cause != nil {
		message += ": " + e.cause.Error()
	}
	return message + " could not be verified. Check the project files and retry"
}

// Unwrap retains the original filesystem, planning or cancellation cause.
func (e *SnapshotError) Unwrap() error { return e.cause }

// Prepare preflights every comp before reading, rejects output/source overlap,
// verifies loaded source bytes, and captures each selected PNG's bytes or missing
// state. Reads are bounded to 32 MiB; errors retain original causes. No network
// request or write occurs. The FS must confine project-relative paths.
func Prepare(ctx context.Context, files fs.FS, sources map[string]string, comps []compplan.Comp) (*Transaction, error) {
	if ctx == nil || files == nil || len(sources) == 0 {
		return nil, &SnapshotError{}
	}
	if _, exists := sources["starboard.yaml"]; !exists {
		return nil, &SnapshotError{path: "starboard.yaml"}
	}
	if _, err := compplan.BuildBatches(comps); err != nil {
		return nil, &SnapshotError{cause: err}
	}
	names := make([]string, 0, len(sources)+len(comps))
	seen := map[string]bool{}
	for name := range sources {
		if !fs.ValidPath(name) || name == "." || strings.ContainsAny(name, "\\:\x00") {
			return nil, &SnapshotError{path: name, cause: fs.ErrInvalid}
		}
		names = append(names, name)
		seen[name] = true
	}
	for _, comp := range comps {
		if _, overlap := sources[comp.File]; overlap {
			return nil, &SnapshotError{path: comp.File, cause: fs.ErrInvalid}
		}
		if !seen[comp.File] {
			names = append(names, comp.File)
			seen[comp.File] = true
		}
	}
	slices.Sort(names)
	transaction := &Transaction{files: files, original: make(map[string]fileState, len(names)), sources: maps.Clone(sources), comps: slices.Clone(comps)}
	for _, name := range names {
		state, err := transaction.read(ctx, name)
		if err != nil {
			return nil, err
		}
		if source, exists := sources[name]; exists && (state.missing || !bytes.Equal(state.data, []byte(source))) {
			return nil, &ConflictError{Path: name}
		}
		transaction.original[name] = state
	}
	if err := ctx.Err(); err != nil {
		return nil, &SnapshotError{cause: err}
	}
	return transaction, nil
}

// Verify rejects changed, added or removed captured files, naming the first
// conflict in sorted path order. It preserves filesystem/cancellation causes.
// This is a verification boundary, not an OS lock against concurrent writers.
func (t *Transaction) Verify(ctx context.Context) error {
	if t == nil || ctx == nil || t.files == nil {
		return &SnapshotError{}
	}
	names := make([]string, 0, len(t.original))
	for name := range t.original {
		names = append(names, name)
	}
	slices.Sort(names)
	return t.verifyPaths(ctx, names)
}

func (t *Transaction) verifyPaths(ctx context.Context, names []string) error {
	for _, name := range names {
		state, err := t.read(ctx, name)
		if err != nil {
			return err
		}
		original := t.original[name]
		if state.missing != original.missing || !bytes.Equal(state.data, original.data) {
			return &ConflictError{Path: name}
		}
	}
	if err := ctx.Err(); err != nil {
		return &SnapshotError{cause: err}
	}
	return nil
}

func (t *Transaction) read(ctx context.Context, name string) (fileState, error) {
	if err := ctx.Err(); err != nil {
		return fileState{}, &SnapshotError{path: name, cause: err}
	}
	file, err := t.files.Open(name)
	if errors.Is(err, fs.ErrNotExist) {
		return fileState{missing: true}, nil
	}
	if err != nil {
		return fileState{}, &SnapshotError{path: name, cause: err}
	}
	data, readErr := io.ReadAll(io.LimitReader(file, snapshotLimit+1))
	if err := errors.Join(readErr, file.Close()); err != nil {
		return fileState{}, &SnapshotError{path: name, cause: err}
	}
	if len(data) > snapshotLimit {
		return fileState{}, &SnapshotError{path: name, cause: fs.ErrInvalid}
	}
	return fileState{data: data}, nil
}
