# Comp scale planning delivery

- **Status:** Active
- **Date:** 2026-12-13
- **Related:** #108

1. Write failing consumer tests for width/height selection, mixed targets, exact
   endpoint limits, invalid/non-finite geometry, unsupported scale and pixel caps.
2. Implement the smallest pure planning function and typed error, with 100% tests.
3. Update the initial downsampling plan and document the provider-byte decision.
   Run race coverage, complete lint and full gates before publication and review.
