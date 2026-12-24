---
title: "design-missing"
description: "The design system linked under design in starboard.yaml cannot be used, because airframe.yaml or its token contract is missing, unreadable or not version 1."
---

# design-missing

## What it catches

A `design` link in `starboard.yaml` whose design system Starboard cannot read
the tokens of:

- `airframe.yaml` is missing from the `design.path` folder (when no
  `design.contract` names the file).
- No platform in `airframe.yaml` lists `json` in its `emit`, so Airframe
  writes no token contract.
- The token contract does not exist, so Airframe has not been built.
- The token contract is not valid JSON, or its `version` is not 1.

A `design.path` that does not exist is reported as
[file-missing](../file-missing/), and one that is not a valid project path as
[path-invalid](../path-invalid/), instead.

## Why it matters

The link is how wireframes take their colours, fonts and spacing from the
design system. When the contract cannot be read, every wireframe silently
falls back to the neutral look, and the project believes it is themed.

## How to fix

Build the design system with Airframe so the contract exists, and make sure a
platform emits `json`. Starboard never runs Airframe and never writes into the
design system's folder. If the contract lives somewhere else, name it with
`design.contract`, relative to `design.path`.

## Example

The design system's only platform emits CSS, so Airframe writes no contract:

<!-- given: starboard.yaml -->
```yaml
version: 1
platforms:
  ios:
    formFactors: [phone]
areas: [trip]
design:
  path: brand
```

<!-- example: brand/airframe.yaml -->
```yaml
version: 1
platforms:
  web: {emit: [css]}
```

<!-- fixed: brand/airframe.yaml -->
```yaml
version: 1
platforms:
  web: {emit: [css, json]}
```

<!-- given: brand/design-system/generated/json/tokens.json -->
```json
{"version": 1, "modes": {}, "tokens": {}}
```

## Configuration

`design-missing` is a quality rule. Its default severity is `error`: lint reports it
and `starboard lint` fails. Change its severity under `lint.rules` in
`starboard.yaml` to `error`, `warn` or `off`:

```yaml
lint:
  rules:
    design-missing: warn
```
