// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package main

import (
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"sync"
	"testing"
)

func TestScriptsPrepareCoverageBeforeParallelCommands(t *testing.T) {
	directory := t.TempDir()
	metadata := filepath.Join(directory, "covmeta.fixture")
	calls := 0
	err := runScriptsWithCoverage("atomic", directory, func(got string) error {
		calls++
		if got != directory {
			t.Fatalf("directory = %q, want %q", got, directory)
		}
		return os.WriteFile(metadata, []byte("immutable metadata"), 0o600)
	}, func() {
		var readers sync.WaitGroup
		for range 16 {
			readers.Go(func() {
				data, readErr := fs.ReadFile(os.DirFS(directory), "covmeta.fixture")
				if readErr != nil || string(data) != "immutable metadata" {
					t.Errorf("command started before metadata preparation: %q, %v", data, readErr)
				}
			})
		}
		readers.Wait()
	})
	if err != nil || calls != 1 {
		t.Fatalf("preparation calls = %d, error = %v", calls, err)
	}
}

func TestScriptsStopWhenCoveragePreparationFails(t *testing.T) {
	cause := errors.New("metadata storage unavailable")
	ran := false
	err := runScriptsWithCoverage("atomic", t.TempDir(), func(string) error { return cause }, func() { ran = true })
	if !errors.Is(err, cause) || ran {
		t.Fatalf("error = %v, scripts ran = %v", err, ran)
	}
}

func TestScriptsRunWithoutCoveragePreparation(t *testing.T) {
	for _, settings := range []struct{ mode, directory string }{{"", ""}, {"", "unused"}, {"atomic", ""}} {
		t.Run(settings.mode+"/"+settings.directory, func(t *testing.T) {
			ran := false
			err := runScriptsWithCoverage(settings.mode, settings.directory, func(string) error { t.Fatal("unexpected metadata write"); return nil }, func() { ran = true })
			if err != nil || !ran {
				t.Fatalf("error = %v, scripts ran = %v", err, ran)
			}
		})
	}
}
