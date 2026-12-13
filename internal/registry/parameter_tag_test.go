// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package registry

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/c65llc/starboard/internal/yamlx"
)

func TestParameterSourceShouldEncodeVerbatimTags(t *testing.T) {
	for _, source := range []string{
		`!<tag:example.com,2026:kind> text`,
		`!<tag:example.com,2026:a%20name%25%3E> text`,
		`!<tag:example.com,2026:caf%C3%A9> text`,
		`!custom text`,
		`!<tag:yaml.org,2002:custom%20kind> text`,
	} {
		t.Run(source, func(t *testing.T) {
			reg := parseOK(t, "screens:\n  plans.home:\n    title: Plans\n    area: plans\n    presentation: root\n    layout:\n      - {region: go, kind: action, to: plans.home, params: {value: "+source+"}}\n")
			original, diagnostics := yamlx.Decode([]byte(source), "original")
			require.Empty(t, diagnostics)
			literal := reg.Screens["plans.home"].Layout[0].ParamsSource["value"]
			decoded, diagnostics := yamlx.Decode([]byte(literal), "round-trip")
			require.Empty(t, diagnostics)
			require.NotNil(t, decoded)
			assert.Equal(t, original.Tag, decoded.Tag)
			assert.Equal(t, original.Value, decoded.Value)
		})
	}
}
