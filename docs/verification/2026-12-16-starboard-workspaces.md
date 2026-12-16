# Starboard editing and walkthrough verification

- **Status:** Live
- **Date:** 2026-12-16
- **Related:** [UIJIG #37](https://github.com/c65llc/ui-jig/issues/37)

The native Greenhouse flow editor reproduced a read-only property exception
from Mermaid's dependencies. The reduced Node reproduction identified the
inherited assignment to the frozen prototype. The new browser regressions
verify the linked diagram under the desktop prototype freeze and the
ordered-step fallback for a malformed diagram in Chromium and WebKit.

Screen property changes are staged through Starboard's validated edit
engine. The save plan uses the generated outputs from the edited files
and submits both through the existing checked write and undo queue.
The tests cover repeated property edits, generated-output changes, recovery
on a generation error, and ancestor-preserving outline filtering.

The remaining acceptance checks are a native screen-to-walkthrough pass
against the final landed builds and publishing the recaptured product
visuals.
