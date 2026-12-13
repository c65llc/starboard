# Derived Figma comp cache store

- **Status:** Proposed
- **Date:** 2026-12-13
- **Related:** #108

Store only versioned fingerprints keyed by screen/form factor in ignored
`.starboard/figma-comps.json`. A reusable entry requires the canonical source,
remote version, output path, requested dimensions and current committed PNG
bytes to match. Validate the comp before any filesystem read. Bound cache reads
to 1 MiB and PNG reads to 32 MiB with a 32-million-pixel decode limit. Preserve
other targets when recording successfully committed PNGs; never write PNGs here.
Missing cache/output is a miss. Malformed, unsupported or unreadable cache state
and failed cache writes retain typed causes for best-effort caller warnings.
No URL, token, signed reference or image bytes belong in cache JSON. Use existing
filesystem ports and atomic project writer; no dependencies or CI changes.
