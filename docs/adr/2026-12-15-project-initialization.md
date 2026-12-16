# Plan new projects through the pure core

- **Status:** Accepted
- **Date:** 2026-12-15
- **Related:** #134
- **Extends:** Core Files API

## Context

New Project must create the same canonical files on the browser and desktop as
starboard init. A browser cannot execute the CLI, and existing project hosts refuse
writes before a project is loaded or outside its normal content/config boundary.

## Decision

Expose Init(platforms) as a pure Go/worker operation that reuses scaffold.Init and
returns a fresh Files plan. Dedicated creation boundaries ask the user to select
an empty folder and validate the plan before creating files. The native boundary
confines paths and uses create-new semantics rather than executing a caller-named
program. Register/open the new project only after initialization succeeds.

## Consequences

Scaffold behavior has one Go authority and CLI/worker byte-parity tests. Folder
selection, permissions, conflicts and partial I/O remain explicit host concerns.
An existing nonempty repository is initialized with the CLI, not silently changed
by New Project. Read-only browser hosts cannot claim folder creation.
