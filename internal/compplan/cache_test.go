// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package compplan_test

import (
	"errors"
	"strings"
	"testing"

	"github.com/c65llc/starboard/internal/compplan"
)

func TestCacheFingerprintInvalidatesEverySemanticInput(t *testing.T) {
	original := sampleComp()
	digest := strings.Repeat("ab", 32)
	key, err := compplan.CacheFingerprint(original, "v2", digest)
	if err != nil || len(key) != 64 {
		t.Fatalf("key=%s error=%v", key, err)
	}
	for _, change := range []func(*compplan.Comp){
		func(c *compplan.Comp) { c.Screen = "plans.other" }, func(c *compplan.Comp) { c.FormFactor = "desktop" }, func(c *compplan.Comp) { c.File = "docs/another.png" }, func(c *compplan.Comp) { c.Width++ }, func(c *compplan.Comp) { c.Height++ }, func(c *compplan.Comp) { c.URL = "https://figma.com/design/OtherKey/X?node-id=1-2" }, func(c *compplan.Comp) { c.URL = "https://figma.com/design/KeyA/X?node-id=2-3" },
	} {
		comp := original
		change(&comp)
		changed, err := compplan.CacheFingerprint(comp, "v2", digest)
		if err != nil || changed == key {
			t.Fatalf("comp=%+v key=%s error=%v", comp, changed, err)
		}
	}
	for _, test := range []struct{ version, digest string }{{"v3", digest}, {"v2", strings.Repeat("cd", 32)}} {
		changed, err := compplan.CacheFingerprint(original, test.version, test.digest)
		if err != nil || changed == key {
			t.Fatalf("key=%s error=%v", changed, err)
		}
	}
	cosmetic := original
	cosmetic.URL = "https://figma.com/file/KeyA/OtherTitle?node-id=1:2&t=sharing"
	equivalent, err := compplan.CacheFingerprint(cosmetic, "v2", strings.ToUpper(digest))
	if err != nil || equivalent != key {
		t.Fatalf("cosmetic identity changed: %s %v", equivalent, err)
	}
}

func TestCacheFingerprintRefusesInvalidBoundaryInputs(t *testing.T) {
	original := sampleComp()
	for _, test := range []struct{ version, digest string }{{"", strings.Repeat("ab", 32)}, {" \n", strings.Repeat("ab", 32)}, {"v2", ""}, {"v2", strings.Repeat("a", 63)}, {"v2", strings.Repeat("z", 64)}} {
		_, err := compplan.CacheFingerprint(original, test.version, test.digest)
		var failure *compplan.PlanningError
		if !errors.As(err, &failure) {
			t.Fatalf("accepted invalid cache identity: %v", err)
		}
	}
	invalid := original
	invalid.File = "../outside.png"
	if _, err := compplan.CacheFingerprint(invalid, "v2", strings.Repeat("ab", 32)); err == nil {
		t.Fatal("invalid comp fingerprinted")
	}
}
