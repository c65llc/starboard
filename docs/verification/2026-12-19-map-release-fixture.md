# Map pointer-release regression verification

- **Related:** #303

The protected merge-group WebKit run for PR #300 passed the no-button hover
following the outside release, then failed the second gesture's assertion by
comparing an earlier scroll top of 24 with 0. The second physical gesture
reused the first gesture's hit point and baseline, despite possible native
WebKit scrolling. This is the same fixture that #55 previously adjusted for
native outside-drag autoscroll.

The two scenarios now open independent maps. The missed-release scenario
chooses fresh background coordinates and captures the browser's real pointer
identity and scroll position. It verifies that a no-button move drops the
press, that an additional synthetic held-button move cannot revive it, and
that a real release followed by hover leaves its own baseline intact. Both
cases still check axe and CSP. Workspace lint/typecheck passed. The full
browser and local gates are required before submission.
