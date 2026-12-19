# Pinned extends timeout diagnostics

- **Status:** Partial investigation
- **Related:** #279
- **Baseline:** `6b76b810130338724ef32a676d2e324ccf706474`

The existing network timeout discarded the Git command's failure. A failing-first
regression in `TestNetworkTimeout` reproduces the missing DNS diagnostic through
fetch, ref resolution and project loading. The timeout retains its typed identity
and bounded duration. The error chain now also retains the command failure while
its displayed message uses a fixed, corrective category. Arbitrary command output
is kept out of the displayed message, including URLs and credential-helper text.
The category tests cover DNS, proxy, authentication, certificate, connection, HTTP,
cache locking and unclassified errors; all use synthetic private-value sentinels.

The exact pinned Airframe commit `9edbcc829983096502c7e3b0cf164614c3f2690d`
was fetched through the built CLI into a fresh temporary cache in 1.030 seconds.
An offline fetch then confirmed the same pin was cached. There was no local-source
override. The full local Go gate and production CLI build passed. The extends
package has 95.5% statement coverage, and the new diagnostic methods have 100%.

The previous merge-queue run [50423240293](https://github.com/c65llc/starboard/actions/runs/50423240293)
failed lint on two attempts, while the Go test, web, desktop, extension and site
jobs passed. The later queue run [50428175752](https://github.com/c65llc/starboard/actions/runs/50428175752)
for #278 succeeded and the PR merged. Six subsequent queue runs also succeeded.
This evidence does not identify the cause of the intermittent hosted-runner
failures. The regression uses deterministic synthetic Git output. Controlled hosted
transport, server, credential and cache measurements remain pending under #279.

The pinned standards audit reported nine passes, two warnings (workflow path
scoping and unchecked Go results) and an existing documentation-link failure.
The product's documented site-relative link convention is checked by the site
build. No new dependencies, pins, cache behavior, time limits or CI configuration
were changed. The remaining acceptance requires current-head review and CI.
