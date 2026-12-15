# Widget token-link host verification

- **Status:** Live
- **Date:** 2026-12-14
- **Related:** #134

The new proxy regression first failed with core.linkWidget unavailable in the
editor panel. It passes after forwarding through the fixed allowlist. Guards
accept exactly files and a nonempty widget ID bounded to 4096 characters and
refuse missing, oversized, non-string or extra arguments.

The native themed fixture adds a real widget and declared token to a disposable
workspace. A forged page snapshot must not influence the host result. Computing
it must change no file; an altered result must be refused. A fresh exact result
may be written and a repeated link must be empty. The fixture restores its
source and contract after the test. Existing EditLog/current-source guards remain
responsible for stale results and file conflicts.

Before publication run make ci, the full web build and tests, all native VS Code
suites and the site. The PR evidence table records their actual results and tested
commit; an unrun check is not passing evidence. No generated visual baselines,
dependencies or lockfiles are part of this layer.

Not verified by this layer: Library button rendering and keyboard interaction,
app save/undo integration or a manual desktop application. Those belong to the
second delivery layer. No Penpot/Figma hosted account behavior is claimed.
