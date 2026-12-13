# Figma PNG download verification

- **Status:** Local gates passed; exact-head review pending
- **Date:** 2026-12-13
- **Related:** #108

Tests failed before the downloader/public-address boundary existed. The complete
transport suite passes with race detection and 100% statement coverage; lint
passes. Cases cover public/private/reserved IPv4/IPv6, mixed DNS answers, empty/
failed resolution, pinned dial destinations and connection failures, disabled
proxies/redirects, anonymous requests, unsafe origins, cancellation/deadline causes,
bounded reads, 32-million-pixel headers, malformed/truncated PNGs and original bytes.
The pixel bound uses overflow-free division before full decoding.

Two failing-first special-address cases exposed the missing deprecated
192.88.99.0/24 relay block. The guard now refuses it without changing valid public
addresses. Signed references remain opaque in diagnostics while typed errors keep
original causes. Requests have the existing 30-second ceiling and 32 MiB body cap;
no resize, filesystem write, token header or automatic retry occurs.

The integrated source passed `make ci build wasm` at 55541bf, including the relay
repair and inherited capture/metadata guards. Later parent updates change only
documentation/history; production inputs remain identical. The final head runs
that full gate/build again and records its SHA/result in the PR before publication.

Not verified here: live public DNS/TLS connections, a live Figma account, cache,
primary writes, CLI commands, Gantry or the optional workflow. Fake transports
and injected lookup/dialing test boundary decisions without real credentials.
The address registry reference was checked on 2026-12-13: [IANA IPv4 special-purpose
registry](https://www.iana.org/assignments/iana-ipv4-special-registry).
No dependencies, locks, CI configuration, assertions, retries or capability changes.
