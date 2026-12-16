# Desktop project command host verification

- **Status:** Live
- **Date:** 2026-12-15
- **Related:** #134

The optional Host.projectCommands port is present on TauriHost only. Its run/cancel
closures bind the registered root ID and send only request ID, exact config and a
typed fixed action. Tests pin actual IPC names/arguments, reject malformed output
and contradictory success/cancellation flags, and preserve native refusal names
and causes. Initial type/runtime tests failed on the missing port.

This layer exposes no menu or execution controller. Application serialization,
preview binding, pending-change/session guards and rendered controls remain
subsequent layers. Complete exact-head gates are required before PR publication;
manual packaged confirmation/CLI interaction remains unverified.

Reply regressions also retain valid failure, cancellation, deadline and truncation
metadata, and refuse malformed fields or values outside signed 32-bit exit codes.
