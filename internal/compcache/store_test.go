// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package compcache_test

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"hash/crc32"
	"image"
	"image/color"
	"image/png"
	"io"
	"io/fs"
	"strings"
	"testing"

	"github.com/c65llc/starboard/internal/compcache"
	"github.com/c65llc/starboard/internal/compplan"
	"github.com/c65llc/starboard/internal/project"
)

func fixturePNG(t *testing.T) []byte {
	t.Helper()
	var buffer bytes.Buffer
	if err := png.Encode(&buffer, image.NewNRGBA(image.Rect(0, 0, 20, 10))); err != nil {
		t.Fatal(err)
	}
	return buffer.Bytes()
}
func fixtureComp() compplan.Comp {
	return compplan.Comp{Screen: "plans.first", FormFactor: "phone", URL: "https://figma.com/design/KeyA/Title?node-id=1-2", File: "docs/first.png", Width: 20, Height: 10}
}

func TestStoreShouldRecordOnlyFingerprintsAndReuseUnchangedCommittedImages(t *testing.T) {
	comp := fixtureComp()
	files := project.MemFS{comp.File: fixturePNG(t)}
	store := compcache.Store{Files: files}
	ctx := context.Background()
	if hit, err := store.Reusable(ctx, comp, "v2"); hit || err != nil {
		t.Fatalf("cold hit=%v error=%v", hit, err)
	}
	if err := store.Record(ctx, files, []compcache.Entry{{Comp: comp, Version: "v2", ExpectedImageDigest: fixtureImageDigest(t)}}); err != nil {
		t.Fatal(err)
	}
	data := files[".starboard/figma-comps.json"]
	if !bytes.Contains(data, []byte(`"version": 1`)) || bytes.Contains(data, []byte("figma.com")) || bytes.Contains(data, []byte("KeyA")) || bytes.Contains(data, files[comp.File]) {
		t.Fatalf("unexpected cache %s", data)
	}
	if hit, err := store.Reusable(ctx, comp, "v2"); !hit || err != nil {
		t.Fatalf("warm hit=%v error=%v", hit, err)
	}
	alias := comp
	alias.URL = "https://www.figma.com/file/KeyA/Other?node-id=1%3A2"
	if hit, err := store.Reusable(ctx, alias, "v2"); !hit || err != nil {
		t.Fatalf("cosmetic hit=%v error=%v", hit, err)
	}
	for _, changed := range []compplan.Comp{func() compplan.Comp { c := comp; c.Width = 19; return c }(), func() compplan.Comp { c := comp; c.URL = "https://figma.com/design/KeyA/Title?node-id=2-3"; return c }()} {
		if hit, err := store.Reusable(ctx, changed, "v2"); hit || err != nil {
			t.Fatalf("changed hit=%v error=%v", hit, err)
		}
	}
	if hit, err := store.Reusable(ctx, comp, "v3"); hit || err != nil {
		t.Fatalf("version hit=%v error=%v", hit, err)
	}
	changed := append([]byte(nil), files[comp.File]...)
	changed[len(changed)-1] ^= 1
	files[comp.File] = changed
	if hit, err := store.Reusable(ctx, comp, "v2"); hit || err == nil {
		t.Fatalf("corrupt image hit=%v error=%v", hit, err)
	}
}

func TestStoreShouldPreserveOtherTargetsAndTreatMissingOutputAsAMiss(t *testing.T) {
	first := fixtureComp()
	second := first
	second.Screen = "plans.second"
	second.File = "docs/second.png"
	files := project.MemFS{first.File: fixturePNG(t), second.File: fixturePNG(t)}
	store := compcache.Store{Files: files}
	ctx := context.Background()
	for _, comp := range []compplan.Comp{first, second} {
		if err := store.Record(ctx, files, []compcache.Entry{{Comp: comp, Version: "v2", ExpectedImageDigest: fixtureImageDigest(t)}}); err != nil {
			t.Fatal(err)
		}
	}
	for _, comp := range []compplan.Comp{first, second} {
		if hit, err := store.Reusable(ctx, comp, "v2"); !hit || err != nil {
			t.Fatalf("preserved hit=%v error=%v", hit, err)
		}
	}
	delete(files, first.File)
	if hit, err := store.Reusable(ctx, first, "v2"); hit || err != nil {
		t.Fatalf("missing output hit=%v error=%v", hit, err)
	}
}

type failingFS struct{ cause error }

func (files failingFS) Open(string) (fs.File, error) { return nil, files.cause }

type failingWriter struct{ cause error }

func (writer failingWriter) WriteFile(string, []byte) error { return writer.cause }

func TestStoreShouldRetainCacheReadAndWriteFailureCauses(t *testing.T) {
	cause := errors.New("fixture cache unavailable")
	comp := fixtureComp()
	ctx := context.Background()
	broken := compcache.Store{Files: failingFS{cause}}
	if hit, err := broken.Reusable(ctx, comp, "v2"); hit || !errors.Is(err, cause) {
		t.Fatalf("read hit=%v error=%v", hit, err)
	}
	files := project.MemFS{comp.File: fixturePNG(t)}
	store := compcache.Store{Files: files}
	if err := store.Record(ctx, failingWriter{cause}, []compcache.Entry{{Comp: comp, Version: "v2", ExpectedImageDigest: fixtureImageDigest(t)}}); !errors.Is(err, cause) {
		t.Fatalf("write error=%v", err)
	}
	for _, data := range []string{`{`, `{"version":2,"entries":{}}`, `{"version":1,"entries":{}} trailing`, strings.Repeat(" ", 1048577)} {
		files[".starboard/figma-comps.json"] = []byte(data)
		hit, err := store.Reusable(ctx, comp, "v2")
		var cacheError *compcache.CacheError
		if hit || !errors.As(err, &cacheError) || !strings.Contains(err.Error(), "retry") {
			t.Fatalf("malformed hit=%v error=%v", hit, err)
		}
	}
}

func TestStoreShouldPreflightInputsAndCancellationBeforeReading(t *testing.T) {
	cause := errors.New("filesystem should not be read")
	store := compcache.Store{Files: failingFS{cause}}
	comp := fixtureComp()
	comp.File = "../escape.png"
	if hit, err := store.Reusable(context.Background(), comp, "v2"); hit || err == nil || errors.Is(err, cause) {
		t.Fatalf("invalid input hit=%v error=%v", hit, err)
	}
	if err := store.Record(context.Background(), failingWriter{cause}, []compcache.Entry{{Comp: comp, Version: "v2", ExpectedImageDigest: fixtureImageDigest(t)}}); err == nil || errors.Is(err, cause) {
		t.Fatalf("invalid record=%v", err)
	}
	canceled, cancel := context.WithCancel(context.Background())
	cancel()
	if hit, err := store.Reusable(canceled, fixtureComp(), "v2"); hit || !errors.Is(err, context.Canceled) {
		t.Fatalf("cancel hit=%v error=%v", hit, err)
	}
	if hit, err := store.Reusable(nil, fixtureComp(), "v2"); hit || err == nil { //nolint:staticcheck // Exercise the public boundary's invalid-context refusal.
		t.Fatalf("nil context hit=%v error=%v", hit, err)
	}
	if hit, err := (compcache.Store{}).Reusable(context.Background(), fixtureComp(), "v2"); hit || err == nil {
		t.Fatalf("nil FS hit=%v error=%v", hit, err)
	}
	if err := store.Record(context.Background(), nil, nil); err == nil {
		t.Fatal("nil writer accepted")
	}
	if err := store.Record(context.Background(), failingWriter{cause}, nil); err != nil {
		t.Fatalf("empty record=%v", err)
	}
	if err := store.Record(context.Background(), failingWriter{cause}, []compcache.Entry{{Comp: fixtureComp(), Version: "v2", ExpectedImageDigest: fixtureImageDigest(t)}}); !errors.Is(err, cause) {
		t.Fatalf("record cache read=%v", err)
	}
}

func TestStoreShouldRejectMalformedFingerprintsAndUnsupportedCacheShapes(t *testing.T) {
	comp := fixtureComp()
	files := project.MemFS{comp.File: fixturePNG(t)}
	store := compcache.Store{Files: files}
	for _, data := range []string{`{"version":1,"entries":null}`, `{"version":1,"entries":{},"unknown":true}`, `{"version":1,"entries":{}} {}`, `{"version":1,"entries":{"a":"short"}}`, `{"version":1,"entries":{"a":"` + strings.Repeat("z", 64) + `"}}`} {
		files[".starboard/figma-comps.json"] = []byte(data)
		if err := store.Record(context.Background(), files, []compcache.Entry{{Comp: comp, Version: "v2", ExpectedImageDigest: fixtureImageDigest(t)}}); err == nil {
			t.Fatalf("malformed cache accepted %s", data)
		}
	}
}

func TestStoreShouldBoundImagesAndRejectInsufficientDecodedDimensions(t *testing.T) {
	comp := fixtureComp()
	files := project.MemFS{comp.File: fixturePNG(t)}
	store := compcache.Store{Files: files}
	ctx := context.Background()
	if err := store.Record(ctx, files, []compcache.Entry{{Comp: comp, Version: "v2", ExpectedImageDigest: fixtureImageDigest(t)}}); err != nil {
		t.Fatal(err)
	}
	original := append([]byte(nil), files[comp.File]...)
	files[comp.File] = []byte("not a PNG")
	if hit, err := store.Reusable(ctx, comp, "v2"); hit || err == nil {
		t.Fatalf("invalid PNG hit=%v error=%v", hit, err)
	}
	files[comp.File] = original
	larger := comp
	larger.Width++
	if err := store.Record(ctx, files, []compcache.Entry{{Comp: larger, Version: "v2", ExpectedImageDigest: fixtureImageDigest(t)}}); err == nil {
		t.Fatal("undersized PNG recorded")
	}
	oversized := append([]byte(nil), original...)
	binary.BigEndian.PutUint32(oversized[16:20], 6000)
	binary.BigEndian.PutUint32(oversized[20:24], 6000)
	binary.BigEndian.PutUint32(oversized[29:33], crc32.ChecksumIEEE(oversized[12:29]))
	files[comp.File] = oversized
	if err := store.Record(ctx, files, []compcache.Entry{{Comp: comp, Version: "v2", ExpectedImageDigest: fixtureImageDigest(t)}}); err == nil || !strings.Contains(err.Error(), "dimensions") {
		t.Fatalf("pixel limit=%v", err)
	}
	files[comp.File] = bytes.Repeat([]byte("x"), (32<<20)+1)
	if err := store.Record(ctx, files, []compcache.Entry{{Comp: comp, Version: "v2", ExpectedImageDigest: fixtureImageDigest(t)}}); err == nil || !strings.Contains(err.Error(), "size limit") {
		t.Fatalf("byte limit=%v", err)
	}
	delete(files, comp.File)
	if err := store.Record(ctx, files, []compcache.Entry{{Comp: comp, Version: "v2", ExpectedImageDigest: fixtureImageDigest(t)}}); !errors.Is(err, fs.ErrNotExist) {
		t.Fatalf("missing PNG=%v", err)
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

func TestStoreShouldPreserveReadCloseFailuresAndLateCancellation(t *testing.T) {
	comp := fixtureComp()
	files := project.MemFS{comp.File: fixturePNG(t)}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	cause := io.ErrUnexpectedEOF
	broken := compcache.Store{Files: faultFS{FS: files, name: comp.File, cause: cause}}
	if err := broken.Record(context.Background(), files, []compcache.Entry{{Comp: comp, Version: "v2", ExpectedImageDigest: fixtureImageDigest(t)}}); !errors.Is(err, cause) {
		t.Fatalf("read/close cause=%v", err)
	}
	late := compcache.Store{Files: faultFS{FS: files, name: comp.File, onRead: cancel}}
	if err := late.Record(ctx, files, []compcache.Entry{{Comp: comp, Version: "v2", ExpectedImageDigest: fixtureImageDigest(t)}}); !errors.Is(err, context.Canceled) {
		t.Fatalf("late cancellation=%v", err)
	}
	if _, exists := files[".starboard/figma-comps.json"]; exists {
		t.Fatal("cache written after cancellation")
	}
}

func TestStoreShouldRefuseAnOversizedEncodedCache(t *testing.T) {
	comp := fixtureComp()
	comp.Screen = strings.Repeat("a", 1048576)
	files := project.MemFS{comp.File: fixturePNG(t)}
	store := compcache.Store{Files: files}
	if err := store.Record(context.Background(), files, []compcache.Entry{{Comp: comp, Version: "v2", ExpectedImageDigest: fixtureImageDigest(t)}}); err == nil || !strings.Contains(err.Error(), "size limit") {
		t.Fatalf("encoded size=%v", err)
	}
	if _, exists := files[".starboard/figma-comps.json"]; exists {
		t.Fatal("oversized cache written")
	}
}

func TestStoreShouldRejectAReuseCompletedAfterCancellation(t *testing.T) {
	comp := fixtureComp()
	files := project.MemFS{comp.File: fixturePNG(t)}
	store := compcache.Store{Files: files}
	if err := store.Record(context.Background(), files, []compcache.Entry{{Comp: comp, Version: "v2", ExpectedImageDigest: fixtureImageDigest(t)}}); err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	late := compcache.Store{Files: faultFS{FS: files, name: comp.File, onRead: cancel}}
	if hit, err := late.Reusable(ctx, comp, "v2"); hit || !errors.Is(err, context.Canceled) {
		t.Fatalf("late reuse hit=%v error=%v", hit, err)
	}
}

func fixtureImageDigest(t *testing.T) string {
	t.Helper()
	digest := sha256.Sum256(fixturePNG(t))
	return hex.EncodeToString(digest[:])
}

func TestStoreShouldRefuseToCacheAnImageChangedAfterThePrimaryWrite(t *testing.T) {
	comp := fixtureComp()
	files := project.MemFS{comp.File: fixturePNG(t)}
	store := compcache.Store{Files: files}
	ctx := context.Background()
	entry := compcache.Entry{Comp: comp, Version: "v2", ExpectedImageDigest: fixtureImageDigest(t)}
	if err := store.Record(ctx, files, []compcache.Entry{entry}); err != nil {
		t.Fatal(err)
	}
	originalCache := append([]byte(nil), files[".starboard/figma-comps.json"]...)
	edited := image.NewNRGBA(image.Rect(0, 0, 20, 10))
	edited.SetNRGBA(0, 0, color.NRGBA{R: 1, A: 255})
	var imageBytes bytes.Buffer
	if err := png.Encode(&imageBytes, edited); err != nil {
		t.Fatal(err)
	}
	files[comp.File] = imageBytes.Bytes()
	err := store.Record(ctx, files, []compcache.Entry{entry})
	var cacheError *compcache.CacheError
	if !errors.As(err, &cacheError) || !strings.Contains(err.Error(), "staged") {
		t.Fatalf("changed PNG recorded as provider output: %v", err)
	}
	if !bytes.Equal(files[comp.File], imageBytes.Bytes()) || !bytes.Equal(files[".starboard/figma-comps.json"], originalCache) {
		t.Fatal("cache mismatch changed the human image or earlier cache")
	}
	if hit, err := store.Reusable(ctx, comp, "v2"); hit || err != nil {
		t.Fatalf("human edit cache hit=%v error=%v", hit, err)
	}
}

func TestStoreShouldValidateTheStagedDigestBeforeFilesystemAccess(t *testing.T) {
	cause := errors.New("filesystem must not be read")
	store := compcache.Store{Files: failingFS{cause}}
	for _, digest := range []string{"", "short", strings.Repeat("z", 64)} {
		entry := compcache.Entry{Comp: fixtureComp(), Version: "v2", ExpectedImageDigest: digest}
		err := store.Record(context.Background(), failingWriter{cause}, []compcache.Entry{entry})
		if err == nil || errors.Is(err, cause) || !strings.Contains(err.Error(), "staged PNG digest") {
			t.Fatalf("invalid staged digest=%v", err)
		}
	}
}
