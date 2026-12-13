// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package registry

// FigmaComp names the source of a committed PNG and its optional file version.
// URL is the authored frame URL; File remains the offline comp path.
type FigmaComp struct {
	URL     string
	File    string
	Version string
}

// Values returns a fresh form-factor mapping for authoring, retaining Figma
// metadata instead of flattening it to the normalized path in Per. Global and
// pending comps have no per-form-factor values. Mutating the map is safe.
func (c Comp) Values() map[string]any {
	values := make(map[string]any, len(c.Per))
	for formFactor, file := range c.Per {
		source, ok := c.Figma[formFactor]
		if !ok {
			values[formFactor] = file
			continue
		}
		value := map[string]any{"figma": source.URL, "file": source.File}
		if source.Version != "" {
			value["version"] = source.Version
		}
		values[formFactor] = value
	}
	return values
}
