# Figma PNG download verification

- **Status:** In progress
- **Date:** 2026-12-13
- **Related:** #108

Tests failed before the downloader and public-address boundary existed. The full
Figma transport package now passes with race detection and 100% statement
coverage. Complete lint passes. Tests exercise public/private/reserved IPv4 and
IPv6, mixed DNS answers, empty/failed resolution, pinned dial destinations,
connection success/failure, disabled proxies and redirects, anonymous requests,
unsafe origins, cancellation/deadline/original-cause preservation, bounded reads,
32-million-pixel headers, malformed/truncated PNGs and exact returned bytes.

Lint initially found an integer conversion in the pixel bound; the implementation
now uses overflow-free division after the PNG decoder validates positive bounds.
No suppression, dependency, lockfile, timeout budget or CI configuration changed.

The complete local gate is pending. Live public DNS/TLS sockets are the thin
standard-library boundary; fake transports and injected dialing verify decisions
without contacting Figma. No live credential, resizing, cache, local write,
CLI pull/check or cross-tool workflow is claimed. #108 remains open.
