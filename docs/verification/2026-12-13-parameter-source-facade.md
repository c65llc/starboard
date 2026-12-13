# Parameter source facade verification

- **Status:** In progress
- **Date:** 2026-12-13
- **Related:** #143, #96, #81

The failing-first public model regression observed missing `paramsSource` on
regions, navigation items, widget definitions, instances and instance replacements.
The additive implementation retains the existing normalized `params` map and
represents source values as opaque YAML scalar literals transported as JSON
strings. Regression cases distinguish integer, boolean and quoted string values,
a large integer above JavaScript's exact-integer range, a fractional source,
non-finite YAML numeric data, a timestamp and a multiline string. Inherited widget
and explicit layout-override cases exercise the public JSON model.

The focused Go core/registry/bridge suite passed in the combined development
worktree. Standalone committed-source full gates and real-worker coverage remain
pending and must be recorded with their tested SHA before publication/merge.
The source-edit transport is a dependent layer; it is not part of this facade
commit. Browser/native parameter controls, preview/save/reopen/reset, host
propagation and hosted Penpot validation have not been verified by this layer.
