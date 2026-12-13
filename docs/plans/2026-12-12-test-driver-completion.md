# Shared test-driver repairs

- **Status:** Active
- **Spec:** ../specs/2026-12-12-test-driver-completion.md
- **Related:** #153, #154, #156, #157

1. Preserve the observed failed CI/native traces and existing failing-first tests.
2. Apply the tested picker, wheel-modifier and short-profile repairs on main.
3. Add a failing regression for complete profile artifact preservation, then
   preserve all diagnostic state while retaining original collection errors.
4. Run Go/build/unit, targeted three-browser, full browser/performance and all
   native suites. Record tested SHAs; request Codex review and merge only green.
5. Merge this shared prerequisite into the feature stacks rather than maintaining
   differing copies of the drivers.

For #157, retain the failed combined-run trace, wait for the existing canvas
aria-busy signal to clear after undo, then run the cancellation cases and full
gates again on the changed driver.
