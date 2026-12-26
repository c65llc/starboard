---
title: Give a screen states and interactions
description: List a screen's states, show regions in only some of them, say what a swipe, a key or a timer does with on, and carry each change on a transition token.
sidebar:
  order: 10
art:
  image: /tutorials/states/focus.webp
  tools: [starboard]
  alt: The Lull welcome screen in its focus state, chosen in the State picker.
---

**[Open Lull in Starboard](https://starboard.uijig.com/app/?demo=lull#/screens/welcome.intro)** · Edits stay in this tab. [Download the project](https://uijig.com/lull-example.tar.gz) for local work.

A screen can look different without being a different screen: a welcome carousel on its second card, a timer that is paused. Starboard models that with `states` on the screen and `in` on the regions that show in only some of them. What a person can do to a region, beyond the tap that `to` already covers, goes under `on`, and each change can name the `transition` token from your Airframe design system that carries it.

The [motion guide](/guides/motion/) is the reference for everything here. This tutorial uses Lull, a breathing timer built to show motion in all three tools. The [motion walkthrough](https://uijig.com/walkthroughs/motion/) builds Lull from scratch with Airframe and Gantry too.

## Pick a state

Choose **Screens** and open `welcome.intro`. It has three states, `breathe`, `focus` and `wind-down`, one for each card. A **State** picker sits above the canvas whenever a screen has more than one; the first state is the one the screen opens in.

<figure class="shot">
  <a href="/tutorials/states/picker.webp"><img src="/tutorials/states/picker.webp" width="1400" height="880" alt="The welcome screen in its first state, breathe, with the State picker in the canvas toolbar." loading="lazy" decoding="async"></a>
  <figcaption>Play, beside the picker, opens the screen as a prototype. See <a href="/tutorials/play/">Play your screens as a prototype</a>.</figcaption>
</figure>

Choose **focus**. The canvas redraws with the regions that show in that state: the Focus card in place of the Breathe card, and Back and Next buttons in place of the lone Next. The outline on the right still lists every region, since all of them belong to the screen.

<figure class="shot">
  <a href="/tutorials/states/focus.webp"><img src="/tutorials/states/focus.webp" width="1400" height="880" alt="The welcome screen in its focus state, the Focus card shown and the Back and Next buttons for that state." loading="lazy" decoding="async"></a>
  <figcaption>A region with no in shows in every state, like the Lull header here.</figcaption>
</figure>

## Read the interactions

Select **card-breathe** in the outline and open **Interactions** in the Inspector. It reads as a sentence: when the card is swiped left, change this screen's state to `focus`, on the `step` transition. **Shown in states** ticks the states the card is in. **Add interaction** gives a region another; it saves once it has everything its action needs.

<figure class="shot">
  <a href="/tutorials/states/interactions.webp"><img src="/tutorials/states/interactions.webp" width="1400" height="880" alt="The Inspector's Interactions for the Breathe card: when it is swiped left, change the state to focus on the step transition, and shown in the breathe state." loading="lazy" decoding="async"></a>
  <figcaption>Transition suggests the transition tokens your design system has.</figcaption>
</figure>

Choose **Source** to read the same thing in the file, as `on` and `in`. A misspelt state, or a token the design system lacks, shows in **Problems** under it.

<figure class="shot">
  <a href="/tutorials/states/source.webp"><img src="/tutorials/states/source.webp" width="1400" height="880" alt="The Source tab: the welcome screen's states, and its cards, each shown in one state, swiping left to the next state on the step token." loading="lazy" decoding="async"></a>
  <figcaption>Source is read-only while the file parses; edit the screen's fields in the other tabs, or the file in your editor.</figcaption>
</figure>

An `on` entry has a `trigger`, an `action` and whatever that action needs:

| Trigger | Example in Lull |
| --- | --- |
| `tap` | The Next button runs `set-state` to `focus`. |
| `swipe-left`, `swipe-right` | The cards step forward and back. |
| `long-press` | A session card on `today.home` opens `session.menu`. |
| `key:<name>` | `key:space` pauses `session.breathe`; `key:escape` dismisses the menu. |
| `after:<delay>` | `session.breathe` moves from `inhale` to `hold` after the `motion-duration-breath` token, and from `hold` to `exhale` after `4s`. |

The actions are `navigate`, `back`, `dismiss`, `open`, `toggle`, `set-state`, `reveal` and `scroll-to`. The [screens.yaml reference](/reference/screens-yaml/#interactions) lists what each one needs.

## Carry each change on a transition

`transition: "@token:step"` names a `transition` token in the linked Airframe design system: a duration, a delay and an easing curve, with a gentler value when the design system has a `motion` axis. Lint's [transition-token-missing](/rules/transition-token-missing/) rule checks that every token named exists. To make one, see Airframe's [motion tokens tutorial](https://airframe.uijig.com/tutorials/motion/).

A link with no `transition` plays the default for the presentation of the screen it opens. Lull sets those in `starboard.yaml`:

```yaml title="starboard.yaml"
design:
  path: .
  transitions:
    root: fade
    push: push-in
    sheet: sheet-enter
    dialog: fade
```

A state change plays only its own `transition`, never a presentation's default, so a `set-state` with none simply cuts.

## Refer to a state in a flow

Flows can name a screen in one state as `@screen~state`. Choose **Flows** and open **Meet Lull**: its path goes `@welcome.intro~breathe` to `~focus` to `~wind-down`, then to `@today.home~fresh`. Lint checks that each state is declared on its screen, with the [state-unknown](/rules/state-unknown/) rule.

<figure class="shot">
  <a href="/tutorials/states/flow.webp"><img src="/tutorials/states/flow.webp" width="1400" height="880" alt="The Meet Lull flow on the canvas, its cards stepping through the welcome screen's breathe, focus and wind-down states." loading="lazy" decoding="async"></a>
  <figcaption>Select a card to change its screen or its state in the Inspector; in the file, add ~ and a state name after a screen.</figcaption>
</figure>

## From the command line

```yaml title="docs/flows/screens.yaml"
screens:
  welcome.intro:
    title: Welcome
    presentation: root
    states: [breathe, focus, wind-down]
    layout:
      - region: cards
        kind: overlay
        children:
          - region: card-breathe
            kind: card
            label: Breathe · four counts each way
            in: [breathe]
            on:
              - {trigger: swipe-left, action: set-state, state: focus, transition: "@token:step"}
```

```sh
starboard lint
starboard render --state focus welcome.intro -o focus.svg
starboard generate
```

`generate` draws every state, as `welcome.intro~focus.web-narrow.svg` beside `welcome.intro.web-narrow.svg`, and the screen catalog shows them all.
