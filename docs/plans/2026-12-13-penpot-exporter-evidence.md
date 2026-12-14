# Penpot exporter evidence follow-up

Part of #112. Extend the merged local API specification with real exporter and
PAT-only RPC captures; preserve its hosted acceptance boundary.

1. Use a fresh isolated official 2.20.0 localhost-only deployment and synthetic account/file.
2. Persist a board through validated RPC and read its revision/shape back.
3. Probe native exporter encoding, session rendering, and token-only authentication separately.
4. Record complete credential-free requests/responses and PNG functional facts.
5. Update the existing spec, verify fixture consistency and secrets, run `make ci build`,
   then publish a focused PR for current-head review and CI. Keep #112 open.

No new consumer, dependency, CI configuration or pixel baseline is introduced.
