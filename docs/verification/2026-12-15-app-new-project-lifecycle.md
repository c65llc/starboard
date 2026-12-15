# New Project lifecycle verification

- **Status:** Live
- **Date:** 2026-12-15
- **Related:** #134

Failing-first controller tests exercise platform/capability/pending-change guards,
isolated input arrays, duplicate requests, picker cancellation, original errors,
Recent warnings, pending changes appearing during creation and superseded
creation/open completions and failures. State tests prove projectSession advances
at each open intent before loading, even when reopening the same host, and on
close. Reload retains the session so an operation's own filesystem notifications
do not invalidate its ownership.

A host adapter must invoke its browser picker during the gesture, then check the
provided current() guard after core initialization and before writing. Opening
must synchronously advance the application session and resolve true only for that
same shown project. An opening failure names the folder already created and is
also surfaced through the current session's notice.

Not verified by this layer: the store's actual adapters, rendered dialog/menu,
browser picker or manual packaged native interaction. Those acceptance steps
remain in the next UI layer.
