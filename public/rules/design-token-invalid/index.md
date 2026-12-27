---
title: "design-token-invalid"
description: "A token a wireframe role reads has the wrong type, an unsupported unit or an unsupported colour space."
---

# design-token-invalid

## What it catches

A token that a wireframe role reads, by default or through `design.tokens`,
that Starboard cannot use:

- It has the wrong type: a colour for `spacing`, or a dimension for `accent`.
  The colour roles need `color` tokens, the length roles `dimension` tokens
  and `font` a `fontFamily` token.
- A dimension is in a unit other than `px` or `rem`.
- A colour is in a colour space other than `oklch` or `srgb`.

A role the project does not map reads its default token, and a default-named
token that exists but has the wrong type is reported too, on the `design` key.
To fix that, map the role to another token under `design.tokens`, or set this
rule to `warn` or `off` under `lint.rules`.

Every mode of the contract is checked, so a bad value in `appearance:dark` is
found too. The finding is on the role's line in `design.tokens`, or on the
`design` key when the project did not map the role.

## Why it matters

A role that cannot be read keeps the neutral look, so the wireframe quietly
differs from the design system in just the place the token was meant to
change.

## How to fix

Point the role at a token of the right type, or change the token in the
design system to `px` or `rem`, or to an `oklch` or `srgb` colour, and build
it again.

## Example

The `gap` token is in `vh`, which a wireframe cannot draw:

<!-- given: starboard.yaml -->
```yaml
version: 1
platforms:
  ios:
    formFactors: [phone]
areas: [trip]
design:
  path: brand
  tokens:
    spacing: gap
```

<!-- given: brand/airframe.yaml -->
```yaml
version: 1
platforms:
  web: {emit: [json]}
```

<!-- example: brand/design-system/generated/json/tokens.json -->
```json
{
  "version": 1,
  "modes": {},
  "tokens": {
    "gap": {"type": "dimension", "value": {"value": 2, "unit": "vh"}}
  }
}
```

<!-- fixed: brand/design-system/generated/json/tokens.json -->
```json
{
  "version": 1,
  "modes": {},
  "tokens": {
    "gap": {"type": "dimension", "value": {"value": 8, "unit": "px"}}
  }
}
```

## Configuration

`design-token-invalid` is a quality rule. Its default severity is `error`: lint reports it
and `starboard lint` fails. Change its severity under `lint.rules` in
`starboard.yaml` to `error`, `warn` or `off`:

```yaml
lint:
  rules:
    design-token-invalid: warn
```
