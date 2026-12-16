---
title: Find and fix problems
description: See what lint finds as you edit, read the YAML in the Source tab, and let the app fix what it can.
sidebar:
  order: 9
art:
  image: /tutorials/lint/source.webp
  tools: [starboard]
  alt: The Source tab with the screens.yaml the app wrote and the lint findings under it.
---

The app runs `starboard lint` on every change. The count in the toolbar is its errors and warnings; the **Lint findings** panel under the canvas lists them, each with its rule and a link to the rule's page.

## An edit lint refuses

Open **plants.detail**, clear its **Purpose**, then select the **water** action and set **Navigates to** to `plants.history`, a screen that does not exist. The app keeps the purpose change but refuses to save the link, and says why above the canvas.

<figure class="shot">
  <a href="/tutorials/lint/problem.webp"><img src="/tutorials/lint/problem.webp" width="1400" height="880" alt="The plant screen with the edit to Navigates to refused: plants.history is not a registered screen." loading="lazy" decoding="async"></a>
  <figcaption>Edits that would leave the files invalid are never written.</figcaption>
</figure>

## Read it in the Source tab

Choose **Source** to see `docs/flows/screens.yaml` as it is on disk, with the findings under it: the missing purpose and the generated files now out of date.

<figure class="shot">
  <a href="/tutorials/lint/source.webp"><img src="/tutorials/lint/source.webp" width="1400" height="880" alt="The Source tab with screens.yaml and two findings, generated-stale and missing-purpose." loading="lazy" decoding="async"></a>
  <figcaption>Each finding names the file and line; Docs opens the rule.</figcaption>
</figure>

## Fix them

Write the purpose back. The warning goes; the generated files are still out of date.

<figure class="shot">
  <a href="/tutorials/lint/purpose.webp"><img src="/tutorials/lint/purpose.webp" width="1400" height="880" alt="The plant screen with its purpose written back and one error left." loading="lazy" decoding="async"></a>
  <figcaption>Only generated-stale is left: the screens changed since the last generate.</figcaption>
</figure>

Select **Fix automatically**: the app regenerates what is stale, as `starboard lint --fix` and `starboard generate` do. The toolbar shows 0.

<figure class="shot">
  <a href="/tutorials/lint/fixed.webp"><img src="/tutorials/lint/fixed.webp" width="1400" height="880" alt="The plant screen with no problems left in the toolbar." loading="lazy" decoding="async"></a>
  <figcaption>Commit the YAML and the generated files together.</figcaption>
</figure>

## From the command line

```sh
starboard lint            # errors and warnings, exit 1 on any
starboard lint --fix      # fix what can be fixed, then report
starboard lint --strict   # warnings fail too, as CI runs it
starboard rules           # every rule, its kind and severity
```
