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

Codex thread PRRT_kwDOV-qrl87Db_iG identified peer-parameter injection through
flow-mapping punctuation in a single draft value. Six real-core/host regressions
first saved instead of refusing values containing comma and every supported YAML
line-break form. Each row now uses an indented block value, fencing all physical
line breaks beneath that row's key; authoritative core validation rejects
non-scalar values without any host write. Quoted punctuation and huge integers
still round-trip as exactly one parameter. All 18 focused draft/boundary cases
and workspace lint pass. Existing scalar-value assertions are retained with
explicit block-source expectations. Fresh full gates are required before push;
the published older head must not merge while this finding is outstanding.

A further Codex regression identified quoted U+2028/U+2029 separators being
normalized to LF and folded into spaces. Two failing-first real-core cases
reproduced the change. Continuation fencing now adds indentation after the
original separator instead of replacing it. Both edited and legacy-fallback
drafts retain exact values through save and reopen. All 20 focused draft and
boundary tests pass, including the six injection-refusal cases; workspace lint
passes. A fresh complete gate and review are required for this appended fix.
