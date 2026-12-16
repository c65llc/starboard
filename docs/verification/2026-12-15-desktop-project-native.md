# Desktop project command native verification

- **Status:** Live
- **Date:** 2026-12-15
- **Related:** #134

Failing-first tests exercise registered-root authorization, exact bounded regular
configuration checks, config-link and retargeted-root refusal, serialized jobs,
cancel-before-start delivery, unrelated cancellation, bounded recent IDs and
shutdown cleanup. The compiled Tauri RuntimeAuthority test failed until both
project_command and cancel_project_command were registered in the manifest,
main-window capability and invoke handler. Other windows and remote origins are
refused.

Native confirmation names the project and the action's effects. Capture explicitly
warns that capture.command executes project code; base update includes its exact
immutable target and skills includes the selected agents. Configuration is checked
before confirmation and again immediately before execution. A blocking task owns
the job ticket until the runner's child cleanup completes, even if its invoking
response disappears.

Normal window-close and quit cancel jobs and wait for running cleanup. A still
running job prevents close after five seconds and presents a recovery step; a
pending dialog cannot start after closing. The API's recent cancellation/retired
history holds 64 IDs; clients generate fresh UUIDs for new operations.

Not verified here: manually clicking native confirmations/quit in a packaged app,
all OS-specific shutdown behavior, typed frontend host/controller integration or
the rendered command dialogs. File/config checks retain the documented native
boundary's external-writer race between checking and use. Detached project daemons
are not sandbox-contained; their inherited output cannot hold a completed command
open, and incomplete diagnostics are labeled truncated.
