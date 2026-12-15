# Create a project from the app

- **Status:** Live
- **Date:** 2026-12-15
- **Related:** #134

File → New Project… creates the CLI's canonical starter files in a folder the
user explicitly chooses and opens the resulting project. The start sidebar offers
the same action before any project is open. Platforms default to web in the form;
custom lower-case platform names are accepted by the same Go scaffold validation.

Creation requires an empty folder, including hidden entries. Existing projects or
other files are refused before writes; the action never converts an existing
repository in place. Cancellation leaves the open project and destination intact.
Concurrent requests are locked out, and late results cannot replace a later
project or its notices. Failure reports the original cause and a recovery step;
a partial filesystem failure must identify that the folder may need inspection.

The Go core exposes pure Init(platforms), returning all starter file bytes through
the existing scaffold implementation without reading or writing the filesystem.
The worker exports the same operation. Chromium uses its granted folder handle;
the desktop uses its native folder picker and confined create-new file writes,
then registers the successfully initialized project. Both use the same pure Go
starter plan, and creation executes no project command. Native creation is included in the
Tauri manifest, capability and invoke handler. Read-only browser hosts do not
claim folder creation, and an editor panel cannot create outside its workspace.

Deliver three focused layers: pure core/worker contract, safe native/browser
creation boundaries, then the app dialog/menu/lifecycle with rendered acceptance.
Host and UI layers may be split further to keep reviews focused.
Each layer independently builds, passes make ci and its routed checks, receives
current-head Codex review, passes protected CI, and merges through the queue.
Only the New Project item of #134 is completed by this stack.
