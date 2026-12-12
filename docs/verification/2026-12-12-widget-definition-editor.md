# Widget definition editor verification

- **Related:** #96
- **Scope:** Definition navigation, metadata, shared region authoring and preview.

The Library and instance Inspector open the shared widget definition. Its own route
uses the existing canvas, tree and Inspector, without inventing form-factor layouts
for widgets. The base origin remains visible and inherited definitions use disabled
native fields and an inspectable preview. Undo/redo restores the document and region.

## Evidence

- Regression tests first reproduced missing definition routes, same-ID history
  confusion, widget lint navigation and hidden optional list-template names.
- Chromium and WebKit cover metadata and Unicode labels, source preservation,
  save/reopen, shared instance updates, explicit instance and phone layout overrides,
  cyclic insertion refusal, external-change reload, existing-error repair, inherited
  read-only definitions and appearance/density/neutral previews. Theme changes leave
  source bytes unchanged. Axe and CSP checks accompany the authoring flows.
- Corten's real `outline-row` sources were opened in the production browser build.
  Editing its text label to `Outline text · 日本語` survived save/reopen, preserved
  all other files and drew in the preview. App identity and nonblank content were
  inspected in a screenshot; no runtime errors, framework overlay, CSP violations
  or axe violations were observed. This used an in-memory copy, not Corten writes.
- Dogfooding exposed stale generated SVGs blocking valid primary source edits.
  The preceding validation layer fixes this while keeping regeneration diagnostics.

The preceding core fix also retains malformed scalar array positions. Browser coverage selects the second named region after a malformed entry, edits and reopens its label, verifies the first region is untouched, then removes the malformed entry without losing either valid row.

## Not verified

Creation/deletion of definitions is a separate delivery step. No new environment
axes are introduced. The browser reference edit does not establish native macOS or
Android runtime propagation; generated component bindings, native accessibility,
IME and runtime environment coverage still require Corten verification. Full native
VS Code interaction with the new forms remains open; its existing transaction and
geometry integration suites cover the preceding layers.

The multi-root repair regression first failed because Remove was disabled for the
first root even when another root existed. The control now permits that repair,
then protects the sole remaining root after save/reopen. The malformed-scalar case
also verifies editing the correct neighbor, save/reopen and removal through the
validated transaction. All eleven authoring scenarios pass in Chromium and WebKit
(22 cases), including axe/CSP checks on the repaired-root surface.

Link-parameter controls and scalar-type fidelity in structured subtree values are
not established by this slice. They remain part of #96's complete-property audit;
existing normalized model strings are insufficient evidence of source-type fidelity.
