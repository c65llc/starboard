# Penpot outline import plan

- **Related:** #115
- **Spec:** [Penpot board outline import](../specs/2026-12-19-penpot-outline.md)

1. Reproduce the recorded Penpot 2.20.0 saved flex/grid board shapes and
   malformed tree cases in a failing-first pure RPC decoder test.
2. Validate the selected board, ordered shape tree and native layout records.
3. Connect the verified GET-file RPC transport and saved-file/board URL entry
   points. Add shared outline projection, metadata recovery and previewed edits.
4. Verify plugin draw/import round trip and a real hand-built board, then test
   the CLI and previewed MCP tool through the complete local gate.
