# Local comp capture delivery

- **Status:** Live
- **Related:** #108
- **Spec:** [Capture alongside Figma](../specs/2026-12-14-local-comp-capture.md)

1. Reproduce the absent selective mode through the public CLI with a mixed
   Figma/local screen; assert preserved bytes/source and successful local output.
2. Prove missing screenshots, provider aliases and `--pass` still fail.
3. Add the explicit flag and skip only direct provider-owned factors before
   checking local ambiguity. Keep ordinary capture behavior unchanged.
4. Update authored CLI reference and synopsis, run `make ci build wasm site`,
   then publish a focused prerequisite PR for review and CI. Integrate it into
   the optional workflow only after acceptance and test the real capture stage.
