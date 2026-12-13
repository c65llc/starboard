# Parameter source values

- **Status:** Proposed
- **Date:** 2026-12-13
- **Related:** #143, #96, #81

## Problem

Region, navigation-item and widget-set parameters expose only normalized strings.
Replaying a layout therefore changes numeric and boolean values into strings.
Replacing that map with JavaScript numbers would also round sufficiently large
integers. Existing navigation consumers rely on the normalized string map.

## Public API

Keep `params` unchanged. Add optional `paramsSource` to the same three model
records: a mapping from each valid parameter name to its YAML scalar literal.
Strings are quoted; numbers, booleans and other accepted scalar tags retain their
source type and value. It is editor metadata, never a field in screens.yaml.
Inherited definitions and expanded instances carry the same source values, with
instance replacements applied consistently to both maps.

Add optional `EditOp.valueSource`, a YAML value for `set` and `insertRegion`. Unsupported operations refuse it.
It is mutually exclusive with a non-null `value`. Parse exactly one document;
refuse empty, malformed, multiple-document or alias-bearing values atomically.
The parsed value goes through the existing edit targeting, canonical formatting
and lint behavior. Existing JSON `value` calls keep their behavior. This avoids
converting untouched parameter literals through IEEE-754 during subtree edits.

## UI design

Use the existing Inspector form treatment for link parameters: named scalar
fields, add/remove controls, a preview and the current save/reset transaction.
The selected region must have a link. Refuse invalid names, nested/null values
and duplicate names before writes. Shared definitions, inherited read-only
regions and explicit layout/instance overrides keep their existing scopes.
Subtree serializers retain source scalar literals for untouched parameters and
emit source-valued edits through the public API. No new dependency, persisted
vocabulary or widget environment axis is introduced.

## Acceptance and delivery

First deliver the additive Go/worker API and real source round-trip regressions;
then update structured subtree serializers and the parameter Inspector in a
focused dependent layer. Include screen, widget, inherited widget, navigation,
instance-set and explicit layout override cases. Preview, save/reopen, reset,
refusal-without-writes and browser accessibility/CSP need actual evidence.
#143 remains in progress until the facade, edit transport and UI layers and their required gates are merged.


## Dedicated parameter controls design

Reuse Inspector field rows for a parameter name and a scalar value, with explicit
Add/Remove controls. Quotes distinguish text from numbers/booleans. Untouched
values retain their exact canonical source, including large integers, timestamps
and non-finite values. An empty parameter list removes the optional mapping.
A region without a link explains that Navigates to must be set first.

Preview validates a draft against the current source without writing and shows
which target/parameters will be used. Save is enabled only for that unchanged,
successfully previewed draft; the authoritative queued transaction validates it
again. Reset restores the current model locally. Every input/reset invalidates
in-flight previews, and late completions are ignored. Inherited/widget-instance
parts retain their existing read-only controls; project-owned shared definitions
use the same component once their editor layer is integrated.
