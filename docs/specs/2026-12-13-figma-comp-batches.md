# Deterministic comp pull batches

- **Status:** Proposed
- **Date:** 2026-12-13
- **Related:** #108

Validate every selected comp before network work: screen/form-factor identity,
positive target dimensions, portable normalized project-relative PNG path and a
valid Figma frame URL. Reject duplicate screen/form-factor entries and different
remote frames sharing an output path. Reusing a frame/path across form factors
is safe at the shared file scale. Empty selections produce no requests.

Group by canonical Figma file identity and deduplicate node IDs, independently
of cosmetic URL titles and sharing options. Return deterministic file, node and
comp order without mutating caller input. Invalid input returns the existing
typed PlanningError, retaining a source-parser cause where applicable. The plan
contains no network, filesystem, token or cache side effects.

The pure cache fingerprint also validates a selected comp, a nonempty remote
version and a 64-digit SHA-256 image digest. Hash canonical identity, destination,
screen/form factor, target dimensions, version and digest with a key-format
version. Cosmetic URL differences and digest hex casing retain identity; changing
any semantic input invalidates reuse. Never store a raw URL in a cache key.
