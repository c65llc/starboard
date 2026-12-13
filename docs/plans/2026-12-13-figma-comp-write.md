# Primary comp write plan

Related: #108, #187

1. Write failing real-PNG consumer tests for PNG-before-registry ordering,
   stale snapshots, cancellation, unchanged bytes and accurate partial writes.
2. Apply the precomputed immutable plan through the existing atomic writer,
   updating only expected snapshot state after successful own writes.
3. Verify injected source/output edits between writes, original filesystem causes
   and no premature version recording; run race coverage and lint. Resume full
   gates only after upstream #187 is repaired, then require exact-head review/CI.
