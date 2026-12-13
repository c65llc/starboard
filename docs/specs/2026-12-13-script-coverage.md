# Script coverage metadata preparation

Related: #183

Parallel CLI script children share Go coverage output. Cold metadata writers can collide on a timestamp-only temporary filename, adding stderr and failing the real command assertions. Run one read-only CLI command serially before any scripts start, allowing its exit hook to prepare shared immutable metadata. Go 1.27 cannot initialize a test binary through runtime/coverage.WriteMetaDir before that hook. Preserve parallelism, counters, race detection, assertions, and coverage floors. Preparation failure must stop execution and retain its cause. Ordinary uncovered runs require no preparation.
