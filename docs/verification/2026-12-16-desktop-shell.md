# Mac workspace verification

- **Status:** Live
- **Date:** 2026-12-16
- **Related:** [UIJIG #37](https://github.com/c65llc/ui-jig/issues/37)

The shell keeps the three separate windows. Its launcher names fixed
bundle IDs; search in this slice resolves screens, regions and flows
from the project on screen. The project identity badge distinguishes a
temporary example from a disk project, and reads the current branch
from the opened project's Git metadata when available.

Starboard was used to render the existing project window and
walkthrough. A scratch Starboard project then modeled the workspace,
search dialog and presentation stage. Starboard formatted and generated
the layout, navigation map and walkthrough, and strict lint reported
zero findings. Gantry's toolbar ruling identified the original
one-toolbar constraint, which the shared Airframe design update amends.

The workspace tests cover scoped search, ranking, shortcuts and
inspector policy. The desktop gate covers the native allowlist,
branch decoding, and existing host, I/O, undo and capability tests.
The review records full-gate and native-window results for the PR head.
The three-way record index, history across windows, capture workflows
and per-app editor acceptance remain separate rollout checks.
