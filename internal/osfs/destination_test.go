// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package osfs

import (
	"errors"
	"io/fs"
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
