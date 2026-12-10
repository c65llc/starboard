// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package registry

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestKindGroupsHoldEveryKindOnce(t *testing.T) {
	seen := map[string]bool{}
	for _, g := range KindGroups {
		assert.NotEmpty(t, g.ID)
		assert.NotEmpty(t, g.Label)
		for _, k := range g.Kinds {
			assert.False(t, seen[k.Kind], "%s is in one group", k.Kind)
			seen[k.Kind] = true
			assert.True(t, Kinds[k.Kind], "%s is a kind", k.Kind)
			assert.Regexp(t, `^[A-Z].*\.$`, k.Summary, "%s has a one-sentence summary", k.Kind)
		}
	}
	assert.Len(t, seen, len(Kinds), "every kind is grouped")
}
