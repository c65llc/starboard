# Desktop project commands

- **Status:** Live
- **Date:** 2026-12-15
- **Related:** #134

Expose Project → Capture Screens, Project → Base… and Set Up Agent Skills… in
Starboard's desktop shell. Other hosts do not advertise executable capabilities.
Use the CLI bundled beside the desktop executable, never a webview-provided
executable or shell command. Fixed typed actions select capture, extends
status/fetch/vendor/update and skills install, with validated data arguments.

Capture runs the selected project's capture.command only after a native dialog
identifies the project and explains that its code will execute. Base shows status,
fetches and vendors the configured pin, and previews/applies updates to an explicit
immutable commit. Agent setup offers the CLI's six agent names or autodetection,
previews the install and preserves the CLI's edited-file staging behavior.

Only roots opened through the native picker/recent/argument boundary are usable.
Refuse dirty app state and changed configuration before execution. Serialize jobs,
bound retained diagnostic output, support cancellation and a five-minute deadline,
and end the command's process tree. Never log raw command output. Show escaped
output and preserve errors with recovery steps. Reload after writes, including
partial failures, only if the same project session remains current; late results
must not overwrite another session's state or notices.

Every delivery layer passes the full local gate, current-head Codex review, all
original CI jobs and protected merge checks. Browser/native picker clicks and
platform-specific process supervision limits must be explicit in verification.
