# Anonymous bounded Figma PNG downloads

- **Status:** Proposed
- **Date:** 2026-12-13
- **Related:** #108

Download only opaque RenderedImage references. Require HTTPS without credentials,
explicit ports or fragments. Send no API token, cookies, proxy credentials or
referer. Refuse redirects. Resolve destinations before dialing, reject the entire
answer if any address is non-public, and dial only those validated IPs while TLS
continues verifying the original hostname. Disable environment proxies.

Limit the request to 30 seconds, compressed bytes to 32 MiB and decoded pixels to
32 million. Validate PNG dimensions before full decoding, then require a complete
valid PNG. Return original bytes; no resizing, cache or local write belongs here.
Failures retain their cause without displaying signed URLs or response bodies.
No external dependency is needed. Tests inject resolution/dialing and a fake HTTP
transport; no live token, DNS or external image host is required.
