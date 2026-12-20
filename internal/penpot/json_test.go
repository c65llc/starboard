// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package penpot

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestPenpotJSONRejectsTypedFieldAliasesAndDuplicateMembers(t *testing.T) {
	type layout struct {
		Scopes []string `json:"scopes"`
	}
	type record struct {
		ID     string                     `json:"id"`
		Layout layout                     `json:"layout"`
		Values map[string]json.RawMessage `json:"values"`
	}
	for _, example := range []string{
		`{"id":"first","id":"second"}`,
		`{"id":"first","ID":"second"}`,
		`{"layout":{"scopes":[],"ſcopes":["other"]}}`,
		`{"values":{"Name":1,"Name":2}}`,
		`{"unknown":{"key":1,"key":2}}`,
		`{"unknown":[{"key":true,"key":false}]}`,
		`{"id":"first"} {}`,
		`{"id":"unfinished`,
		`{"id":"first", invalid}`,
		`{"values":[1,`,
		`{"id":{"unexpected":1}}`,
		string([]byte{'{', '"', 'a', '"', ':', '"', 0xff, '"', '}'}),
		strings.Repeat("[", maxJSONDepth+1) + "0" + strings.Repeat("]", maxJSONDepth+1),
	} {
		var got record
		require.Error(t, decodePenpotJSON([]byte(example), &got), example)
	}
	var decoded record
	require.NoError(t, decodePenpotJSON([]byte(`{"id":"first","layout":{"scopes":["native"]},"values":{"Name":1,"name":2,"ſcope":3,"scope":4},"extra":{"ID":true,"id":false}}`), &decoded))
	assert.Equal(t, "first", decoded.ID)
	assert.Equal(t, []string{"native"}, decoded.Layout.Scopes)
	assert.Len(t, decoded.Values, 4)
}
