# Verify returned comp resolution

- **Status:** Proposed
- **Date:** 2026-12-13
- **Related:** #108

A sufficient requested scale is not proof that a provider returned enough pixels.
The rendering boundary must supply validated PNG bytes with their actual decoded
pixel dimensions. Before staging a change, reject an image smaller than its
configured form-factor width or height. Return no staged changes on any failure.
Keep the provider bytes unchanged and retain typed actionable errors. Decoding
belongs in the infrastructure adapter; the application consumes a small typed
result without depending on an image codec. No new source vocabulary or dependency.
