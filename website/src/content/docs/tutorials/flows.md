---
title: Write a flow and walk through it
description: Read a flow as a list of steps and a diagram, step through it screen by screen, and start a new one from the Flows view.
sidebar:
  order: 5
art:
  image: /tutorials/flows/walk.webp
  tools: [starboard]
  alt: Walking through the Water a plant flow, step 1 highlighted on the plant list.
---

A flow is one path a person takes through the app, such as watering a plant. It is a Markdown file in `docs/flows/flows/` with a diagram and numbered steps that point at screens and regions with `@screen#region` references, which lint checks against `screens.yaml`.

## Read a flow

Choose **Flows**. Each flow shows its file, its status and how many steps it has.

<figure class="shot">
  <a href="/tutorials/flows/list.webp"><img src="/tutorials/flows/list.webp" width="1400" height="880" alt="The Flows view listing Add a plant and Water a plant, both shipped, three steps each." loading="lazy" decoding="async"></a>
  <figcaption>Filter by status in the sidebar: shipped or proposed.</figcaption>
</figure>

Open **Water a plant**. The **Edit** tab shows its ID (the file's name, which is not changed here), title, status, entry screen and actors above the Markdown, with findings in the file and the diagram under it. Type `@` in the editor to insert a screen or region.

<figure class="shot">
  <a href="/tutorials/flows/edit.webp"><img src="/tutorials/flows/edit.webp" width="1400" height="880" alt="The Water a plant flow in the editor: its fields, its Markdown with a mermaid diagram and three numbered steps." loading="lazy" decoding="async"></a>
  <figcaption>Your changes save a moment after you stop typing; ⌘S or Ctrl-S saves them at once.</figcaption>
</figure>

## Walk through it

Choose **Walk through**. The steps run across the top; each shows the screen with the region the step acts on highlighted, where it leads and any other paths from there.

<figure class="shot">
  <a href="/tutorials/flows/walk.webp"><img src="/tutorials/flows/walk.webp" width="1400" height="880" alt="Step 1 of the Water a plant walk-through on the plant list, the due-plant card highlighted." loading="lazy" decoding="async"></a>
  <figcaption>Pick a form factor at the top right to walk the flow at another size.</figcaption>
</figure>

Select **Next step** to follow the link.

<figure class="shot">
  <a href="/tutorials/flows/step-two.webp"><img src="/tutorials/flows/step-two.webp" width="1400" height="880" alt="Step 2 on the plant screen, the Mark as watered action highlighted." loading="lazy" decoding="async"></a>
  <figcaption>Each step is built from the first @screen#region in its sentence.</figcaption>
</figure>

## Start a new flow

Choose **+ New flow** in the sidebar and give it a title, such as **Check when a plant is due**. The ID, which names the file, follows the title. It starts on the app's first screen unless you pick another. Select **Add flow**.

<figure class="shot">
  <a href="/tutorials/flows/new.webp"><img src="/tutorials/flows/new.webp" width="1400" height="880" alt="The New flow dialog with fields for ID, title, status and entry screen." loading="lazy" decoding="async"></a>
  <figcaption>New flows start as proposed until the screens they use ship.</figcaption>
</figure>

A flow with no steps yet asks for them. For each step pick the screen, the region the person uses and, if you like, what they do. **Add another step** starts on the screen the last one leads to. **Write these 2 steps** turns them into numbered steps and a diagram, which you can edit as text from then on. When a later step goes to a screen the diagram does not draw, **Add it to the diagram** draws it.

<figure class="shot">
  <a href="/tutorials/flows/steps.webp"><img src="/tutorials/flows/steps.webp" width="1400" height="880" alt="The new flow with two steps: due-plant on the plant list, then the plant screen." loading="lazy" decoding="async"></a>
  <figcaption>Each step becomes a sentence with an @screen#region reference, so lint checks it.</figcaption>
</figure>

## From the command line

````markdown title="docs/flows/flows/water-a-plant.md"
---
id: water-a-plant
title: Water a plant
status: shipped
actors: [plant owner]
entry: plants.list
---

---

```starboard-flow
```

---

1. On @plants.list, choose @plants.list#due-plant to open @plants.detail.
2. Choose @plants.detail#water. The badge clears and the next date appears.
3. Choose @plants.detail#back to return to @plants.list.
````

```sh
starboard fmt
starboard lint
```
