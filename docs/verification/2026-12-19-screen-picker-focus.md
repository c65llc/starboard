# New screen pointer focus verification

Related: #284.

The original full toolbar browser gate failed the unchanged empty-registry New
screen case in WebKit. A temporary event observer reproduced pointerdown and
mousedown on the action, then focusout to window-main before click. The observer
was removed. The new production-browser regression failed on pointer-down focus
in both Chromium and WebKit before implementation.

The action now prevents pointer-down focus transfer, matching the screen options.
All six New screen cases pass in Chromium and WebKit: retained field focus during
press, dialog opening on release, Escape return focus, keyboard activation, input
validation and saving. Safari traversal uses Option-Tab as the suite's existing
keyboard tests do. The original creation cases and deadlines are unchanged.

The full web build/lint/unit gate and three-browser correctness gate pass (609
passed, 23 existing capability skips). The full make ci gate passes. The documented
PR-scoped standards audit reports 11 passes, one existing workflow hygiene warning
and no failures. The full-repository audit retains existing website-link failures;
while updating the live documentation index, its source-token link was corrected
to the actual website/design-system directory. No broad baseline is suppressed.

On implementation commit b155d2241f023d715f5677d46f27766547040761, the full
VS Code integration suites, VSIX packaging/validation, desktop tests, denied-warning
Clippy and locked native desktop build also passed on local macOS. This subsequent
verification update changes documentation only. Packaged interactive QA, assistive
technology and all locale/environment combinations remain unverified. No dependency, lockfile, generated source or CI configuration changes.
