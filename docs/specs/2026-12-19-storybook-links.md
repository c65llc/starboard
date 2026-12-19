# Storybook links in Starboard

- **Status:** Implementation layers
- **Related:** #118, c65llc/gantry#112, c65llc/gantry#110

A widget definition or authored region can name its implementing Storybook
story using `story: <id>`. Definitions keep the optional identifier alongside
title and token ownership. A widget instance may specify its own story; when
omitted, its effective link is its widget root's story, then the widget
definition's story. The authored instance field is kept separate so removing
a local reference restores inheritance. Expanded inner regions retain their
definition links and remain read-only at the instance site.

The registry, schemas, canonical formatting, core model and normal previewed
edit path preserve this metadata, including buffers with existing older
records. Identifiers are Storybook IDs, not arbitrary URLs. Resolution uses
the same static CSF identity rules and the same recorded fixtures as
[Gantry's Storybook assertion work](https://github.com/c65llc/gantry/issues/112).
The offline `story-unresolved` rule reports missing or ambiguous IDs and
unsupported source, without evaluating project JavaScript.

The optional `storybook` config declares repository-relative source globs and
a validated Storybook base URL. A link is generated using the canonical
Storybook story ID only after constructing a safe URL under the configured
base. Generated screen and widget pages and the web inspector expose the
reference. The MCP and WASM surfaces share the model and previewed write
validation. Lint and model loading do not contact Storybook.

The provider index and exact identity semantics follow the
[Gantry Storybook compatibility spec](https://github.com/c65llc/gantry/blob/main/docs/specs/2026-12-13-storybook.md).
The spec's pinned React and Web Components example indices are the shared
acceptance fixtures for both projects.
