// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package compapply_test

import (
	"bytes"
	"context"
	"errors"
	"image"
	"image/color"
	"image/png"
	"io/fs"
	"reflect"
	"strings"
	"testing"

	"github.com/c65llc/starboard/internal/compapply"
	"github.com/c65llc/starboard/internal/compplan"
	"github.com/c65llc/starboard/internal/compsync"
	"github.com/c65llc/starboard/internal/osfs"
	"github.com/c65llc/starboard/internal/project"
	"github.com/c65llc/starboard/internal/registry"
)

type recordingWriter struct {
	files      project.MemFS
	written    []string
	failAt     string
	cause      error
	afterWrite func(string)
}

func (writer *recordingWriter) WriteFile(name string, data []byte) error {
	if name == writer.failAt {
		return writer.cause
	}
	if err := writer.files.WriteFile(name, data); err != nil {
		return err
	}
	writer.written = append(writer.written, name)
	if writer.afterWrite != nil {
		writer.afterWrite(name)
	}
	return nil
}

func writeFixture(t *testing.T) (*compapply.Transaction, project.MemFS, compsync.Change) {
	t.Helper()
	transaction, files, change := planningFixture(t)
	var imageBytes bytes.Buffer
	if err := png.Encode(&imageBytes, image.NewNRGBA(image.Rect(0, 0, 20, 10))); err != nil {
		t.Fatal(err)
	}
	change.PNG = imageBytes.Bytes()
	return transaction, files, change
}

func TestApplyShouldCommitOriginalPNGBeforeRecordingItsVersion(t *testing.T) {
	transaction, files, change := writeFixture(t)
	writer := &recordingWriter{files: files}
	result, err := transaction.Apply(context.Background(), writer, []compsync.Change{change})
	expected := []string{change.Comp.File, "docs/screens.yaml"}
	if err != nil || !reflect.DeepEqual(result.Written, expected) || !reflect.DeepEqual(writer.written, expected) {
		t.Fatalf("result=%v writes=%v error=%v", result, writer.written, err)
	}
	if !bytes.Equal(files[change.Comp.File], change.PNG) {
		t.Fatal("original staged PNG changed")
	}
	parsed, diagnostics := registry.Parse(files["docs/screens.yaml"])
	if len(diagnostics) != 0 || parsed.Screens["plans.first"].Comp.Figma["phone.large"].Version != change.Version {
		t.Fatalf("recorded version diagnostics=%v", diagnostics)
	}
}

func TestApplyShouldRejectInitialSourceOrOutputEditsWithoutWriting(t *testing.T) {
	for _, name := range []string{"docs/screens.yaml", "starboard.yaml", "design/first.png"} {
		t.Run(name, func(t *testing.T) {
			transaction, files, change := writeFixture(t)
			files[name] = []byte("newer human content")
			writer := &recordingWriter{files: files}
			result, err := transaction.Apply(context.Background(), writer, []compsync.Change{change})
			var conflict *compapply.ConflictError
			if !errors.As(err, &conflict) || conflict.Path != name || len(result.Written) != 0 || len(writer.written) != 0 || string(files[name]) != "newer human content" {
				t.Fatalf("result=%v error=%v", result, err)
			}
		})
	}
}

func TestApplyShouldReportOnlyCompletedWritesWhenAWriteFails(t *testing.T) {
	for _, failAt := range []string{"design/first.png", "docs/screens.yaml"} {
		t.Run(failAt, func(t *testing.T) {
			transaction, files, change := writeFixture(t)
			original := string(files["docs/screens.yaml"])
			cause := errors.New("fixture disk write unavailable")
			writer := &recordingWriter{files: files, failAt: failAt, cause: cause}
			result, err := transaction.Apply(context.Background(), writer, []compsync.Change{change})
			if !errors.Is(err, cause) || !strings.Contains(err.Error(), failAt) || !strings.Contains(err.Error(), "retry") || !reflect.DeepEqual(result.Written, writer.written) {
				t.Fatalf("result=%v writes=%v error=%v", result, writer.written, err)
			}
			expected := 0
			if failAt == "docs/screens.yaml" {
				expected = 1
			}
			if len(result.Written) != expected || string(files["docs/screens.yaml"]) != original {
				t.Fatalf("inaccurate partial writes=%v", result)
			}
		})
	}
}

func TestApplyShouldStopVersionRecordingAfterCancellationOrANewerEdit(t *testing.T) {
	for _, edit := range []string{"source", "output", "cancel"} {
		t.Run(edit, func(t *testing.T) {
			transaction, files, change := writeFixture(t)
			original := string(files["docs/screens.yaml"])
			ctx, cancel := context.WithCancel(context.Background())
			defer cancel()
			writer := &recordingWriter{files: files, afterWrite: func(name string) {
				if name != change.Comp.File {
					return
				}
				switch edit {
				case "source":
					files["docs/screens.yaml"] = []byte("newer human source")
				case "output":
					files[name] = []byte("newer human PNG")
				case "cancel":
					cancel()
				}
			}}
			result, err := transaction.Apply(ctx, writer, []compsync.Change{change})
			if err == nil || len(result.Written) != 1 || result.Written[0] != change.Comp.File {
				t.Fatalf("partial result=%v error=%v", result, err)
			}
			switch edit {
			case "source":
				if string(files["docs/screens.yaml"]) != "newer human source" {
					t.Fatal("new source overwritten")
				}
			case "output":
				if string(files[change.Comp.File]) != "newer human PNG" || string(files["docs/screens.yaml"]) != original {
					t.Fatal("new PNG overwritten or version prematurely recorded")
				}
			case "cancel":
				if !errors.Is(err, context.Canceled) || string(files["docs/screens.yaml"]) != original {
					t.Fatalf("canceled write=%v", err)
				}
			}
		})
	}
}

func TestApplyShouldOmitAlreadyCommittedIdenticalBytes(t *testing.T) {
	transaction, files, change := writeFixture(t)
	writer := &recordingWriter{files: files}
	if _, err := transaction.Apply(context.Background(), writer, []compsync.Change{change}); err != nil {
		t.Fatal(err)
	}
	sources := map[string]string{"starboard.yaml": string(files["starboard.yaml"]), "docs/screens.yaml": string(files["docs/screens.yaml"])}
	change.Comp.Version = change.Version
	transaction, err := compapply.Prepare(context.Background(), files, sources, []compplan.Comp{change.Comp})
	if err != nil {
		t.Fatal(err)
	}
	writer.written = nil
	result, err := transaction.Apply(context.Background(), writer, []compsync.Change{change})
	if err != nil || len(result.Written) != 0 || len(writer.written) != 0 {
		t.Fatalf("idempotent result=%v error=%v", result, err)
	}
}

func TestApplyShouldRejectInvalidSetupOrPlansWithoutWrites(t *testing.T) {
	transaction, files, change := writeFixture(t)
	writer := &recordingWriter{files: files}
	var missingContext context.Context
	if result, err := transaction.Apply(missingContext, writer, []compsync.Change{change}); err == nil || !strings.Contains(err.Error(), "context") || len(result.Written) != 0 {
		t.Fatalf("missing context result=%v error=%v", result, err)
	}
	if result, err := transaction.Apply(context.Background(), nil, []compsync.Change{change}); err == nil || !strings.Contains(err.Error(), "writer") || len(result.Written) != 0 {
		t.Fatalf("missing writer result=%v error=%v", result, err)
	}
	canceled, cancel := context.WithCancel(context.Background())
	cancel()
	if result, err := transaction.Apply(canceled, writer, []compsync.Change{change}); !errors.Is(err, context.Canceled) || len(result.Written) != 0 {
		t.Fatalf("canceled result=%v error=%v", result, err)
	}
	invalid := change
	invalid.Comp.File = "unselected.png"
	result, err := transaction.Apply(context.Background(), writer, []compsync.Change{invalid})
	var planning *compapply.PlanError
	if !errors.As(err, &planning) || len(result.Written) != 0 || len(writer.written) != 0 {
		t.Fatalf("invalid plan result=%v error=%v", result, err)
	}
	result, err = transaction.Apply(context.Background(), writer, nil)
	if err != nil || len(result.Written) != 0 || len(writer.written) != 0 {
		t.Fatalf("empty changes result=%v error=%v", result, err)
	}
}

func TestApplyShouldRecheckAnOutputChangedDuringInitialVerification(t *testing.T) {
	_, files, change := writeFixture(t)
	sources := map[string]string{"starboard.yaml": string(files["starboard.yaml"]), "docs/screens.yaml": string(files["docs/screens.yaml"])}
	reader := &faultFS{FS: files, name: "starboard.yaml"}
	transaction, err := compapply.Prepare(context.Background(), reader, sources, []compplan.Comp{change.Comp})
	if err != nil {
		t.Fatal(err)
	}
	changed := false
	reader.onRead = func() {
		if !changed {
			changed = true
			files[change.Comp.File] = []byte("newer human image")
		}
	}
	writer := &recordingWriter{files: files}
	result, err := transaction.Apply(context.Background(), writer, []compsync.Change{change})
	var conflict *compapply.ConflictError
	if !errors.As(err, &conflict) || conflict.Path != change.Comp.File || len(result.Written) != 0 || len(writer.written) != 0 || string(files[change.Comp.File]) != "newer human image" {
		t.Fatalf("late initial edit result=%v error=%v", result, err)
	}
}

func twoWriteTargets(t *testing.T) (*compapply.Transaction, project.MemFS, []compsync.Change) {
	t.Helper()
	_, files, first := writeFixture(t)
	second := first
	second.Comp.FormFactor = "tablet"
	second.Comp.File = "design/second.png"
	second.Comp.URL = "https://figma.com/design/KeyA/Second?node-id=2-3"
	source := strings.Replace(string(files["docs/screens.yaml"]), "tablet: design/legacy.png # Keep the legacy note.", `tablet: {figma: "https://figma.com/design/KeyA/Second?node-id=2-3", file: design/second.png, version: "1"}`, 1)
	files["docs/screens.yaml"] = []byte(source)
	files["starboard.yaml"] = append(files["starboard.yaml"], []byte("  tablet: {width: 20, height: 10}\n")...)
	transaction := reprepare(t, files, []compplan.Comp{first.Comp, second.Comp})
	return transaction, files, []compsync.Change{first, second}
}

func TestApplyShouldRecheckSourcesAndTheNextOutputBetweenPNGWrites(t *testing.T) {
	for _, edit := range []string{"source", "next output"} {
		t.Run(edit, func(t *testing.T) {
			transaction, files, changes := twoWriteTargets(t)
			original := string(files["docs/screens.yaml"])
			writer := &recordingWriter{files: files, afterWrite: func(name string) {
				if name != changes[0].Comp.File {
					return
				}
				if edit == "source" {
					files["docs/screens.yaml"] = []byte("newer source")
				} else {
					files[changes[1].Comp.File] = []byte("newer next image")
				}
			}}
			result, err := transaction.Apply(context.Background(), writer, changes)
			var conflict *compapply.ConflictError
			if !errors.As(err, &conflict) || len(result.Written) != 1 || result.Written[0] != changes[0].Comp.File {
				t.Fatalf("between writes result=%v error=%v", result, err)
			}
			if edit == "source" {
				if string(files["docs/screens.yaml"]) != "newer source" {
					t.Fatal("newer source overwritten")
				}
			} else {
				if string(files[changes[1].Comp.File]) != "newer next image" || string(files["docs/screens.yaml"]) != original {
					t.Fatal("newer output overwritten or version recorded")
				}
			}
		})
	}
}

func TestApplyShouldCommitEveryPNGBeforeRegistryAndReportSecondPNGFailure(t *testing.T) {
	transaction, files, changes := twoWriteTargets(t)
	original := string(files["docs/screens.yaml"])
	cause := errors.New("second output unavailable")
	writer := &recordingWriter{files: files, failAt: changes[1].Comp.File, cause: cause}
	result, err := transaction.Apply(context.Background(), writer, changes)
	if !errors.Is(err, cause) || len(result.Written) != 1 || result.Written[0] != changes[0].Comp.File || string(files["docs/screens.yaml"]) != original {
		t.Fatalf("second failure result=%v error=%v", result, err)
	}
	transaction, files, changes = twoWriteTargets(t)
	writer = &recordingWriter{files: files}
	result, err = transaction.Apply(context.Background(), writer, changes)
	if err != nil || !reflect.DeepEqual(result.Written, []string{changes[0].Comp.File, changes[1].Comp.File, "docs/screens.yaml"}) {
		t.Fatalf("batch result=%v error=%v", result, err)
	}
}

func TestApplyShouldDetectANewerImageAfterTheLastWriteWithoutAVersionChange(t *testing.T) {
	transaction, files, change := writeFixture(t)
	writer := &recordingWriter{files: files}
	if _, err := transaction.Apply(context.Background(), writer, []compsync.Change{change}); err != nil {
		t.Fatal(err)
	}
	change.Comp.Version = change.Version
	sources := map[string]string{"starboard.yaml": string(files["starboard.yaml"]), "docs/screens.yaml": string(files["docs/screens.yaml"])}
	transaction, err := compapply.Prepare(context.Background(), files, sources, []compplan.Comp{change.Comp})
	if err != nil {
		t.Fatal(err)
	}
	picture := image.NewNRGBA(image.Rect(0, 0, 20, 10))
	picture.SetNRGBA(0, 0, color.NRGBA{R: 1, A: 255})
	var imageBytes bytes.Buffer
	if err := png.Encode(&imageBytes, picture); err != nil {
		t.Fatal(err)
	}
	change.PNG = imageBytes.Bytes()
	writer = &recordingWriter{files: files, afterWrite: func(name string) {
		if name == change.Comp.File {
			files[name] = []byte("newer human image")
		}
	}}
	result, err := transaction.Apply(context.Background(), writer, []compsync.Change{change})
	var conflict *compapply.ConflictError
	if !errors.As(err, &conflict) || conflict.Path != change.Comp.File || len(result.Written) != 1 || string(files[change.Comp.File]) != "newer human image" {
		t.Fatalf("final image edit result=%v error=%v", result, err)
	}
}

func TestApplyShouldRetainCompletedWritesWhenCancellationFollowsRegistryCommit(t *testing.T) {
	transaction, files, change := writeFixture(t)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	writer := &recordingWriter{files: files, afterWrite: func(name string) {
		if name == "docs/screens.yaml" {
			cancel()
		}
	}}
	result, err := transaction.Apply(ctx, writer, []compsync.Change{change})
	if !errors.Is(err, context.Canceled) || len(result.Written) != 2 || !reflect.DeepEqual(result.Written, writer.written) {
		t.Fatalf("completed cancellation result=%v error=%v", result, err)
	}
	parsed, diagnostics := registry.Parse(files["docs/screens.yaml"])
	if len(diagnostics) != 0 || parsed.Screens["plans.first"].Comp.Figma["phone.large"].Version != change.Version {
		t.Fatal("completed registry write was incorrectly rolled back")
	}
}

// caseInsensitiveProject uses real atomic replacements with deterministic case
// folding, so the regression also runs on case-sensitive Linux CI filesystems.
type caseInsensitiveProject struct {
	*osfs.Dir
	written    []string
	afterWrite func(string)
	aliasCause error
}

func (files *caseInsensitiveProject) Open(name string) (fs.File, error) {
	return files.Dir.Open(strings.ToLower(name))
}

func (files *caseInsensitiveProject) WriteFile(name string, data []byte) error {
	if err := files.Dir.WriteFile(strings.ToLower(name), data); err != nil {
		return err
	}
	files.written = append(files.written, name)
	if files.afterWrite != nil {
		files.afterWrite(name)
	}
	return nil
}

func (files *caseInsensitiveProject) SameFile(first, second string) (bool, error) {
	if files.aliasCause != nil {
		return false, files.aliasCause
	}
	return files.Dir.SameFile(strings.ToLower(first), strings.ToLower(second))
}

func caseAliasFixture(t *testing.T) (*compapply.Transaction, *caseInsensitiveProject, []compsync.Change) {
	t.Helper()
	_, original, first := writeFixture(t)
	first.Comp.File = "Design/First.PNG"
	second := first
	second.Comp.Screen = "plans.second"
	second.Comp.File = "design/first.png"
	source := strings.Replace(string(original["docs/screens.yaml"]), "file: design/first.png", "file: Design/First.PNG", 1)
	source += "  plans.second:\n    title: Second\n    area: plans\n    presentation: root\n    comp:\n      phone.large:\n        figma: \"" + second.Comp.URL + "\"\n        file: design/first.png\n        version: \"1\"\n"
	sources := map[string]string{"starboard.yaml": string(original["starboard.yaml"]), "docs/screens.yaml": source}
	directory, err := osfs.Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := directory.Close(); err != nil {
			t.Error(err)
		}
	})
	files := &caseInsensitiveProject{Dir: directory}
	for name, data := range sources {
		if err := directory.WriteFile(name, []byte(data)); err != nil {
			t.Fatal(err)
		}
	}
	if err := directory.WriteFile("design/first.png", []byte("old PNG")); err != nil {
		t.Fatal(err)
	}
	transaction, err := compapply.Prepare(context.Background(), files, sources, []compplan.Comp{first.Comp, second.Comp})
	if err != nil {
		t.Fatal(err)
	}
	return transaction, files, []compsync.Change{first, second}
}

func TestApplyShouldAdvanceAliasedOutputStateWithoutInventingCompletedWrites(t *testing.T) {
	transaction, files, changes := caseAliasFixture(t)
	result, err := transaction.Apply(context.Background(), files, changes)
	expected := []string{"Design/First.PNG", "docs/screens.yaml"}
	if err != nil || !reflect.DeepEqual(result.Written, expected) || !reflect.DeepEqual(files.written, expected) {
		t.Fatalf("result=%v writes=%v error=%v", result, files.written, err)
	}
	data, err := fs.ReadFile(files, "docs/screens.yaml")
	if err != nil {
		t.Fatal(err)
	}
	parsed, diagnostics := registry.Parse(data)
	if len(diagnostics) != 0 {
		t.Fatal(diagnostics)
	}
	for _, change := range changes {
		comp := parsed.Screens[change.Comp.Screen].Comp.Figma[change.Comp.FormFactor]
		if comp.Version != change.Version || comp.File != change.Comp.File {
			t.Fatalf("authored source lost: %+v", comp)
		}
		data, err := fs.ReadFile(files, change.Comp.File)
		if err != nil || !bytes.Equal(data, change.PNG) {
			t.Fatalf("PNG=%x error=%v", data, err)
		}
	}
}

func TestApplyShouldPreserveHumanAliasEditsAndOriginalAliasErrors(t *testing.T) {
	for _, scenario := range []string{"newer edit", "identity failure"} {
		t.Run(scenario, func(t *testing.T) {
			transaction, files, changes := caseAliasFixture(t)
			before, err := fs.ReadFile(files, "docs/screens.yaml")
			if err != nil {
				t.Fatal(err)
			}
			cause := errors.New("fixture identity metadata unavailable")
			files.afterWrite = func(name string) {
				if name == "docs/screens.yaml" {
					return
				}
				if scenario == "newer edit" {
					if err := files.Dir.WriteFile("design/first.png", []byte("human edit")); err != nil {
						t.Fatal(err)
					}
				} else {
					files.aliasCause = cause
				}
			}
			result, err := transaction.Apply(context.Background(), files, changes)
			if err == nil || !reflect.DeepEqual(result.Written, []string{"Design/First.PNG"}) || !reflect.DeepEqual(result.Written, files.written) {
				t.Fatalf("result=%v error=%v", result, err)
			}
			if scenario == "identity failure" && !errors.Is(err, cause) {
				t.Fatalf("lost cause: %v", err)
			}
			if scenario == "newer edit" {
				data, readErr := fs.ReadFile(files, "design/first.png")
				if readErr != nil || string(data) != "human edit" {
					t.Fatalf("human edit=%q error=%v", data, readErr)
				}
			}
			after, readErr := fs.ReadFile(files, "docs/screens.yaml")
			if readErr != nil || !bytes.Equal(before, after) {
				t.Fatalf("registry advanced: %q error=%v", after, readErr)
			}
		})
	}
}

type caseSensitiveProject struct{ project.MemFS }

func (files caseSensitiveProject) SameFile(first, second string) (bool, error) {
	return first == second, nil
}

func TestApplyShouldWriteDistinctCaseSensitiveOutputsIndependently(t *testing.T) {
	_, insensitive, changes := caseAliasFixture(t)
	sources := map[string]string{}
	files := caseSensitiveProject{MemFS: project.MemFS{}}
	for _, name := range []string{"starboard.yaml", "docs/screens.yaml"} {
		data, err := fs.ReadFile(insensitive, name)
		if err != nil {
			t.Fatal(err)
		}
		sources[name] = string(data)
		files.MemFS[name] = data
	}
	for index, change := range changes {
		files.MemFS[change.Comp.File] = []byte{byte(index)}
	}
	transaction, err := compapply.Prepare(context.Background(), files, sources, []compplan.Comp{changes[0].Comp, changes[1].Comp})
	if err != nil {
		t.Fatal(err)
	}
	writer := &recordingWriter{files: files.MemFS}
	result, err := transaction.Apply(context.Background(), writer, changes)
	expected := []string{"Design/First.PNG", "design/first.png", "docs/screens.yaml"}
	if err != nil || !reflect.DeepEqual(result.Written, expected) || !reflect.DeepEqual(writer.written, expected) {
		t.Fatalf("result=%v writes=%v error=%v", result, writer.written, err)
	}
	for _, change := range changes {
		if !bytes.Equal(files.MemFS[change.Comp.File], change.PNG) {
			t.Fatalf("independent PNG not written: %s", change.Comp.File)
		}
	}
}
