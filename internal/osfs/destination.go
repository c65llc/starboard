// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package osfs

import (
	"errors"
	"io/fs"
	"os"
	"path"
	"strings"
)

// DestinationConflicts reports whether two project paths may name the same
// atomic replacement/removal slot. It compares the nearest existing parent
// directory's identity and remaining path, conservatively treating case-only
// suffix differences as conflicts for portable output paths. Existing inode
// aliases (including normalized Unicode names and hardlinks) also conflict.
// Final symlink contents are not followed.
// Missing parents are supported; invalid paths and unreadable/escaping parents
// return their original filesystem error. The operation makes no writes.
// For example, compare a planned capture path with a managed comp path before
// removing or atomically replacing the capture output.
func (d *Dir) DestinationConflicts(first, second string) (bool, error) {
	if err := check("compare destination", first); err != nil {
		return false, err
	}
	if err := check("compare destination", second); err != nil {
		return false, err
	}
	firstParent, firstSuffix, err := d.destinationParent(first)
	if err != nil {
		return false, err
	}
	secondParent, secondSuffix, err := d.destinationParent(second)
	if err != nil {
		return false, err
	}
	if os.SameFile(firstParent, secondParent) && strings.EqualFold(firstSuffix, secondSuffix) {
		return true, nil
	}
	return existingDestinationConflicts(d.root, first, second)
}

func (d *Dir) destinationParent(name string) (fs.FileInfo, string, error) {
	parent := path.Dir(name)
	suffix := path.Base(name)
	for {
		information, err := d.root.Stat(parent)
		if errors.Is(err, fs.ErrNotExist) && parent != "." {
			suffix = path.Join(path.Base(parent), suffix)
			parent = path.Dir(parent)
			continue
		}
		if err != nil {
			return nil, "", err
		}
		if !information.IsDir() {
			return nil, "", &fs.PathError{Op: "compare destination parent", Path: parent, Err: fs.ErrInvalid}
		}
		return information, suffix, nil
	}
}

type destinationMetadataReader interface {
	Lstat(string) (fs.FileInfo, error)
}

func existingDestinationConflicts(reader destinationMetadataReader, first, second string) (bool, error) {
	firstInfo, err := reader.Lstat(first)
	if errors.Is(err, fs.ErrNotExist) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	secondInfo, err := reader.Lstat(second)
	if errors.Is(err, fs.ErrNotExist) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	return os.SameFile(firstInfo, secondInfo), nil
}
