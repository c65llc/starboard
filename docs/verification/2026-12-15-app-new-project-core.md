# New Project core verification

- **Status:** Live
- **Date:** 2026-12-15
- **Related:** #134

The pure Init API must produce byte-identical files to the real CLI for empty,
known, custom and repeated platform selections. Invalid platforms return no
partial plan and an actionable error. Inputs and previous results are not shared.
The JSON/worker boundary refuses malformed types and unknown fields.

Record red/green tests and the exact tested commit in the PR evidence table.
This layer does not select folders, write files, install a native command or
render a menu/dialog. Those acceptance steps remain with the host/UI layers.
