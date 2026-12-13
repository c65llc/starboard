# Widget authoring delivery

- **Status:** Active
- **Spec:** ../specs/2026-12-11-widget-authoring-design.md
- **Related:** #96

1. Geometry API: write failing SVG/geometry/error/bridge tests, expose standalone
   widget bounds through core and the worker, and run full Go/WASM/web gates.
2. Shared editor support: generalize canvas edit targets and selection/history
   context for widgets while retaining screen behavior. Test both target kinds.
3. Validated writes: reject newly introduced widget errors before changing app files
   or registering an extension write result; share validation with canvas dry runs.
   Keep pre-existing unrelated errors editable and preserve source repair.
4. Structured UI: add definition routing, Library/Inspector entry points, metadata
   and region authoring, inherited read-only presentation, and browser round trips.
5. Dogfood from Corten; verify shared properties and supported overrides against
   generated/native consumers, recording unverified runtime scenarios honestly.

Use one deliberately sequenced stack with focused commits/PRs. Each layer stands
alone, runs the full gate and receives automated review before bottom-up merge.
Do not replace canvas/structured authoring with a raw JSON-only editor.

Codex PR #130 constraint-identity follow-up: first reproduce a transaction that
fixes a missing layout while removing the required title at the same diagnostic
path. Distinguish stable schema constraints while retaining positional identity,
line-movement tolerance and contextual suggestions for other rules. Re-run the
real-worker validation cases and complete combined local/CI review gates.
