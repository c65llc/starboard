# Widget authoring delivery

- **Status:** Active
- **Spec:** ../specs/2026-12-11-widget-authoring-design.md
- **Related:** #96

1. Geometry API: write failing SVG/geometry/error/bridge tests, expose standalone
   widget bounds through core and the worker, and run full Go/WASM/web gates.
2. Shared editor support: generalize canvas edit targets and selection/history
   context for widgets while retaining screen behavior. Test both target kinds.
3. Structured UI: add definition routing, Library/Inspector entry points, metadata
   and region authoring, inherited read-only presentation, and browser round trips.
4. Dogfood from Corten; verify shared properties and supported overrides against
   generated/native consumers, recording unverified runtime scenarios honestly.

Use one deliberately sequenced stack with focused commits/PRs. Each layer stands
alone, runs the full gate and receives automated review before bottom-up merge.
Do not replace canvas/structured authoring with a raw JSON-only editor.
