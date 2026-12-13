# WASM JSON runtime verification

- **Date:** 2026-12-12
- **Related:** #106

The complete worker candidate 6f4dba7 originally failed the raw WASM budget at
8,400,227 bytes. The retained classic-JSON experiment measured 7,430,945 bytes;
all 40 real-worker tests and core/bridge Go tests passed against the default
native CLI. The same API and unchanged raw/Brotli assertions were retained.

Runtime-support layer 910fe79 passed the full `CI=1 make ci web-test` gate through
the shared coordinator: formatter/SPDX/lint/race/coverage/build/design/docs,
classic-backend linked-library tests and dependency guard, workspace lint and
production builds, 39 core + 774 app + 51 extension units. Its smaller schema-only
bundle measured 7,372,206 bytes. This layer does not itself contain worker scene
exposure, so its unit counts are distinct from the complete candidate's 40.

Integrated worker browser/native/site checks, current-head Codex and all cloud
CI remain required. No external design-tool runtime was exercised.

Current-main/freeform-clipping integration passed at
0723a5959beff2203f3973fa3cdd996b58b72730 on Node 24.18.0: full
make ci web-test, including Go/race/coverage/lint/design checks, matching
classic-profile WASM vet/build and dependency-closure guard, full production/
workspace builds, 39 core + 826 app + 53 extension units. Raw WASM is
7,372,206 bytes; both unchanged byte caps and exact decompression passed.
Following parent/evidence updates change documentation only. New scene worker,
CLI/MCP, browser/native and external design-tool acceptance remain separate;
fresh exact-head review and all CI remain required.
