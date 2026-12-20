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

The presentation layer adds the optional Storybook configuration with
project-relative CSF globs and an absolute manager URL. The failing-first
catalog regression demonstrates links for regular regions, inherited widget
stories, explicit instance overrides and nested widget parts. The optional
widget catalog is generated only when stories can be linked. A separately
authored file of the same name remains outside ownership when no generated
catalog exists.

The inspector exposes editable widget and region story IDs. Instances show
the authored override separately from the effective inherited value, and
parts of widgets remain read-only. Failing-first DOM tests verify the actual
edit operation and inherited story feedback. The normal inspector suite
passes. The static CSF resolution rule, its fixtures and self-test remain
in the following layer.
