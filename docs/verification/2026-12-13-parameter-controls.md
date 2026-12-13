# Dedicated parameter controls verification

- **Status:** In progress
- **Date:** 2026-12-13
- **Related:** #143, #96, #81

Observed red: the dedicated controls were absent; Inspector did not expose them,
adding a row did not focus its name, and link removal bypassed the source-valued
validation transaction. These now pass with 27 pure/component/Inspector cases and
workspace lint plus all package typechecks. Preview/save/reset, exact numeric/text
values, invalid-name checks, preserved core refusal causes, new-row keyboard focus,
read-only instance parts and stale preview completion are covered.

The initial async component checks inspected save/error state before mock preview
promises completed. They now await those completions explicitly, including the
negative stale-response cases. No assertion, timeout, retry or capability guard
was relaxed. Two unnecessary JavaScript quote escapes were fixed in the parent
draft test after lint reported them; the expected string is unchanged.

Two new browser scenarios cover real preview without writes; exact large integer,
boolean and quoted text preservation through save/reopen; local reset; add/remove;
keyboard focus; invalid key/nested/null/link refusal; unlinked regions; axe zero
and CSP zero. They are committed but have not yet run. Existing Firefox view-only
selection remains unchanged. Full production builds/browser/native/site gates,
visual inspection and shared-definition editor integration remain pending. The
umbrella issue remains in progress; this is not a claim of completed #143 or Corten
native acceptance.
