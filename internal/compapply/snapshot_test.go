// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package compapply_test

import (
	"bytes"
	"context"
	"errors"
	"io/fs"
	"strings"
	"testing"

	"github.com/c65llc/starboard/internal/compapply"
	"github.com/c65llc/starboard/internal/compplan"
	"github.com/c65llc/starboard/internal/project"
)

func fixture() (project.MemFS, map[string]string, []compplan.Comp) {
	sources := map[string]string{"starboard.yaml": "content: docs\n", "docs/screens.yaml": "screens: []\n"}
	files := project.MemFS{}
	for name, data := range sources {
		files[name] = []byte(data)
	}
	comps := []compplan.Comp{{Screen: "plans.first", FormFactor: "phone", URL: "https://figma.com/design/KeyA/Title?node-id=1-2", File: "design/first.png", Width: 20, Height: 10}}
	return files, sources, comps
}

func TestSnapshotShouldCaptureMissingOutputsAndCloneCallerInputs(t *testing.T) {
	files, sources, comps := fixture()
	snapshot, err := compapply.Prepare(context.Background(), files, sources, comps)
	if err != nil {
		t.Fatal(err)
	}
	sources["docs/screens.yaml"] = "caller mutation"
	comps[0].File = "elsewhere.png"
	if err := snapshot.Verify(context.Background()); err != nil {
		t.Fatal(err)
	}
	files["design/first.png"] = []byte("new image")
	err = snapshot.Verify(context.Background())
	var conflict *compapply.ConflictError
	if !errors.As(err, &conflict) || conflict.Path != "design/first.png" || !strings.Contains(err.Error(), "retry") {
		t.Fatalf("added output conflict=%v", err)
	}
}

func TestSnapshotShouldRejectChangedOrRemovedSourcesAndOutputs(t *testing.T) {
	for _, name := range []string{"starboard.yaml", "docs/screens.yaml", "design/first.png"} {
		for _, remove := range []bool{false, true} {
			t.Run(name+map[bool]string{false: "/changed", true: "/removed"}[remove], func(t *testing.T) {
				files, sources, comps := fixture()
				files["design/first.png"] = []byte("original")
				snapshot, err := compapply.Prepare(context.Background(), files, sources, comps)
				if err != nil {
					t.Fatal(err)
				}
				if remove {
					delete(files, name)
				} else {
					files[name] = []byte("newer content")
				}
				err = snapshot.Verify(context.Background())
				var conflict *compapply.ConflictError
				if !errors.As(err, &conflict) || conflict.Path != name {
					t.Fatalf("conflict=%v", err)
				}
			})
		}
	}
}

type brokenFS struct {
	cause error
	calls *int
}

func (files brokenFS) Open(string) (fs.File, error) { *files.calls++; return nil, files.cause }

func TestSnapshotShouldPreflightAllTargetsAndOverlapsBeforeReading(t *testing.T) {
	_, sources, comps := fixture()
	calls := 0
	cause := errors.New("must not read")
	invalid := comps[0]
	invalid.File = "../escape.png"
	if _, err := compapply.Prepare(context.Background(), brokenFS{cause, &calls}, sources, append(comps, invalid)); err == nil || calls != 0 {
		t.Fatalf("invalid preflight calls=%d error=%v", calls, err)
	}
	comps[0].File = "docs/screens.png"
	sources[comps[0].File] = "source"
	if _, err := compapply.Prepare(context.Background(), brokenFS{cause, &calls}, sources, comps); err == nil || calls != 0 {
		t.Fatalf("overlap calls=%d error=%v", calls, err)
	}
}

func TestSnapshotShouldRejectAStaleLoadedSourceBeforeProviderWork(t *testing.T) {
	files, sources, comps := fixture()
	files["docs/screens.yaml"] = []byte("changed after load")
	_, err := compapply.Prepare(context.Background(), files, sources, comps)
	var conflict *compapply.ConflictError
	if !errors.As(err, &conflict) || conflict.Path != "docs/screens.yaml" {
		t.Fatalf("stale source=%v", err)
	}
}

func TestSnapshotShouldRetainFilesystemAndCancellationCauses(t *testing.T) {
	files, sources, comps := fixture()
	calls := 0
	cause := errors.New("read unavailable")
	if _, err := compapply.Prepare(context.Background(), brokenFS{cause, &calls}, sources, comps); !errors.Is(err, cause) || !strings.Contains(err.Error(), cause.Error()) || !strings.Contains(err.Error(), "retry") {
		t.Fatalf("read cause=%v", err)
	}
	canceled, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := compapply.Prepare(canceled, files, sources, comps); !errors.Is(err, context.Canceled) {
		t.Fatalf("canceled prepare=%v", err)
	}
	snapshot, err := compapply.Prepare(context.Background(), files, sources, comps)
	if err != nil {
		t.Fatal(err)
	}
	if err := snapshot.Verify(canceled); !errors.Is(err, context.Canceled) {
		t.Fatalf("canceled verify=%v", err)
	}
}

func TestSnapshotShouldRejectNonPortableSourcePathsBeforeReading(t *testing.T) {
	_, sources, comps := fixture()
	sources[`docs\screens.yaml`] = "bad source"
	calls := 0
	cause := errors.New("must not read")
	if _, err := compapply.Prepare(context.Background(), brokenFS{cause, &calls}, sources, comps); err == nil || calls != 0 {
		t.Fatalf("nonportable source calls=%d error=%v", calls, err)
	}
}

func TestSnapshotShouldRejectMissingConfigurationAndInvalidSourcePaths(t *testing.T) {
	files, sources, comps := fixture()
	for _, invalid := range []map[string]string{nil, {"other.yaml": ""}, {"starboard.yaml": "", "../escape": ""}, {"starboard.yaml": "", ".": ""}} {
		if _, err := compapply.Prepare(context.Background(), files, invalid, comps); err == nil || !strings.Contains(err.Error(), "retry") {
			t.Fatalf("invalid sources accepted %v", invalid)
		}
	}
	var missingContext context.Context
	if _, err := compapply.Prepare(missingContext, files, sources, comps); err == nil {
		t.Fatal("nil context accepted")
	}
	if _, err := compapply.Prepare(context.Background(), nil, sources, comps); err == nil {
		t.Fatal("nil filesystem accepted")
	}
	snapshot, err := compapply.Prepare(context.Background(), files, sources, comps)
	if err != nil {
		t.Fatal(err)
	}
	for _, transaction := range []*compapply.Transaction{nil, {}} {
		if err := transaction.Verify(context.Background()); err == nil {
			t.Fatal("empty transaction verified")
		}
	}
	if err := snapshot.Verify(missingContext); err == nil {
		t.Fatal("nil verification context accepted")
	}
	delete(files, "docs/screens.yaml")
	if _, err := compapply.Prepare(context.Background(), files, sources, comps); err == nil {
		t.Fatal("missing source accepted")
	}
}

type faultFS struct {
	fs.FS
	name   string
	cause  error
	onRead func()
}

func (files faultFS) Open(name string) (fs.File, error) {
	file, err := files.FS.Open(name)
	if err != nil || name != files.name {
		return file, err
	}
	return &faultFile{File: file, cause: files.cause, onRead: files.onRead}, nil
}

type faultFile struct {
	fs.File
	cause  error
	onRead func()
}

func (file *faultFile) Read(data []byte) (int, error) {
	if file.onRead != nil {
		file.onRead()
	}
	if file.cause != nil {
		return 0, file.cause
	}
	return file.File.Read(data)
}
func (file *faultFile) Close() error { return errors.Join(file.File.Close(), file.cause) }

func TestSnapshotShouldBoundReadsAndRetainReadCloseFailures(t *testing.T) {
	files, sources, comps := fixture()
	files["design/first.png"] = bytes.Repeat([]byte("x"), (32<<20)+1)
	if _, err := compapply.Prepare(context.Background(), files, sources, comps); err == nil {
		t.Fatal("oversized snapshot accepted")
	}
	files["design/first.png"] = []byte("original")
	cause := errors.New("fixture file unavailable")
	broken := faultFS{FS: files, name: "design/first.png", cause: cause}
	if _, err := compapply.Prepare(context.Background(), broken, sources, comps); !errors.Is(err, cause) {
		t.Fatalf("read/close error=%v", err)
	}
	reader := &faultFS{FS: files, name: "design/first.png"}
	snapshot, err := compapply.Prepare(context.Background(), reader, sources, comps)
	if err != nil {
		t.Fatal(err)
	}
	reader.cause = cause
	if err := snapshot.Verify(context.Background()); !errors.Is(err, cause) {
		t.Fatalf("verification read/close=%v", err)
	}
}

func TestSnapshotShouldRejectCancellationDuringTheFinalRead(t *testing.T) {
	files, sources, comps := fixture()
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	reader := &faultFS{FS: files, name: "starboard.yaml", onRead: cancel}
	if _, err := compapply.Prepare(ctx, reader, sources, comps); !errors.Is(err, context.Canceled) || !strings.Contains(err.Error(), context.Canceled.Error()) {
		t.Fatalf("late prepare cancellation=%v", err)
	}
	reader.onRead = nil
	snapshot, err := compapply.Prepare(context.Background(), reader, sources, comps)
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel = context.WithCancel(context.Background())
	defer cancel()
	reader.onRead = cancel
	if err := snapshot.Verify(ctx); !errors.Is(err, context.Canceled) {
		t.Fatalf("late verify cancellation=%v", err)
	}
}

func TestSnapshotShouldCaptureSharedOutputsOnceAndVerifyWithoutChanges(t *testing.T) {
	files, sources, comps := fixture()
	files["design/first.png"] = []byte("existing")
	second := comps[0]
	second.FormFactor = "wide"
	comps = append(comps, second)
	snapshot, err := compapply.Prepare(context.Background(), files, sources, comps)
	if err != nil {
		t.Fatal(err)
	}
	if err := snapshot.Verify(context.Background()); err != nil {
		t.Fatal(err)
	}
}
