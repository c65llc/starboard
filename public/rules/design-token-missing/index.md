---
title: "design-token-missing"
description: "A role in design.tokens names a token the design system's contract does not have."
---

# design-token-missing

## What it catches

A role under `design.tokens` in `starboard.yaml` that names a token the token
contract does not have. The roles are `surface`, `text`, `border`, `accent`,
`spacing`, `radius`, `font` and `text-size`. The finding is on the role's line.

A role the project does not map reads a default token (`surface`, `ink`,
`border`, `accent`, `gap-sm`, `radius-sm`, `font-sans` and `text-sm`). When
the design system has no token by that name, the role keeps the neutral
wireframe look and nothing is reported.

## Why it matters

A token name written by hand drifts from the design system when a token is
renamed. The wireframe would quietly keep the neutral value for that role
while the project believes it follows the design system.

## How to fix

Name a token the contract has, or remove the line to read the role's default
token. The contract's token names are the keys under `tokens` in its JSON file.

## Example

The design system calls its text colour `ink`, not `brand-ink`:

<!-- given: brand/airframe.yaml -->
```yaml
version: 1
platforms:
  web: {emit: [json]}
```

<!-- given: brand/design-system/generated/json/tokens.json -->
```json
{
  "version": 1,
  "modes": {},
  "tokens": {
    "ink": {"type": "color", "value": {"colorSpace": "srgb", "components": [0.1, 0.1, 0.1]}}
  }
}
```

<!-- example: starboard.yaml -->
```yaml
version: 1
platforms:
  ios:
    formFactors: [phone]
areas: [trip]
design:
  path: brand
  tokens:
    text: brand-ink
```

<!-- fixed: starboard.yaml -->
```yaml
version: 1
platforms:
  ios:
    formFactors: [phone]
areas: [trip]
design:
  path: brand
  tokens:
    text: ink
```

## Configuration

`design-token-missing` is a quality rule. Its default severity is `error`: lint reports it
and `starboard lint` fails. Change its severity under `lint.rules` in
`starboard.yaml` to `error`, `warn` or `off`:

```yaml
lint:
  rules:
    design-token-missing: warn
```
