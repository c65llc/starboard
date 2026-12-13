# CLI scene export verification

- **Date:** 2026-12-12
- **Related:** #106

Valid consumer fixtures failed against the original command table before export
was registered. Targeted tests now pass for deterministic JSON, widget references,
screen/form-factor filters, confined hash-named output, repeated output and refusal
without writes. A configured `../escape` factor stays metadata, never a path.
The initial fixture lacked required title/presentation fields; it was corrected
and red was reconfirmed against the original implementation before green.

The destination must already exist. Output is atomic per file, not across the
whole directory. CLI export uses neutral paint; themed calls remain available
through core. Full Go/build/web/site gates, exact-head Codex and cloud CI remain
pending. No external design-tool import was exercised here.
