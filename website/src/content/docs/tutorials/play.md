---
title: Play your screens as a prototype
description: Open a screen in Play, tap through its links and state changes, let after timers fire, watch transitions play, and check the reduced-motion version.
sidebar:
  order: 11
art:
  image: /tutorials/play/next.webp
  tools: [starboard]
  alt: Play on the Lull welcome screen after choosing Next, now in its focus state.
---

**[Open Lull in Starboard](https://starboard.uijig.com/app/?demo=lull#/play/welcome.intro)** · Edits stay in this tab. [Download the project](https://uijig.com/lull-example.tar.gz) for local work.

Play turns the wireframes into a clickable prototype. The [motion guide](/guides/motion/) covers the model behind it. Each region with a `to` or a tap in its `on` entries gets a hotspot; choosing it follows the link or changes the state, with the movement its `transition` token describes. Nothing is written: Play only reads `screens.yaml` and the design system.

This tutorial uses Lull, the same project as [Give a screen states and interactions](/tutorials/states/).

## Open Play

Choose **Screens**, open `welcome.intro` and select **Play** beside the State picker. Play starts on that screen in the state it opens in. The wireframe is on the left; **On this screen** on the right lists every action the screen offers in this state, with its trigger, so the ones you cannot tap, such as a swipe, are still one click away.

<figure class="shot">
  <a href="/tutorials/play/start.webp"><img src="/tutorials/play/start.webp" width="1400" height="880" alt="Play on the welcome screen in its breathe state, hotspots over the card and the Next button, and the list of what this screen does beside it." loading="lazy" decoding="async"></a>
  <figcaption>The address is #/play/welcome.intro, so you can bookmark or share a starting point.</figcaption>
</figure>

## Tap through

Select **Next** on the wireframe. The screen fades to its `focus` state over the `step` token's duration, and the line under the title names where you are. Back and Next now both show, because they are the regions `in` this state.

<figure class="shot">
  <a href="/tutorials/play/next.webp"><img src="/tutorials/play/next.webp" width="1400" height="880" alt="After choosing Next, the welcome screen in its focus state, and the status line naming the change." loading="lazy" decoding="async"></a>
  <figcaption>A state change always fades; a new screen moves the way its presentation does.</figcaption>
</figure>

Choose **Next** again, then **Start**. `today.home` comes in with the `fade` token, the default `starboard.yaml` sets for root screens. **Back** returns the way you came and **Restart** goes back to the screen you started on.

<figure class="shot">
  <a href="/tutorials/play/today.webp"><img src="/tutorials/play/today.webp" width="1400" height="880" alt="Start leads to the Today screen, and Back is now enabled." loading="lazy" decoding="async"></a>
  <figcaption>A pushed screen slides in, a sheet rises, and a dialog or window zooms in.</figcaption>
</figure>

## Watch the timers

Open `session.breathe` and select **Play**, or go to `#/play/session.breathe`. Its `after:` entries fire by themselves once their delay has passed, whether the delay is written out, like `hold`'s `after:4s`, or names a duration token, like `inhale`'s `after:motion-duration-breath`, which Play reads from the design system. So Play moves from `inhale` to `hold` after Lull's four-second breath, to `exhale` four seconds later on the `breath-out` token, and back to `inhale`, as the real app does. Each timer starts once its frame is drawn, so every state shows for its full delay. Under Reduce motion a token's reduced value is used. Press Space, or tap the orb, to pause: `key:` triggers answer the keyboard.

<figure class="shot">
  <a href="/tutorials/play/timers.webp"><img src="/tutorials/play/timers.webp" width="1400" height="880" alt="Play on the breathe screen in its inhale state; the list shows the after timer that moves it to hold." loading="lazy" decoding="async"></a>
  <figcaption>A delay named by a token keeps the prototype, the app and the design system on one value.</figcaption>
</figure>

## Check reduced motion

**Reduce motion** starts from your system's setting. Checked, Play asks the design system for its `motion: reduced` values. Lull's reduced theme sets the `step` and `push-in` durations to zero and shortens `fade` and the sheets to an instant, so the cards and pushed screens cut and everything else is a quick fade. A design system with no `motion` axis has nothing gentler to give, so Play cuts between frames instead.

<figure class="shot">
  <a href="/tutorials/play/reduce.webp"><img src="/tutorials/play/reduce.webp" width="1400" height="880" alt="With Reduce motion on, tapping the orb pauses the session with the reduced fade." loading="lazy" decoding="async"></a>
  <figcaption>Uncheck it to compare: Play loads the standard values again. A screen on more than one form factor also gets a Form factor picker here.</figcaption>
</figure>

When something does not lead where you expect, choose **Edit screen** to jump back to the screen in the editor, fix its `to` or `on` entry, and select **Play** again.

## From the command line

Play is part of the desktop app and the same app in your browser at [/app/](/app/). From the command line, check what it will play:

```sh
starboard lint
starboard generate
```

`lint` reports a `state` no screen declares, a `transition` token the design system lacks and a `target` that is not in the layout; `generate` writes the app map with every link Play follows. To record the real app's motion and gate it against the same tokens, see Gantry's [motion tutorial](https://gantry.uijig.com/tutorials/motion/).
