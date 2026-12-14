# Comp CLI check plan

Related: #108, #187

1. Write failing command/selector and real recorded-HTTP tests, covering empty
   selection, unknown selectors, invalid sources/dimensions, missing token,
   file-wide metadata batching, stale/current JSON and zero image/cache writes.
2. Register the group/check command and private per-invocation dependency seam;
   preserve existing Run stdout error behavior and exact command-table assertions.
3. Run targeted race/coverage, complete Go lint/build, and the full local gate
   after #187 resolves. Implement pull as a separate focused child review layer.

4. Add a failing-first synopsis assertion to the existing CLI reference test;
   fix the authored website summary and run the complete Go/build/site gate.
