---
title: Find and fix problems
description: See what lint finds as you edit, read the YAML in the Source tab, and let the app fix what it can.
sidebar:
  order: 9
art:
  image: /tutorials/lint/source.webp
  tools: [starboard]
  alt: The Source tab with the screens.yaml the app wrote and the problem under it.
---

**[Open Greenhouse in Starboard](https://starboard.uijig.com/app/?demo=greenhouse#/screens/plants.detail)** · Edits stay in this tab. [Download the project](https://uijig.com/greenhouse-example.tar.gz) for local work.

The app runs `starboard lint` on every change. The count in the toolbar is its errors and warnings; select it, or open **Problems** under the canvas, for the list. Each problem names its rule, with a link to the rule's page, and selecting one goes to the screen, region and field it is about.

## An edit lint refuses

Open **plants.detail**, clear its **Purpose**, then select the **water** action and set **Navigates to** to `plants.history`, a screen that does not exist. The app keeps the purpose change but refuses to save the link: it says why under the field, and offers to create the screen.

<figure class="shot">
  <a href="/tutorials/lint/problem.webp"><img src="/tutorials/lint/problem.webp" width="1400" height="880" alt="The plant screen with the edit to Navigates to refused: plants.history is not a registered screen." loading="lazy" decoding="async"></a>
  <figcaption>A link to a screen that does not exist is not written.</figcaption>
</figure>

## Read it in the Source tab

Choose **Source** to see `docs/flows/screens.yaml` as it is on disk, with the problem under it: the missing purpose.

<figure class="shot">
  <a href="/tutorials/lint/source.webp"><img src="/tutorials/lint/source.webp" width="1400" height="880" alt="The Source tab with screens.yaml and one problem under it, missing-purpose." loading="lazy" decoding="async"></a>
  <figcaption>Each finding names the file and line; Docs opens the rule.</figcaption>
</figure>

## Fix them

Write the purpose back, and the toolbar shows 0. The app also regenerates the wireframes and the app map each time it saves, so they never fall behind what you edit here.

<figure class="shot">
  <a href="/tutorials/lint/purpose.webp"><img src="/tutorials/lint/purpose.webp" width="1400" height="880" alt="The plant screen with its purpose written back and no problems left in the toolbar." loading="lazy" decoding="async"></a>
  <figcaption>Commit the YAML and the generated files together.</figcaption>
</figure>

Files edited outside the app can still be out of date or unformatted. **Problems** then has a **Fix automatically** button, which does what `starboard lint --fix` and `starboard generate` do.

## From the command line

```sh
starboard lint            # errors and warnings, exit 1 on any
starboard lint --fix      # fix what can be fixed, then report
starboard lint --strict   # warnings fail too, as CI runs it
starboard rules           # every rule, its kind and severity
```
