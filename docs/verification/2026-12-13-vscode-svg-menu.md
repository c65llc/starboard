# Editor File menu SVG acceptance

- **Status:** Focused native acceptance verified; full exact-head gate before publication
- **Date:** 2026-12-13
- **Related:** #134

The real VS Code webview regression first failed with “The editor panel has no
File menu”; all 27 existing panel cases passed. After adding an embed-only File
menu, all 28 native panel cases pass. The new case clicks the actual File button
and Export Wireframe SVG item, observes its visible Saved notice, verifies exact
canonical renderer bytes at the chosen destination and unchanged project source
bytes, and requires exactly one dialog choice. Only the trusted dialog-choice
port is scripted; core, webview DOM, IPC and workspace filesystem are real.

Three component consumers cover keyboard opening/item focus, one command call,
reactive disabled state, Escape focus restoration and outside dismissal. The
component reuses the existing reactive command source and existing menu styles.
Shared shell files are unchanged. Test-only fixed-action messages require the
existing integration-test config and admit no script, selector or destination.

The exact-head full build/browser/all-native-suite results are recorded in PR
evidence before publication. No dependencies, locks, generated source, CI,
timeouts, retries, assertions or capability guards changed.

Not verified: interactive OS save-dialog clicks, remote provider UI, external
writer locks/aliases, Windows/Linux native GUI acceptance or Corten. The remaining
five command groups in #134 remain required independent work.
