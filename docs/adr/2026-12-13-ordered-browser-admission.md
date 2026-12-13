# Ordered local browser admission

- **Status:** Accepted
- **Date:** 2026-12-13
- **Related:** #171
- **Extends:** 2026-12-12-cooperative-browser-gates.md

## Context

The exclusive-port gate prevents overlapping browser work but lets a later
poller overtake an older waiter. This occurred during Corten authoring gates.

## Decision

Register contenders in a per-user, per-port cache directory with monotonic order,
PID and random identity. Each contender serves that identity on a temporary
loopback port. The earliest live registration alone may attempt the existing
resource lease. Atomic publication prevents partial entries; the resource-port
and nested-owner protocols remain unchanged. No daemon or dependency is added.

Registration/loopback failures retain their cause and name recovery. Normal and
cancelled jobs remove their own registration; definitely dead PIDs and mismatched
probe identities can be reclaimed. An observation timeout preserves the waiter:
slowness cannot justify expelling another job. Cleanup failures are reported.

## Consequences

This adds local metadata and one loopback listener per waiter. It gives up the
old port-only cleanup simplicity to provide ordered admission. It assumes one
OS monotonic clock and same-user cooperating processes; it is not an adversarial
scheduler or process supervisor. Mixed versions remain exclusive, but fairness
requires updated gates in every participating repository. SIGKILL can still
orphan workload children; ordinary interruption remains required.

Accepted for the implemented integration; full platform verification and rollout
remain pending. Owned accepted probe/resource connections close on release so an
idle observer cannot retain a completed job. Existing OS CI jobs exercise the
process suite without adding runner jobs, as explicitly approved by the user.
