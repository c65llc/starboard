# Malformed-entry removal verification

- **Status:** Local gates passed; hosted review/CI pending
- **Related:** #96, #137; local resource coordination #139

The public API and WASM regression tests failed before the resolver change because
malformed final array entries could not be removed. Public Go tests now cover
scalar, sequence and null entries in widget children, screen children, form-factor
layouts, navigation arrays and extra widget roots. Counterexamples retain strict
validation for set/move, malformed ancestors, non-indexed paths and invalid indices.
Input files and neighboring values remain preserved.

Four real-WASM/application regressions exercise successful repair and refusal to
remove a widget's only valid root. The focused validation/state suite passes 73
tests. `make ci` passed, including race tests, coverage, lint, WASM vet and design
checks. Core statement coverage is 98.7%; no floor changed.

The full web build/lint/typecheck passed. A full unit run hit an existing ELK layout
five-second timeout. A diagnostic run with bounded unit concurrency passed all
39 core, 822 app and 51 extension tests, but its browser lane hit Firefox timeouts.
Process inspection confirmed another Airframe browser suite running concurrently
on the same Mac. The browser run was stopped after failures; 444 passed, 16 were
skipped by existing capability guards, five were interrupted and 30 did not run.
Neither attempt is a passing full gate. The tentative worker cap was removed; this
repair changes no timeout, retry, skip, test selection or runner configuration.
The subsequent isolated full gate passed with the original test configuration:
39 core, 822 app and 51 extension unit tests; 483 browser correctness cases and
eight performance cases. Existing capability skips remain 18 correctness and six
performance cases. No competing browser suite was active during that run.
The real VS Code panel integration suite also passed all 18 cases afterward.

Not verified here: the dependent definition-editor browser removal flow, native
Corten consumption, full assistive-technology checks or new property/variant UI.
This layer adds no authoring vocabulary or platform-specific properties.
