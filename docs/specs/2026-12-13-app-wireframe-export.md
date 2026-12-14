# Export screen and widget wireframes from the app

- **Status:** Proposed
- **Date:** 2026-12-13
- **Related:** #134

## UI design pass

The flow is Screens or a widget definition → File → Export Wireframe SVG… →
a saved SVG. Reuse the existing shared File menu through Starboard's adapter;
add no new toolbar, style or shortcut. The screen export uses the form factor
currently shown. Widget exports use the full shared definition, including an
inherited read-only definition. Outside those documents, or when the selected
document/form factor no longer exists, disable the command.

## Behavior

Use core.render for screens and core.renderWidget for widgets, with the current
wireframe theme. Export the exact renderer output with image/svg+xml MIME and a
safe suggested filename. Export is separate from project writes and undo history;
view-only projects can export. Browser downloads, the desktop save dialog and
the VS Code extension's save dialog must use their appropriate host boundary.
Cancellation is not an error. A render/save failure names the failed operation
and next step. Never start an export/save from a late response after the project,
source files, target, form factor or theme changed, or replace a newer notice.

## Delivery and verification

First add a pure typed target/render boundary with consumer tests. Then integrate
the host save boundaries and menu controller in focused independently passing
layers. Add browser menu-to-download tests for screen/form-factor and widget SVGs,
keyboard access, no project writes, errors and stale responses. Record the native
dialog checks that were not run. Do not close #134 until all six named CLI command
groups in that issue are delivered and their acceptance is verified.

## VS Code export authorization

The panel is untrusted. A save request carries a safe filename hint and SVG text,
never a destination URI. The extension admits only exact SVG bytes produced by
its own core renderer from its authoritative project read. It keeps at most eight
SHA-256 render/source fingerprints per panel, without retaining SVG or source
text. Source fingerprints include sorted own file paths and exact text, so object
insertion order is irrelevant and path/text boundaries remain unambiguous.

Before an asynchronous render, `SvgExportLog.begin(files)` captures the current
source fingerprint and invalidation epoch. Its single-use `record(svg)` receipt
admits the result only while that epoch is current. `claim(svg, files)` consumes
one matching render and returns an `isCurrent(files)` grant. Clear the log on
project invalidation, reread and disposal: this invalidates pending render receipts
and already claimed grants, including a change away and back to identical text.
Different panels have separate logs. Recheck the grant after the save dialog and
before writing; refuse stale output and preserve dirty editor buffers. Cancellation
writes nothing. No panel-controlled URI or arbitrary SVG receives authorization.

The fingerprint guard is a focused prerequisite; its unit tests do not prove
message validation, dialog behavior, exact filesystem bytes or rendered VS Code UI.
Those adapters and real extension acceptance remain required in following layers.

The guarded `exportSvg` panel request contains exactly `type`, a nonnegative safe
integer `id`, `filename` and `svg`. The filename is a bounded SVG basename with
no directory, URI or control characters; SVG text is nonempty and bounded by the
existing `MAX_CORE_CHARS` transport limit. Extra destination/path fields are
refused. A successful reply is strictly boolean: saved or user-cancelled. Payload
validation grants no filesystem authority; the extension must also consume the
current renderer authorization before showing a dialog or writing. Do not expose
the host's save capability until that backend is connected and verified.

### VS Code save-dialog adapter

`saveSvgExport(context, filename, svg, grant, chooseDestination?)` is the extension
boundary. The context supplies the project root and a fresh authoritative source
reader. Validate the guarded request and grant before showing VS Code's SVG save
dialog; cancellation returns false. Only its selected SVG URI is writable. Recheck
fresh source identity after the dialog, then reject a dirty destination buffer
immediately before `workspace.fs.writeFile` writes exact UTF-8 renderer bytes.
Use the workspace filesystem API so remote providers keep working. Read/dialog/
write failures preserve their original causes in `SvgSaveError` and name the next
step. Inject only the dialog function in headless tests; real editor acceptance
must exercise actual buffers/files. These checks do not claim an OS lock against
external writers or a guaranteed atomic remote-filesystem replacement.

### Panel activation

Keep one authorization log and invalidation generation per live panel. Capture
the generation before any async authoritative read; record only current screen
or whole-widget renderer results. Clear immediately on project invalidation,
reread, authorized project-write attempts and disposal. A stale read/render cannot
repopulate the log after invalidation. Consume an exact result before calling the
save boundary. The trusted `Commands.ui` dialog port can choose the destination;
webview messages never can. Enable `VscodeHost.exportSvg` only in the same coherent
layer as this backend enforcement. Verify forged/stale requests and exact files
through the real extension host, in addition to producer protocol unit tests.

## Editor panel entry point

The VS Code embed owns a smaller header than the shared application shell. It
must expose a File button with Export Wireframe SVG, using the same reactive
command source and capability checks. Opening with keyboard focuses the item;
Escape returns focus to File; clicking outside closes it. Unsupported routes and
in-flight exports keep the item disabled. The shared shell stays unchanged.
