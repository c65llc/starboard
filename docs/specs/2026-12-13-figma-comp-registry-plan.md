# Source-preserving comp version plan

- **Status:** Proposed
- **Date:** 2026-12-13
- **Related:** #108

Bind every staged change to the exact target captured before provider work.
Precompute all registry edits without writes, preserving other properties, mixed
legacy comp strings, authored URLs, scalar string versions and comments. A form
factor key may contain a dot and must be treated as one literal mapping key.
Reject unknown/duplicated targets, changed source identity, inconsistent versions
within one provider file, empty PNGs or conflicting PNG bytes for one destination.
Do not mutate caller-owned staged bytes or captured sources. Apply versions only
through the existing validated core edit API, supplying source-valued comp YAML
when needed to preserve literal mapping keys and comments.

The next focused write layer will verify snapshots, write PNGs before registry
files and report exact completed paths on errors. Planning makes no FS/network
changes, does not update caches and does not claim a filesystem lock.
