# Capture alongside Figma-owned comps

- **Status:** Live
- **Date:** 2026-12-14
- **Related:** #108

The optional Figma workflow currently stops at `capture --comps` before its
provider refresh: an explicitly Figma-owned factor is correctly refused by the
ordinary capture mode. Add `capture --local-comps-only`, implying `--comps`,
which intentionally skips those factors while writing independent local PNG
comps. Preserve all screenshot checks, filesystem ownership and alias checks,
ambiguous local factors, and other unsupported-comp errors. Reject `--pass`
before capture. Default `--comps` continues to report a Figma refusal.

Skipping a provider-owned factor must not suppress a missing screenshot or a
local path aliasing any managed PNG, including owners outside the selection.
The caller remains responsible for a later provider refresh. No credentials,
provider network calls, new dependencies, or rendered baselines are involved.
