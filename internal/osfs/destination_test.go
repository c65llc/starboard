// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package osfs

import (
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"testing"
)

func TestDestinationConflictsShouldCompareReplacementSlotsWithoutWriting(t *testing.T) {
	directory, err := Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = directory.Close() }()
	if err := directory.WriteFile("designs/first.png", []byte("designer bytes")); err != nil {
		t.Fatal(err)
	}
	for _, test := range []struct {
		first, second string
		want          bool
	}{
		{"designs/first.png", "designs/first.png", true},
		{"designs/first.png", "designs/FIRST.PNG", true},
		{"designs/first.png", "designs/second.png", false},
		{"missing/nested/first.png", "missing/nested/first.png", true},
		{"missing/nested/first.png", "missing/other/first.png", false},
		{"designs/new.png", "missing/new.png", false},
	} {
		got, err := directory.DestinationConflicts(test.first, test.second)
		if err != nil || got != test.want {
			t.Fatalf("%s / %s = %v, %v; want %v", test.first, test.second, got, err, test.want)
		}
	}
	data, err := fs.ReadFile(directory, "designs/first.png")
	if err != nil || string(data) != "designer bytes" {
		t.Fatalf("comparison changed file %q, %v", data, err)
	}
}

func TestDestinationConflictsShouldRejectInvalidOrUnreadableParents(t *testing.T) {
	directory, err := Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	for _, names := range [][2]string{{"../escape.png", "file.png"}, {"file.png", "../escape.png"}} {
		if _, err := directory.DestinationConflicts(names[0], names[1]); !errors.Is(err, fs.ErrInvalid) {
			t.Fatalf("invalid path=%v", err)
		}
	}
	if err := directory.WriteFile("file.png", []byte("bytes")); err != nil {
		t.Fatal(err)
	}
	if _, err := directory.DestinationConflicts("file.png/child.png", "other.png"); err == nil {
		t.Fatal("non-directory parent accepted")
	}
	if _, err := directory.DestinationConflicts("other.png", "file.png/child.png"); err == nil {
		t.Fatal("second non-directory parent accepted")
	}
	if err := directory.Close(); err != nil {
		t.Fatal(err)
	}
	if _, err := directory.DestinationConflicts("first.png", "second.png"); err == nil {
		t.Fatal("closed root accepted")
	}
}

type destinationMetadataFixture struct {
	first, second           fs.FileInfo
	firstError, secondError error
}

func (reader destinationMetadataFixture) Lstat(name string) (fs.FileInfo, error) {
	if name == "first.png" {
		return reader.first, reader.firstError
	}
	return reader.second, reader.secondError
}

func TestExistingDestinationConflictsShouldPreserveMetadataFailureCauses(t *testing.T) {
	directory, err := Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = directory.Close() }()
	for _, name := range []string{"first.png", "second.png"} {
		if err := directory.WriteFile(name, []byte(name)); err != nil {
			t.Fatal(err)
		}
	}
	first, err := directory.root.Lstat("first.png")
	if err != nil {
		t.Fatal(err)
	}
	second, err := directory.root.Lstat("second.png")
	if err != nil {
		t.Fatal(err)
	}
	for _, test := range []struct {
		reader destinationMetadataFixture
		want   bool
		cause  error
	}{
		{reader: destinationMetadataFixture{first: first, second: first}, want: true},
		{reader: destinationMetadataFixture{first: first, second: second}},
		{reader: destinationMetadataFixture{firstError: fs.ErrNotExist}},
		{reader: destinationMetadataFixture{first: first, secondError: fs.ErrNotExist}},
		{reader: destinationMetadataFixture{firstError: fs.ErrPermission}, cause: fs.ErrPermission},
		{reader: destinationMetadataFixture{first: first, secondError: fs.ErrPermission}, cause: fs.ErrPermission},
	} {
		got, err := existingDestinationConflicts(test.reader, "first.png", "second.png")
		if got != test.want || !errors.Is(err, test.cause) {
			t.Fatalf("conflict=%v error=%v; want %v cause=%v", got, err, test.want, test.cause)
		}
	}
}

func TestSameFileShouldTrackCurrentIdentityAfterAtomicReplacement(t *testing.T) {
	root := t.TempDir()
	directory, err := Open(root)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = directory.Close() }()
	if err := directory.WriteFile("first.png", []byte("original")); err != nil {
		t.Fatal(err)
	}
	if err := os.Link(filepath.Join(root, "first.png"), filepath.Join(root, "second.png")); err != nil {
		t.Fatal(err)
	}
	if same, err := directory.SameFile("first.png", "second.png"); err != nil || !same {
		t.Fatalf("hardlink same=%v error=%v", same, err)
	}
	if err := directory.WriteFile("first.png", []byte("replacement")); err != nil {
		t.Fatal(err)
	}
	for _, testCase := range []struct {
		first, second string
		same          bool
	}{
		{"first.png", "first.png", true}, {"first.png", "second.png", false},
		{"missing.png", "first.png", false}, {"first.png", "missing.png", false},
	} {
		same, err := directory.SameFile(testCase.first, testCase.second)
		if err != nil || same != testCase.same {
			t.Fatalf("%s %s: same=%v error=%v", testCase.first, testCase.second, same, err)
		}
	}
	data, err := fs.ReadFile(directory, "second.png")
	if err != nil || string(data) != "original" {
		t.Fatalf("old hardlink=%q error=%v", data, err)
	}
	// The result follows actual filesystem semantics, never a guessed case fold.
	info, err := fs.Stat(directory, "first.png")
	if err != nil {
		t.Fatal(err)
	}
	other, statErr := fs.Stat(directory, "FIRST.PNG")
	expected := statErr == nil && os.SameFile(info, other)
	if same, err := directory.SameFile("first.png", "FIRST.PNG"); err != nil || same != expected {
		t.Fatalf("case identity=%v expected=%v error=%v", same, expected, err)
	}
}

func TestSameFileShouldRejectInvalidPathsAndRetainMetadataErrors(t *testing.T) {
	directory, err := Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	for _, names := range [][2]string{{"../escape", "ok"}, {"ok", "../escape"}} {
		if _, err := directory.SameFile(names[0], names[1]); !errors.Is(err, fs.ErrInvalid) {
			t.Fatalf("invalid path cause=%v", err)
		}
	}
	if err := directory.Close(); err != nil {
		t.Fatal(err)
	}
	if _, err := directory.SameFile("first.png", "second.png"); err == nil {
		t.Fatal("closed filesystem metadata was hidden")
	}
}
