# Malformed-entry repair delivery

- **Status:** Active
- **Spec:** ../specs/2026-12-12-malformed-region-removal.md
- **Related:** #96, #137

1. Reproduce removal failure through the public core API and real WASM transaction.
2. Allow a malformed final indexed node only for removal; preserve strict ancestor,
   shape and bounds validation for all other operations.
3. Verify neighboring bytes, remaining source diagnostics and strict counterexamples.
4. Run `make ci` and `CI=1 make web-e2e`; publish a focused layer before the definition
   editor, then replay its Chromium/WebKit removal regression.
