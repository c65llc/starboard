# Figma metadata transport verification

- **Status:** In progress
- **Date:** 2026-12-13
- **Related:** #108

The fake-server suite first failed because the metadata client did not exist.
It now passes with the race detector and 100% statement coverage. It checks the
fixed API host/path, token header, opaque version, no automatic retries, 429 with
Retry-After, expired/access-denied tokens, missing files, redirects, malformed and
oversized bodies, cancelled/nil contexts and invalid source/credential refusal.
Transport/read errors preserve errors.Is identity while their displayed causes
redact the credential. HTTP response bodies and redirect locations are omitted.
No live token or Figma file is used. No dependency or lockfile changed.

Complete lint initially flagged a test variable shadowing the built-in copy;
renaming that variable fixes lint without changing inputs or assertions.
Full local gates and exact-head Codex/cloud CI remain required before merge.

Not verified: image export/batching, cache/version plans, source/PNG writes,
CLI commands, fixture-PNG Gantry fidelity or the optional authenticated workflow.
This focused infrastructure layer leaves #108 open.
