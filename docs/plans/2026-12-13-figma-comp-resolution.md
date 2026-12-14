# Comp resolution delivery

- **Status:** Active
- **Date:** 2026-12-13
- **Related:** #108

1. Reproduce an undersized valid PNG being accepted for a larger target.
2. Add actual pixel dimensions to the rendering result and reject undersized
   results before staging; preserve owned PNG buffers and cache semantics.
3. Cover width, height, shared-frame targets and valid sufficient images. Require
   complete coverage, lint and a full gate before publication. The provider adapter
   must derive dimensions from PNG bytes, never from requested dimensions.
