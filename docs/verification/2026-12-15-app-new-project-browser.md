# New Project browser boundary verification

- **Status:** Live
- **Date:** 2026-12-15
- **Related:** #134

Regression tests exercise synchronous picker invocation, exact UTF-8 starter
writes, empty-folder preflight including hidden entries, unsafe and bounded-plan
refusal, rechecking after asynchronous core work, conflicts appearing during
creation, original partial-write errors, cancellation and Recent failures.
Recent storage is best-effort: a failure returns the created host and its cause
as a warning. starboard.yaml is written last so incomplete starters do not appear
ready to open.

Not verified by this layer: real OS picker UI, desktop creation, app dialog or
project-switch lifecycle. Browser File System Access exposes no atomic exclusive
file creation or ancestor identity; avoid editing the selected folder concurrently
in another app. Per-file existence checks catch observed conflicts but cannot
promise an external-process lock. The native layer uses create-new writes.
