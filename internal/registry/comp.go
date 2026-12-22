// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package registry

// ProviderComp names the source of a committed PNG and its optional file version.
// URL is the authored provider URL; File remains the offline comp path.
type ProviderComp struct {
	URL     string
	File    string
	Version string
}

// FigmaComp names a committed PNG supplied by a Figma frame.
type FigmaComp = ProviderComp

// PenpotComp names a committed PNG supplied by a Penpot board.
type PenpotComp = ProviderComp

// Values returns a fresh form-factor mapping for authoring, retaining provider
// metadata instead of flattening it to the normalized path in Per. Global and
// pending comps have no per-form-factor values. Mutating the map is safe.
func (c Comp) Values() map[string]any {
	values := make(map[string]any, len(c.Per))
	for formFactor, file := range c.Per {
		source, ok := c.Figma[formFactor]
		provider := "figma"
		if !ok {
			source, ok = c.Penpot[formFactor]
			provider = "penpot"
		}
		if !ok {
			values[formFactor] = file
			continue
		}
		value := map[string]any{provider: source.URL, "file": source.File}
		if source.Version != "" {
			value["version"] = source.Version
		}
		values[formFactor] = value
	}
	return values
}
