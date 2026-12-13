# WASM JSON runtime

- **Status:** Active
- **Date:** 2026-12-12
- **Related:** #106

Keep the complete scene API and unchanged raw/Brotli budgets. Build the WASM
entry point with Go's classic encoding/json implementation and test every linked
project library with the same backend. Keep the native CLI on its normal build
so existing real-worker comparisons also exercise cross-backend parity. Reject
accidental json/v2 linkage. No dependencies, wire fields or capabilities change.
