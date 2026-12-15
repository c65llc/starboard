# Validate comp artifacts in a scratch Git index

- **Status:** Accepted
- **Date:** 2026-12-13
- **Related:** #108

## Context

Figma PNGs can live outside the registry content directory. The capture job runs
project code with read-only repository permission; its patch and path manifest
are untrusted inputs to the separate write job. Filename splitting and a normal
fast-forward push are insufficient: filenames can contain spaces and a concurrent
branch rewind could still be overwritten by that push.

## Decision

Use JSON literal paths and Git NUL records. The write job checks fixed SHA-256
digests of two Node stdlib helpers, applies the artifact only to a scratch index
based on the original SHA, and validates modes, permitted paths, binary numstat
and PNG signatures before committing. Disable hooks and commit signing. Push the
new child commit with an explicit lease against the original branch SHA.

## Consequences

Neither untrusted application code nor patch-provided hooks execute in the write
job, and invalid patches never change its working tree. Advances and rewinds both
refuse a push; rerun from the updated branch. Helper changes require a reviewed
workflow digest update. No new dependency or public CLI schema is needed.
