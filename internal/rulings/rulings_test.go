// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package rulings

import (
	"testing"
	"testing/fstest"

	"github.com/stretchr/testify/assert"
)

func record(id, status, body string) *fstest.MapFile {
	return &fstest.MapFile{Data: []byte("---\nid: " + id + "\nnoun: The " + id + "\nstatus: " + status + "\n---\n" + body + "\n")}
}

func TestCitingListsLiveRulingsByNoun(t *testing.T) {
	fsys := fstest.MapFS{
		"gantry.yaml":                    {Data: []byte("version: 1\n")},
		"docs/design/rulings/b.md":       record("b", "ruled", "On @screen:cart.main~empty#pay, @screen:cart.main#pay and @screen:cart.main#list."),
		"docs/design/rulings/a.md":       record("a", "proposed", "See @screen:cart.review. Not `@screen:code.span` or\n```\n@screen:fenced.block\n```"),
		"docs/design/rulings/old.md":     record("old", "retired", "@screen:cart.main"),
		"docs/design/rulings/gone.md":    record("gone", "superseded", "@screen:cart.main"),
		"docs/design/rulings/none.md":    record("none", "ruled", "@token:ink"),
		"docs/design/rulings/other.md":   record("misnamed", "ruled", "@screen:cart.main"),
		"docs/design/rulings/README.md":  {Data: []byte("# Rulings about @screen:cart.main\n")},
		"docs/design/rulings/open.md":    {Data: []byte("---\nid: open\n@screen:cart.main\n")},
		"docs/design/rulings/broken.md":  {Data: []byte("---\nid: [\n---\n@screen:cart.main\n")},
		"docs/design/rulings/dir.md/x":   {Data: []byte("a folder named like a record")},
		"docs/design/rulings/unnamed.md": {Data: []byte("---\r\nid: unnamed\r\nstatus: ruled\r\n---\r\n@screen:cart.main\r\n")},
	}
	assert.Equal(t, []Ruling{
		{ID: "a", Noun: "The a", Status: "proposed", Cites: []Citation{{Screen: "cart.review"}}},
		{ID: "b", Noun: "The b", Status: "ruled", Cites: []Citation{{Screen: "cart.main", Regions: []string{"pay", "list"}}}},
		{ID: "unnamed", Noun: "unnamed", Status: "ruled", Cites: []Citation{{Screen: "cart.main"}}},
	}, Citing(fsys))
}

func TestCitingWithoutAReadableGantryProject(t *testing.T) {
	assert.Empty(t, Citing(fstest.MapFS{}))
	for _, cfg := range []string{"content: [\n", "content: ../x\n", "content: /abs\n", "content: 'a\\b'\n"} {
		assert.Empty(t, Citing(fstest.MapFS{"gantry.yaml": {Data: []byte(cfg)}}), cfg)
	}
}

func TestDir(t *testing.T) {
	dir, ok := Dir([]byte("content: ledger/\n"))
	assert.True(t, ok)
	assert.Equal(t, "ledger/rulings", dir)
}
