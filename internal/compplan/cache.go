// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package compplan

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"strings"
)

// CacheFingerprint returns a versioned SHA-256 cache identity for comp, remote
// version and the current PNG's hexadecimal SHA-256 digest. Canonical file/node,
// destination, target identity/dimensions, version and PNG bytes affect the key;
// cosmetic URL differences and digest hex casing do not. Invalid input returns
// PlanningError. No raw URL, image data or credential is retained or written.
func CacheFingerprint(comp Comp, version, imageDigest string) (string, error) {
	batches, err := BuildBatches([]Comp{comp})
	if err != nil {
		return "", err
	}
	if strings.TrimSpace(version) == "" || len(imageDigest) != 64 {
		return "", &PlanningError{detail: "A cache identity needs the current file version and a SHA-256 PNG digest. Refresh metadata and hash the committed image, then retry"}
	}
	if _, err := hex.DecodeString(imageDigest); err != nil {
		return "", &PlanningError{detail: "The PNG digest is not hexadecimal SHA-256. Hash the committed image again and retry", cause: err}
	}
	source := batches[0].Comps[0].Source
	fields := []string{"figma-comp-cache-v1", source.FileKey, source.NodeID, comp.Screen, comp.FormFactor, comp.File, version, strings.ToLower(imageDigest)}
	// Quoted string fields and explicit integer separators keep the projection
	// unambiguous without persisting authored links or adding a serialization API.
	digest := sha256.Sum256([]byte(fmt.Sprintf("%q:%d:%d", fields, comp.Width, comp.Height)))
	return hex.EncodeToString(digest[:]), nil
}
