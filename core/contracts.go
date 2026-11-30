// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package core

import (
	"bytes"
	"fmt"
	"hash/fnv"
	"io/fs"
	"slices"
	"sync"

	"github.com/c65llc/starboard/internal/config"
	"github.com/c65llc/starboard/internal/design"
)

// contractCacheSize is how many parsed contracts core keeps: a project links
// one design system, so a few cover a host switching between projects or
// rebuilding its tokens.
const contractCacheSize = 4

// parseContract parses a token contract; a test swaps it to count parses.
var parseContract = design.Parse

// contracts are the token contracts core has parsed, so that a gallery's
// render, renderMany and renderLayout calls parse the linked contract once
// rather than once per call (#45).
var contracts contractCache

// contractCache maps a contract's bytes, by their hash (DesignInfo.Hash), to
// the contract parsed from them, most recently used first. It is safe for
// concurrent use. An entry keeps its bytes, so two contents that share a hash
// are never confused, and a changed contract, having new bytes, is parsed
// afresh. A contract that does not parse is kept as nil.
type contractCache struct {
	mu      sync.Mutex
	entries []contractEntry
}

type contractEntry struct {
	hash     string
	data     []byte
	contract *design.Contract
}

// contract returns the contract parsed from data, whose hash is hash. A
// cached *design.Contract is shared, so no caller may change it.
func (cc *contractCache) contract(hash string, data []byte) *design.Contract {
	cc.mu.Lock()
	defer cc.mu.Unlock()
	for i, e := range cc.entries {
		if e.hash == hash && bytes.Equal(e.data, data) {
			copy(cc.entries[1:i+1], cc.entries[:i])
			cc.entries[0] = e
			return e.contract
		}
	}
	c, err := parseContract(data)
	if err != nil {
		c = nil
	}
	cc.entries = slices.Insert(cc.entries, 0, contractEntry{hash, slices.Clone(data), c})
	if len(cc.entries) > contractCacheSize {
		cc.entries = cc.entries[:contractCacheSize]
	}
	return c
}

func (cc *contractCache) len() int {
	cc.mu.Lock()
	defer cc.mu.Unlock()
	return len(cc.entries)
}

func (cc *contractCache) reset() {
	cc.mu.Lock()
	defer cc.mu.Unlock()
	cc.entries = nil
}

// contractHash is the hex FNV-64a of a contract's bytes: DesignInfo.Hash.
func contractHash(data []byte) string {
	h := fnv.New64a()
	_, _ = h.Write(data) // a hash.Hash never fails to write
	return fmt.Sprintf("%016x", h.Sum64())
}

// openDesign is design.Open for design system d in fsys, with the contract
// taken from the cache: File and Data as read, Hash the contract's hash ("" when
// it could not be read), and Contract nil when it cannot be used.
func openDesign(fsys fs.FS, d config.Design) (o design.Opened, hash string) {
	o = design.Read(fsys, d)
	if o.Data == nil {
		return o, ""
	}
	hash = contractHash(o.Data)
	o.Contract = contracts.contract(hash, o.Data)
	return o, hash
}
