# Storybook link model verification

- **Related:** #118
- **Status:** Authored reference model

The failing-first core test expected optional Storybook IDs on widget
definitions, ordinary regions, and authored widget instances. The canonical
registry and JSON schema now preserve them. Effective instance links inherit
the widget root before the definition metadata; explicit instance links
override that value and clearing the field restores inheritance.

The core regression edits a definition and both instance and regular region
links through the normal previewed edit, reopens the result, and preserves
nested region links. Separate parser and schema tests validate inheritance
and reject invalid field types. Browser layout serialization preserves an
authored story ID without copying effective inherited IDs into local source.
The focused core, registry, format and schema tests, app unit and type checks
pass.

Configuration, the shared static CSF resolver integration, lint and self-test,
generated page links and the inspector's story authoring control remain
subsequent layers.
