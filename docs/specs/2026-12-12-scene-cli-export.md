# CLI scene export

- **Status:** Active
- **Date:** 2026-12-12
- **Related:** #106

`starboard export scene` prints a deterministic JSON array of versioned scene
documents: screens in ID/form-factor order followed by shared widgets in ID
order. `--screen ID` restricts screen output; shared widgets remain included so
instances resolve. `--form-factor F` chooses that configured factor instead of
each screen's declared factors. Default output uses the neutral palette.

`--out DIR` writes one JSON document per file to an existing directory, prints
the file names and never changes project sources. Names use a kind prefix and
SHA-256 of the target identity, so no unchecked ID becomes a path segment and
screen/widget namespaces cannot collide. Files are atomically replaced inside
the output directory; unrelated and older exports are not deleted. Compute and
validate every document before writing any. A filesystem failure may leave a
partial set and must report its cause and next step.
