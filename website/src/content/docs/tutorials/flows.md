---
title: Draw a flow and walk through it
description: Read a flow as a picture and a list of steps, walk through it screen by screen, and draw a new one by dragging screens together.
sidebar:
  order: 5
art:
  image: /tutorials/flows/walk.webp
  tools: [starboard]
  alt: Walking through the Water a plant flow, step 1 highlighted on the plant list.
---

**[Open Greenhouse in Starboard](https://starboard.uijig.com/app/?demo=greenhouse#/flows)** · Edits stay in this tab. [Download the project](https://uijig.com/greenhouse-example.tar.gz) for local work.

A flow is one path a person takes through the app, such as watering a plant. It is a Markdown file in `docs/flows/flows/` with three parts: what the flow is for, the path from screen to screen, and numbered steps. The path and the steps point at screens and regions with `@screen#region` references, which lint checks against `screens.yaml`.

## Read a flow

Choose **Flows**. Each flow shows its file, its status and how many steps it has.

<figure class="shot">
  <a href="/tutorials/flows/list.webp"><img src="/tutorials/flows/list.webp" width="1400" height="880" alt="The Flows view listing Add a plant and Water a plant, both shipped, three steps each." loading="lazy" decoding="async"></a>
  <figcaption>Filter by status in the sidebar: shipped or proposed.</figcaption>
</figure>

Open **Water a plant**. The canvas draws the path: a card for each screen, and a row on it for each way the person leaves, with a line to where that goes. The description and the steps are under it, and the flow’s title, status, entry screen and actors are in the Inspector.

<figure class="shot">
  <a href="/tutorials/flows/edit.webp"><img src="/tutorials/flows/edit.webp" width="1400" height="880" alt="The Water a plant flow in the editor: two cards on the canvas joined by lines, its description, three steps in a table, and its fields in the Inspector." loading="lazy" decoding="async"></a>
  <figcaption>Your changes save as you make them, and Undo takes any of them back.</figcaption>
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

Choose **+ New flow** in the sidebar and give it a title, such as **Check when a plant is due**. The ID, which names the file, follows the title. It starts on the app’s first screen unless you pick another. Select **Add flow**.

<figure class="shot">
  <a href="/tutorials/flows/new.webp"><img src="/tutorials/flows/new.webp" width="1400" height="880" alt="The New flow dialog with fields for ID, title, status and entry screen." loading="lazy" decoding="async"></a>
  <figcaption>New flows start as proposed until the screens they use ship.</figcaption>
</figure>

## Draw the path

The new flow opens with one card, the screen it starts on. Drag a screen from the sidebar to add its card, and drag the dashed dot on **Add a move** to another card to join the two. Let go on blank canvas, or press **Add a move**, to choose from a list instead, which starts with the links the screen already has. Choose **Monstera · Water today to Plant**.

<figure class="shot">
  <a href="/tutorials/flows/move.webp"><img src="/tutorials/flows/move.webp" width="1400" height="880" alt="The list that opens from Add a move: the two links the My plants screen has, something that is not a screen, and every screen." loading="lazy" decoding="async"></a>
  <figcaption>Something that is not a screen is a moment such as “The code is wrong”, drawn as a dashed card.</figcaption>
</figure>

The second card arrives with its line, and the cards arrange themselves. Select a line, or its row, to change in the Inspector what the person uses, where it goes and the condition it needs.

<figure class="shot">
  <a href="/tutorials/flows/canvas.webp"><img src="/tutorials/flows/canvas.webp" width="1400" height="880" alt="The My plants card joined to the Plant card, the move between them selected and its fields in the Inspector." loading="lazy" decoding="async"></a>
  <figcaption>Drag a card onto a line to put it in between, and up or down its column to reorder it.</figcaption>
</figure>

Everything on the canvas works from the keyboard too: Tab reaches each card and row, Enter opens it, and Delete removes it.

## Say what happens

Write what the flow is for under **Description**. It is formatted as you type, and `@` offers the project’s screens and regions.

Then fill in the steps. **Write the steps from the flow** starts you off with one for each card, and **Add step** adds another. For each one pick the screen and the region the person uses, and say what they do. **Add otherwise** says what happens when it goes another way. Drag a step’s number to move it.

<figure class="shot">
  <a href="/tutorials/flows/steps.webp"><img src="/tutorials/flows/steps.webp" width="1400" height="880" alt="The new flow with two steps: due-plant on the plant list, then the due date on the plant screen." loading="lazy" decoding="async"></a>
  <figcaption>Each step is a sentence with an @screen#region reference, so lint checks it.</figcaption>
</figure>

When a step goes to a screen the path does not visit, **Add to the flow** draws it.

## See the file

Choose **Source** for the same flow as text. The three parts are split by `---` lines, and what you type here shows on the canvas when you go back to **Visual**.

<figure class="shot">
  <a href="/tutorials/flows/source.webp"><img src="/tutorials/flows/source.webp" width="1400" height="880" alt="The Source view of Water a plant: its description, a block with the path, and its three numbered steps." loading="lazy" decoding="async"></a>
  <figcaption>Findings in the file are listed under it, each with its line.</figcaption>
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

**Goal:** Find a plant that needs water and mark it watered.

---

```starboard-flow
@plants.list
  #due-plant -> @plants.detail

@plants.detail
  #back -> @plants.list
```

---

1. On @plants.list, choose @plants.list#due-plant to open @plants.detail.
2. Choose @plants.detail#water. The badge clears and the next date appears.
3. Choose @plants.detail#back to return to @plants.list.
````

```sh
starboard fmt
starboard lint
starboard generate   # draws each flow to docs/flows/generated/flows/
```

The pictures show in `docs/flows/generated/flows.md`, so a reviewer on GitHub sees the path. Flows written before the path had its own block still open; `starboard migrate flows` converts them all.
