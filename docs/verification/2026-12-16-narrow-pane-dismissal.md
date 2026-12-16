# Narrow pane verification

Part of c65llc/airframe#319. Shared AppShell and its corresponding manifest entry updated identically
in all three isolated sibling checkouts. Gantry has pre-existing newer studio
and suite-catalog entries; those unrelated manifest entries are preserved. Airframe's original authoring regression
failed before the shared fix. No dependencies, policy exceptions or jobs added.

Local full web build/lint/unit gate passed. Focused shared-pane dismissal and
existing shell checks: 34 passed, zero skipped/flaky/unexpected, in the
repository's Chromium and WebKit projects, including Axe and focus assertions.
The existing Firefox project does not select these specs; no Firefox acceptance
is claimed for this sibling. Airframe independently exercises all three browsers.

Evidence: /private/tmp/corten-buildout.8CY781/native-contract-validation/
starboard-narrow-full-web-test.log and starboard-narrow-e2e-results.json.
Browser plugin not available; used the existing production-build Playwright lane.

Not verified: packaged native windows/file pickers or every sibling editing flow.

## Review correction: project-menu clipping

Automated review identified the whole-toolbar scrollport clipping its absolutely
positioned project dropdown. The new regression failed with Close Project at
viewport intersection ratio zero. Scrolling now belongs to a controls-only
wrapper beside ProjectMenu; wide layout uses display: contents. The shared
AppShell implementation and matching manifest entry remain identical. The added
regression opens and pointer-activates Close Project at 900px and 390px.

After the correction, the full web gate and 36 focused Chromium/WebKit checks
passed, including project-menu viewport and real pointer activation at both widths.
No skipped/flaky/unexpected focused cases. Evidence: starboard-menu-fixed-gates.log
and starboard-narrow-e2e-results.json.
