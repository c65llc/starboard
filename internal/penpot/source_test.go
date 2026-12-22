// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package penpot

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const (
	fileID  = "01234567-89ab-cdef-8123-456789abcdef"
	pageID  = "11111111-2222-8333-8444-555555555555"
	boardID = "aaaaaaaa-bbbb-8ccc-8ddd-eeeeeeeeeeee"
	teamID  = "99999999-8888-8777-8666-555555555555"
	query   = "file-id=" + fileID + "&page-id=" + pageID + "&board-id=" + boardID
)

func TestParsePenpotOrigin(t *testing.T) {
	for _, tc := range []struct{ raw, expected string }{
		{"", "https://design.penpot.app"},
		{"https://design.example.test/", "https://design.example.test"},
		{"https://DESIGN.example.test:443", "https://design.example.test"},
		{"https://design.example.test:8443", "https://design.example.test:8443"},
		{"https://design.example.test:08443", "https://design.example.test:8443"},
		{"https://xn--bcher-kva.example", "https://xn--bcher-kva.example"},
		{"http://localhost:9001", "http://localhost:9001"},
		{"http://127.0.0.1:9001/", "http://127.0.0.1:9001"},
		{"http://[::1]:80", "http://[::1]"},
		{"https://[2001:db8::1]:443", "https://[2001:db8::1]"},
	} {
		t.Run(tc.raw, func(t *testing.T) {
			origin, err := ParseOrigin(tc.raw)
			require.NoError(t, err)
			assert.Equal(t, tc.expected, origin)
		})
	}
}

func TestParsePenpotOriginRefusesUnsafeOrNonOriginValues(t *testing.T) {
	for _, raw := range []string{
		"design.example.test", "http://design.example.test", "ftp://example.test", "https://",
		"https://person:fixture-marker@example.test", "https://example.test/path", "https://example.test/?token=fixture-marker",
		"https://example.test/#fixture-marker", "https://example.test/?", "https://example.test:",
		"https://example.test:99999", "http://[::2]:9001", "https://example.test/ ", "https://example.test/%2f",
		"https://-bad.example", "https://bad..example", "https://bad-.example", "https://例子.example", "https://[fe80::1%25port]",
		"https://" + strings.Repeat("a", 64) + ".example", "https://" + strings.Repeat("a.", 128) + "test",
	} {
		_, err := ParseOrigin(raw)
		var sourceErr *InvalidSourceError
		require.ErrorAs(t, err, &sourceErr, raw)
		assert.NotContains(t, err.Error(), "fixture-marker")
	}
}

func TestParsePenpotBoardSource(t *testing.T) {
	for _, tc := range []struct{ base, link, origin, team string }{
		{"", "https://design.penpot.app/#/workspace?team-id=" + teamID + "&" + query + "&layout=layers", "https://design.penpot.app", teamID},
		{"https://design.example.test:8443", "https://design.example.test:8443/#/workspace?" + query, "https://design.example.test:8443", ""},
		{"http://127.0.0.1:9001", "http://127.0.0.1:9001/#/workspace?" + query + "&component-id=" + teamID + "&update-layout=", "http://127.0.0.1:9001", ""},
		{"http://[::1]", "http://[::1]:80/#/workspace?" + query, "http://[::1]", ""},
	} {
		source, err := ParseSource(tc.link, tc.base)
		require.NoError(t, err)
		assert.Equal(t, Source{Origin: tc.origin, TeamID: tc.team, FileID: fileID, PageID: pageID, BoardID: boardID}, source)
	}
}

func TestParsePenpotBoardSourceRefusesAmbiguousOrForeignLinksWithoutEchoingValues(t *testing.T) {
	base := "https://design.example.test"
	prefix := base + "/#/workspace?"
	for name, link := range map[string]string{
		"missing origin":           "#/workspace?" + query,
		"foreign origin":           "https://other.example.test/#/workspace?" + query,
		"user info":                "https://person:fixture-marker@design.example.test/#/workspace?" + query,
		"wrong route":              base + "/#/view?" + query,
		"extra path":               base + "/app/#/workspace?" + query,
		"top-level query":          base + "/?token=fixture-marker#/workspace?" + query,
		"missing id":               prefix + "file-id=" + fileID + "&page-id=" + pageID,
		"malformed id":             prefix + "file-id=bad&page-id=" + pageID + "&board-id=" + boardID,
		"duplicate id":             prefix + query + "&board-id=" + boardID,
		"duplicate team":           prefix + query + "&team-id=" + teamID + "&team-id=" + teamID,
		"unsupported query":        prefix + query + "&share-id=fixture-marker",
		"malformed optional id":    prefix + query + "&team-id=fixture-marker",
		"ambiguous fragment query": prefix + query + "&layout=%ZZ",
		"unescaped semicolon":      prefix + query + "&layout=layers;extra=value",
		"unknown layout":           prefix + query + "&layout=fixture-marker",
		"unexpected flag value":    prefix + query + "&update-layout=fixture-marker",
	} {
		t.Run(name, func(t *testing.T) {
			_, err := ParseSource(link, base)
			var sourceErr *InvalidSourceError
			require.ErrorAs(t, err, &sourceErr)
			assert.NotContains(t, err.Error(), "fixture-marker")
		})
	}
	_, err := ParseSource(prefix+query, "https://user:fixture-marker@design.example.test")
	require.Error(t, err)
	assert.NotContains(t, err.Error(), "fixture-marker")
}

func TestParseSourceNormalizesUUIDCase(t *testing.T) {
	upper := "https://design.penpot.app/#/workspace?file-id=" + strings.ToUpper(fileID) +
		"&page-id=" + strings.ToUpper(pageID) + "&board-id=" + strings.ToUpper(boardID)
	source, err := ParseSource(upper, "")
	require.NoError(t, err)
	assert.Equal(t, Source{Origin: DefaultOrigin, FileID: fileID, PageID: pageID, BoardID: boardID}, source)
}

// Penpot 2.20.0 routes the same workspace parameters through the query string.
func TestParseCurrentPenpotWorkspaceBoardRoute(t *testing.T) {
	base := "http://127.0.0.1:9287"
	source, err := ParseSource(base+"/?screen=workspace&team-id="+teamID+"&"+query+"&layout=layers", base)
	require.NoError(t, err)
	assert.Equal(t, Source{Origin: base, TeamID: teamID, FileID: fileID, PageID: pageID, BoardID: boardID}, source)
	for _, link := range []string{
		base + "/?screen=workspace&file-id=" + fileID + "&page-id=" + pageID,
		base + "/?screen=workspace&screen=workspace&" + query,
		base + "/?screen=viewer&" + query,
		base + "/?" + query,
		base + "/?screen=workspace&" + query + "#/workspace?" + query,
		base + "/?screen=workspace&" + query + "&token=fixture-marker",
	} {
		_, err := ParseSource(link, base)
		require.Error(t, err, link)
		assert.NotContains(t, err.Error(), "fixture-marker")
	}
}
