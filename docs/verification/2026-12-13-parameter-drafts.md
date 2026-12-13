# Parameter draft verification

- **Status:** In progress
- **Date:** 2026-12-13
- **Related:** #143, #96, #81

Nine focused regressions pass for exact integer/boolean/text/float/date/non-finite
source preservation, numeric edits without JavaScript conversion, string fallback,
Go string-escape preservation, duplicate/invalid names, blank values, missing links
and optional-map removal. The missing draft module failed first. Its source and
pure tests are unchanged by the scene/scalar parent integration except removing
unnecessary JavaScript quote escapes flagged by lint.

This layer stages local draft values and does not write files. Authoritative
preview/save transactions and dedicated controls follow in their dependent layer.
Full current-parent gates, exact-head Codex and all CI remain required. Browser,
native and shared-definition UI acceptance are not established here.

A new legacy-model regression failed because constructor, a valid parameter
name, resolved to an inherited JavaScript function instead of its fallback text.
Requiring an own metadata property fixes it; all ten draft-model cases pass.
Fresh full gates and current-head review are required for the appended repair.
