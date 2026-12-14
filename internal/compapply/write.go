// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package compapply

import (
	"bytes"
	"context"
	"fmt"
	"maps"
	"slices"

	"github.com/c65llc/starboard/internal/compsync"
)

// Writer atomically replaces files in the same project filesystem captured by
// Prepare. A failed WriteFile must not commit a replacement or mutate input bytes.
type Writer interface{ WriteFile(string, []byte) error }

// fileIdentity is optional for filesystems whose authored paths can alias. It
// compares current readable files, not conservative possible replacement slots.
type fileIdentity interface {
	SameFile(string, string) (bool, error)
}

// WriteResult lists exact completed file replacements in write order. On error,
// earlier writes remain committed; no rollback is implied.
type WriteResult struct{ Written []string }

// ApplyError identifies the failed write stage and retains its original cause.
type ApplyError struct {
	operation, path string
	completed       int
	cause           error
}

// Error reports the failed stage/path, completed file count and next step.
func (e *ApplyError) Error() string {
	message := "Comp update " + e.operation
	if e.path != "" {
		message += fmt.Sprintf(" for %q", e.path)
	}
	message += fmt.Sprintf(" failed after %d completed file writes", e.completed)
	if e.cause != nil {
		message += ": " + e.cause.Error()
	}
	return message + ". Preserve newer project edits, check the named files and retry"
}

// Unwrap retains filesystem, cancellation, conflict or planning causes.
func (e *ApplyError) Unwrap() error { return e.cause }

type writeStep struct {
	name     string
	data     []byte
	registry bool
}

// Apply plans changes without writes, verifies captured state, then commits PNGs
// before registry versions. It rechecks sources/current output before each PNG
// and every expected file before registry writes, updating only its local expected
// snapshot after successful own writes. Identical bytes need no replacement.
// The result remains accurate on partial failure; original causes are preserved.
// These checks are verification boundaries, not an OS lock. No cache is written.
func (t *Transaction) Apply(ctx context.Context, writer Writer, changes []compsync.Change) (WriteResult, error) {
	result := WriteResult{}
	failed := func(operation, name string, cause error) (WriteResult, error) {
		return result, &ApplyError{operation: operation, path: name, completed: len(result.Written), cause: cause}
	}
	if ctx == nil || writer == nil {
		return failed("configuration (requires a context and atomic project writer)", "", nil)
	}
	if err := ctx.Err(); err != nil {
		return failed("cancellation", "", err)
	}
	plan, err := t.Plan(changes)
	if err != nil {
		return failed("planning", "", err)
	}
	expected := *t
	expected.original = maps.Clone(t.original)
	if err := expected.Verify(ctx); err != nil {
		return failed("initial verification", "", err)
	}
	steps := make([]writeStep, 0, len(plan.PNGs)+len(plan.Sources))
	for _, name := range slices.Sorted(maps.Keys(plan.PNGs)) {
		steps = append(steps, writeStep{name: name, data: plan.PNGs[name]})
	}
	for _, name := range slices.Sorted(maps.Keys(plan.Sources)) {
		steps = append(steps, writeStep{name: name, data: []byte(plan.Sources[name]), registry: true})
	}
	sourceNames := slices.Sorted(maps.Keys(t.sources))
	allNames := slices.Sorted(maps.Keys(t.original))
	for _, step := range steps {
		names := allNames
		if !step.registry {
			names = append(slices.Clone(sourceNames), step.name)
		}
		if err := expected.verifyPaths(ctx, names); err != nil {
			return failed("verification", step.name, err)
		}
		previous := expected.original[step.name]
		if !previous.missing && bytes.Equal(previous.data, step.data) {
			continue
		}
		if err := writer.WriteFile(step.name, step.data); err != nil {
			return failed("write", step.name, err)
		}
		result.Written = append(result.Written, step.name)
		expected.original[step.name] = fileState{data: bytes.Clone(step.data)}
		if identity, ok := t.files.(fileIdentity); ok && !step.registry {
			for _, name := range allNames {
				_, isSource := t.sources[name]
				if name == step.name || isSource {
					continue
				}
				isAlias, err := identity.SameFile(step.name, name)
				if err != nil {
					return failed("alias verification", name, err)
				}
				if isAlias {
					expected.original[name] = expected.original[step.name]
				}
			}
		}
	}
	if err := expected.Verify(ctx); err != nil {
		return failed("final verification", "", err)
	}
	return result, nil
}
