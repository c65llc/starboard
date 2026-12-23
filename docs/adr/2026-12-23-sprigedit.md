# Use SprigEdit for a flow's description, as a git submodule

- **Status:** Accepted
- **Date:** 2026-12-23
- **Related:** ../specs/2026-12-23-flow-editor.md, 2026-12-23-flow-path-language.md

## Context

A flow's description is Markdown. It was edited as Markdown text, beside a
canvas and a steps editor that show no syntax at all. The project's owner asked
for a WYSIWYG editor and named [SprigEdit](https://github.com/c65llc/sprigedit),
which keeps plain Markdown as its document rather than converting to and from
another format, so a file's own formatting survives an edit.

SprigEdit is under the same licence as Starboard (AGPL-3.0). It is not on npm:
it ships TypeScript sources and a prebuilt WebAssembly core in its repository.

## Decision

- SprigEdit is a git submodule at `web/vendor/sprigedit`, and four of its
  packages are members of the `web/` workspace. `make web-install` fetches it.
  Its own repository lints and tests it; Starboard's `pnpm -r` scripts leave it
  out.
- `web/app/src/flows/sprig.ts` is the only module that imports it, and loads
  when a flow is first edited. Its types come from two short declaration files
  (`src/flows/sprigedit/`), because Starboard's stricter compiler options would
  report on SprigEdit's sources.
- It is mounted in a shadow root with a linked stylesheet. The pages allow only
  their own stylesheets (`style-src 'self'`), and neither side's styles reach
  the other's.
- Its diagram and formula renderers (Mermaid and KaTeX) are not shipped. A block
  that would need one shows its text.
- `@codemirror/view` is at one version for both editors, with the patch
  SprigEdit needs, taken from its checkout.

## Consequences

- A clone needs `git submodule update --init`, and CI jobs that install `web/`
  check out submodules.
- An upgrade is a new submodule commit. When it moves `@codemirror/view`, the
  version and patch path in `web/pnpm-workspace.yaml` and `web/app/package.json`
  move with it.
- The first flow edited loads about 170 kB of script and 190 kB of WebAssembly
  more, both gzipped. A test in `web/app/test/unit/budget.test.ts` holds them
  to 200 kB each.
- The VS Code panel's Content-Security-Policy allows WebAssembly and reading the
  extension's own bundle, which it did not before.
- If the editor cannot load, the description is a plain text field.
