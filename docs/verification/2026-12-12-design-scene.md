
CI at `78a752d` failed Firefox's Ctrl+wheel case before zoom exceeded 100%;
484 correctness cases passed and 20 existing skips remained. #156 tracks this
failed evidence. The driver now holds Control/Meta until its existing zoom
acknowledgment and releases in finally. Playwright's mouse.wheel is asynchronous
with respect to scrolling (https://playwright.dev/docs/api/class-mouse#mouse-wheel).
Pointer-anchor, plain-wheel, no-worker-post, page-scroll, axe and CSP assertions
and all deadlines remain unchanged. This synchronization repair requires targeted
three-browser and full-lane validation; the old failed run is not retried unchanged.
