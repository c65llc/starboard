# Pure file-wide comp scale planning

- **Status:** Proposed
- **Date:** 2026-12-13
- **Related:** #108

Given positive finite frame geometry and positive integer form-factor dimensions,
compute the greatest required width/height ratio across all targets in one Figma
file. Clamp only to the supported minimum scale 0.01. Reject an empty batch,
invalid dimensions, a scale above 4, or any conservatively rounded export over
32 million pixels. Return a typed actionable error and leave inputs unchanged.
This package has no network, registry, filesystem or infrastructure dependency.
Provider PNGs remain unchanged as explained in the scale ADR.
