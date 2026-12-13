# Preserve parameter scalars across the JSON boundary

- **Status:** Proposed
- **Date:** 2026-12-13
- **Related:** #143, #96, #81
- **Extends:** Existing pure Model/Edit API

## Context

Navigation consumers need parameter text. Editors need scalar type and value.
Replacing text with JSON primitives breaks navigation callers and rounds large
integers in JavaScript. Non-finite YAML numbers cannot be represented by JSON
numbers at all. An editor must retain these untouched values during subtree edits.

## Decision

Keep normalized `params` and add optional YAML scalar literal maps `paramsSource`.
Literals carry explicit YAML tags and quoted, escaped lexical values, so JSON
transports only strings. Add optional `EditOp.valueSource` for `set` and
`insertRegion`; it uses the existing safe single-document YAML decoder and then
existing edit targeting, formatting and lint. A non-null JSON `value` and
`valueSource` together are refused, as are unsupported operations, empty input,
syntax errors, anchors, aliases, merge keys and multiple documents. A source null
retains ordinary null removal behavior.

## Consequences

No dependency or source-file vocabulary changes. Existing model/edit consumers
remain compatible. Source-valued edits are still subject to normal validation,
instance/base guards and the application's refusal-before-write transaction.
Editors must treat source literals as opaque values and use source-valued subtree
edits instead of coercing them through JavaScript numbers. The UI layer and real
worker/native acceptance remain required before #143 can be completed.
