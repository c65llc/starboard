# Cooperative local browser gates

- **Status:** Accepted
- **Date:** 2026-12-12
- **Related:** #139
- **Supersedes:** None

## Context

Independent UIJig checkouts compete for local browser and CPU resources. Their
preview ports differ, so preview-server checks do not detect the contention.

## Decision

Wrap complete local gates in a standard-library Node command that holds one
loopback port. Cooperating repositories use the same port and wrapper protocol.
Nested gates verify inherited ownership against the listener. The coordinator
waits rather than terminating another process, and holds its lease through child
cleanup after ordinary interruption. No dependency or test budget changes.
The correctness pool has two workers; the existing performance lane has one.
Serializing gates alone does not bound contention between their own browsers.

## Consequences

The OS cleans up leases without stale-file reclamation. Other repositories and
direct commands must opt in. SIGKILL can orphan children; this is a cooperative
development tool, not a process supervisor. CI retains its existing job isolation.
