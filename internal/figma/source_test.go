// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package figma

import (
	"errors"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestParseSourceShouldExtractFrameIdentity(t *testing.T) {
	for _, address := range []string{
		"https://www.figma.com/design/ExampleKey/Plans?node-id=1-2&t=share",
		"https://figma.com/file/ExampleKey/Plans?node-id=1%3A2",
		"https://www.figma.com/design/ExampleKey?node-id=1:2",
		"https://www.figma.com/design/ExampleKey/Plans%2Fmobile?node-id=1-2",
	} {
		t.Run(address, func(t *testing.T) {
			source, err := ParseSource(address)
			require.NoError(t, err)
			assert.Equal(t, Source{FileKey: "ExampleKey", NodeID: "1:2"}, source)
		})
	}
}

func TestParseSourceShouldRejectInvalidAddressesWithoutEchoingSecrets(t *testing.T) {
	for name, address := range map[string]string{
		"empty": "", "relative": "/design/Key/Plans?node-id=1-2",
		"insecure":             "http://www.figma.com/design/Key/Plans?node-id=1-2",
		"user info":            "https://secret-token@www.figma.com/design/Key/Plans?node-id=1-2",
		"other host":           "https://figma.com.attacker.invalid/design/Key/Plans?node-id=1-2",
		"port":                 "https://www.figma.com:443/design/Key/Plans?node-id=1-2",
		"prototype":            "https://www.figma.com/proto/Key/Plans?node-id=1-2",
		"missing key":          "https://www.figma.com/design/?node-id=1-2",
		"encoded key":          "https://www.figma.com/design/Key%2Fother/Plans?node-id=1-2",
		"key punctuation":      "https://www.figma.com/design/Key../Plans?node-id=1-2",
		"extra path":           "https://www.figma.com/design/Key/Plans/other?node-id=1-2",
		"no node":              "https://www.figma.com/design/Key/Plans",
		"duplicate node":       "https://www.figma.com/design/Key/Plans?node-id=1-2&node-id=3-4",
		"missing numeric part": "https://www.figma.com/design/Key/Plans?node-id=1-",
		"nonnumeric part":      "https://www.figma.com/design/Key/Plans?node-id=a-2",
		"invalid node":         "https://www.figma.com/design/Key/Plans?node-id=abc",
		"invalid node parts":   "https://www.figma.com/design/Key/Plans?node-id=1-2-3",
		"fragment":             "https://www.figma.com/design/Key/Plans?node-id=1-2#secret-token",
		"bad escape":           "https://www.figma.com/design/Key/Plans?node-id=%secret-token",
		"bad URL":              "https://%secret-token/design/Key/Plans?node-id=1-2",
		"unsupported query":    "https://www.figma.com/design/Key/Plans?node-id=1-2&token=secret-token",
	} {
		t.Run(name, func(t *testing.T) {
			source, err := ParseSource(address)
			require.Error(t, err)
			assert.Empty(t, source)
			var invalid *InvalidSourceError
			assert.True(t, errors.As(err, &invalid))
			assert.NotContains(t, err.Error(), "secret-token")
			assert.True(t, strings.Contains(err.Error(), "Use an HTTPS Figma frame URL"))
		})
	}
}
