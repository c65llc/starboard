# Firefox ARIA reflection workaround removal

- **Related:** #1

Playwright [reported the Firefox repair on its 1.66 development branch](https://github.com/microsoft/playwright/issues/44135). The [stable 1.66.0 release](https://github.com/microsoft/playwright/releases/tag/v1.66.0) ships Firefox 162 and its installed patched browser revision is 1586, later than the upstream verified revision 1575. The browser version's native reflected ARIA property remains available in the page.

The Firefox regression first failed on the old test fixture when it asserted that `ariaLabelledByElements` is available. After updating the pinned app Playwright dependency and removing the fixture's prototype modification, the existing two-world role assertions and the new reflection assertion passed on Firefox 162 (revision 1586). The source scan preventing use of reflected properties was specific to the removed workaround; the shared test import guard and Firefox-specific behavior regression remain.

Dependency age gate on 2026-12-19 UTC: three changed versions checked, three passed, zero younger than 72 hours. Registry publication timestamps for `@playwright/test`, `playwright` and `playwright-core` 1.66.0 were 2026-12-10 19:55:20, 19:53:14 and 19:57:13 UTC respectively. The 1.66.1 candidate was younger than the repository's three-day threshold. The lock diff changes only the three Playwright versions and the matching axe peer reference.

The app's supported browser matrix and the existing local and protected CI gates still apply. The separately managed website has its own browser dependency and was outside this app regression.


## Browser performance instrumentation (#288)

The complete Go gate and workspace tests passed, as did 608 browser correctness
cases. The serial performance lane failed on Chromium's large-project drag:
110 ms long task, 109 ms in rendering with no attributed scripts or layout.
The unchanged test reproduced a 115 ms long task at the same 1.50 slowdown in
a focused traced control. With the same fixture, Chromium, slowdown, worker
count and assertion, the diagnostic run with `--trace=off` passed. Playwright's
trace capture adds page work during the measured operation; the performance
lane therefore runs without trace capture, as Gantry's timed lane already does.
Correctness tests retain failure traces. The 100 ms budget, calibration,
300-screen fixture, serial execution, undo and all original assertions remain
in force. The initial failed full gate is retained as negative evidence; a new
full gate is required on the final commit.
