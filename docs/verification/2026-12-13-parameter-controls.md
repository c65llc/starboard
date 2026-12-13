# Dedicated parameter controls verification

- **Status:** In progress
- **Date:** 2026-12-13
- **Related:** #143, #96, #81

Observed red: the dedicated controls were absent; Inspector did not expose them,
adding a row did not focus its name, and shared-definition edits lacked an
authoritative preview callback. These now pass with 27 pure/component/Inspector cases and
workspace lint plus all package typechecks. Preview/save/reset, exact numeric/text
values, invalid-name checks, preserved core refusal causes, new-row keyboard focus,
read-only instance parts and stale preview completion are covered.

The initial async component checks inspected save/error state before mock preview
promises completed. They now await those completions explicitly, including the
negative stale-response cases. No assertion, timeout, retry or capability guard
was relaxed. Two unnecessary JavaScript quote escapes were fixed in the parent
draft test after lint reported them; the expected string is unchanged.

Three browser scenarios now pass on Chromium and WebKit (six cases): real
preview without writes; exact large integer, boolean and quoted-text preservation
through save/reopen; local reset; add/remove and keyboard focus; invalid
key/nested/null/injected-peer refusal; unlinked controls; and shared definition
edits preserving instance overrides. Every case retains axe zero and CSP zero.

Earlier browser failures came from checking raw YAML spelling and a textbox
role rather than canonical scalar metadata and the navigation combobox. The
final negative test also expected unlink to fail, but the existing core contract
clears both link and parameters. The positive scenario now checks that cleanup
and Undo restoring every exact scalar and the saved host bytes. No core unlink
behavior, assertion budget, timeout, retry or capability guard was changed.

The source now inherits the parent's Unicode separator repair. The full gate
remains pending for this combined source. Existing Firefox view-only selection
is unchanged. Visual inspection and Corten native acceptance are not claimed;
#96 and #81 remain separate work. No dependencies, locks or CI changed.
