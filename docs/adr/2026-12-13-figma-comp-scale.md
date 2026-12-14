# Preserve provider PNGs at one sufficient file scale

- **Status:** Proposed
- **Date:** 2026-12-13
- **Related:** #108
- **Extends:** Figma comp contract and frame geometry plans

## Context

Figma accepts one scale per batched file image request. Form-factor targets can
need different scales. Gantry's existing fidelity comparator normalizes both
images to 320 pixels wide and the capture's aspect ratio; it does not require a
comp to have exactly the capture's dimensions. Per-target downsampling would add
an image-quality conversion without improving that contract.

## Decision

Choose the largest width/height ratio required by any selected target in a file,
with Figma's minimum 0.01. Reject scales above 4 or any export over 32 million
pixels before rendering. Preserve provider PNG bytes for each destination,
including higher resolution for targets needing less scale. Preserve frame
aspect ratios and do not add a resampling dependency. The downloader independently
validates actual dimensions, guarding service responses and caps.

## Consequences

A file still needs only one deduplicated image request. Large target sets can
produce larger committed images than individual exports. Unsupported combinations
fail with a next step instead of silently accepting Figma's automatic downscaling.
The initial per-target downsampling plan is replaced by this simpler behavior;
Gantry's algorithm and generated/captured source layout remain unchanged.
