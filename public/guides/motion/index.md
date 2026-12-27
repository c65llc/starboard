---
title: "Model states, interactions and motion"
description: "Give a screen its states, say what each gesture does and which design token moves it, then click through the result in Play."
---

# Model states, interactions and motion

A screen is rarely one picture. A cart is empty, then filled; a row can be
swiped away; a sheet rises over the page that opened it. Starboard keeps all
of that in `screens.yaml`, next to the layout, so every platform builds the
same behaviour and lint catches the gaps. This guide gives one screen two
states, wires up its interactions, ties its motion to a design system and
then plays it. The [screens.yaml reference](../../reference/screens-yaml/#screen-states)
has every field.

## Give a screen its states

Start a project with one web platform:

<!-- verified: empty -->
```bash
starboard init --platform web
```

Delete `docs/flows/flows/example.md`, which names the screen this guide
replaces, and write `docs/flows/screens.yaml`:

<!-- verified-remove: empty docs/flows/flows/example.md -->

<!-- verified-file: empty docs/flows/screens.yaml -->
```yaml
screens:
  cart.main:
    title: Cart
    area: home
    purpose: What a person is about to buy, and the way to pay for it.
    presentation: root
    status: proposed
    states: [empty, filled]
    layout:
      - {region: title, kind: header, label: Your cart}
      - {region: note, kind: text, label: Your cart is empty, in: [empty]}
      - region: items
        kind: list
        in: [filled]
        item:
          kind: card
          on:
            - {trigger: swipe-left, action: reveal, target: remove}
            - {trigger: long-press, action: reveal, target: remove}
            - {trigger: "key:delete", action: set-state, state: empty}
      - {region: remove, kind: action, label: Remove, in: [filled], on: [{trigger: tap, action: set-state, state: empty}]}
      - {region: add, kind: action, label: Add a sample item, in: [empty], on: [{trigger: tap, action: set-state, state: filled}]}
      - {region: checkout, kind: primary-action, label: Check out, in: [filled], to: cart.pay}
  cart.pay:
    title: Pay
    area: home
    purpose: Confirm the order and pay for it.
    presentation: sheet
    status: proposed
    layout:
      - {region: total, kind: text, label: Total}
      - {region: pay, kind: primary-action, label: Pay now, on: [{trigger: tap, action: dismiss}]}
      - {region: cancel, kind: action, label: Cancel, on: [{trigger: "key:escape", action: dismiss}]}
```

- `states` lists how the screen can look. The first, `empty`, is the one it
  opens in.
- `in` says which states a region shows in. A region with no `in`, such as
  the title, shows in all of them.
- `on` says what else a person can do to a region besides tap its `to`, and
  what follows: here a swipe or a long press reveals the Remove button,
  Delete or a tap on Remove empties the cart, and Add fills it. `set-state` switches the
  screen to another of its states; `dismiss` closes the sheet.

Write a flow that walks through both states, naming each with `~state`
after the screen, and the region if there is one:

<!-- verified-file: empty docs/flows/flows/checkout.md -->
````markdown
---
id: checkout
title: Check out
status: proposed
entry: cart.main
---

---

```starboard-flow
@cart.main~empty
  #add -> @cart.main~filled

@cart.main~filled
  #checkout -> @cart.pay
```

---

1. A new cart is empty: @cart.main~empty
2. The shopper adds an item with @cart.main#add~empty.
3. The cart fills: @cart.main~filled
4. They check out with @cart.main#checkout~filled.
5. They pay on @cart.main is followed by @cart.pay#pay.
````

Check it, and draw the filled state:

<!-- verified: empty -->
```bash
starboard fmt
starboard generate
starboard lint
starboard render --state filled cart.main -o cart-filled.svg
```

`generate` draws every state, `cart.main~filled.web-wide.svg` next to
`cart.main.web-wide.svg`, and the screen catalog shows them side by side.
The walk-through draws step 3 with the cart filled.

## Choose how each change moves

How a change moves comes from the linked
[Airframe design system](../design-systems/): its `transition` tokens hold a
duration, a delay and an easing curve, and a reduced value when the design
system has a `motion` mode axis. Name one on a link, a nav item or an `on`
entry:

```yaml
- {region: checkout, kind: primary-action, label: Check out, in: [filled], to: cart.pay, transition: "@token:sheet-rise"}
```

A link with no `transition` plays its default for the presentation of the
screen it opens, set in `starboard.yaml`. As with any linked design system,
`path` is the Airframe project folder and must sit inside the Starboard
project:

```yaml
design:
  path: design
  transitions:
    push: page-push
    sheet: sheet-rise
```

Each token must be a transition token in the design system's contract that
Play can read, or lint reports
[transition-token-missing](../../rules/transition-token-missing/). Airframe
v0.27.0 and later write transition tokens. Keyframe animation, such as a
loading spinner, is not modelled.

## Play it

In the web or desktop app, open a screen in the screen editor and choose
**State** to draw it in another of its states. **Play** opens the screen as
a prototype: tap a region with a `to` to go there, use its `on` entries, go
back, and watch each change move with its transition. A pushed screen
slides in, a sheet rises, a dialog zooms in, going back reverses the way the
screen came in, and a state change fades. **Reduce motion** plays the
tokens' reduced values, or cuts when the design system has none. An `after:` change fires on its own once its delay has passed, whether written out (`after:4s`) or named by a duration token, which Play reads from the design system, reduced under Reduce motion.

## What lint checks

- [state-unknown](../../rules/state-unknown/): an `in`, a `set-state`, a
  link's `state` or a flow's `~state` names a state the screen does not
  declare.
- [state-unreachable](../../rules/state-unreachable/): in a project that
  models state changes, nothing ever switches a screen to one of its
  states.
- [action-target-unknown](../../rules/action-target-unknown/): a `reveal`
  or `scroll-to` names a region that is not in the same layout.
- [gesture-without-alternative](../../rules/gesture-without-alternative/): a
  swipe, long press, hover or drag is the only way to do something, with no
  tap, key or button that does the same.
- [after-without-pause](../../rules/after-without-pause/): a timed
  `after:` change with no way to stop or undo it.
- [transition-token-missing](../../rules/transition-token-missing/): a
  `transition` names a token that is missing, is not a transition, or has a
  value Play cannot read.
