# Comp pull CLI plan

Related: #108, #187

1. Add failing real-HTTP/PNG command tests for file-wide batching, original bytes,
   recorded versions, no-op cache reuse, safe JSON and default empty/token behavior.
2. Compose snapshots, Pull, Apply and expected-digest cache recording in a narrow
   filesystem/write controller. Test intervening source/output edits and injected
   primary/cache failures with exact completed paths and retained causes.
3. Verify CLI/affected package race coverage, lint and full builds; run default
   gates after #187 resolves, then exact-head Codex/CI/queue. Finish the reproducible
   Gantry chain and optional-token workflow as subsequent acceptance layers.
