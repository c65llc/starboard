---
title: "comp-source-invalid"
description: "A design comp source does not name a valid Figma frame or Penpot board URL."
---

# comp-source-invalid

## What it catches

A Figma-backed `comp` whose `figma` value is not an HTTPS design/file URL on
`figma.com` or `www.figma.com`, with an alphanumeric file key and exactly one
numeric `node-id` pair. URLs with credentials, ports, fragments, malformed escapes
or unsupported query parameters are rejected. Penpot-backed comps must identify
file, page and board UUIDs and match the configured Penpot instance. This rule
is entirely offline.

## Why it matters

A committed comp needs a stable frame identity before a tool can check or refresh
it. A file-level link without a selected frame cannot identify which PNG to use.
Credentials belong in the environment, never in source or lint output.

## How to fix

Select the frame in Figma and copy its link. Use a design/file URL containing
`node-id`, and keep the local PNG in `file`. Remove credentials or extra query
parameters; common copied-link UI/share parameters such as `t` and `mode` are
accepted. For Penpot, ensure the workspace link includes `board-id` and check
`penpot.baseUrl` if using a self-hosted instance. The diagnostic describes the rejected part without echoing
the URL.

## Example

A link to the file needs its frame selection:

<!-- exists: docs/design/comps/plans-phone.png -->
<!-- example: docs/flows/screens.yaml -->
```yaml
screens:
  plans.home:
    title: Plans
    area: trip
    purpose: Choose a plan.
    presentation: root
    comp:
      phone:
        figma: https://www.figma.com/design/ExampleKey/Plans
        file: docs/design/comps/plans-phone.png
```

<!-- fixed: docs/flows/screens.yaml -->
```yaml
screens:
  plans.home:
    title: Plans
    area: trip
    purpose: Choose a plan.
    presentation: root
    comp:
      phone:
        figma: https://www.figma.com/design/ExampleKey/Plans?node-id=1-2
        file: docs/design/comps/plans-phone.png
```
