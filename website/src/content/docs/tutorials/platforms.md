---
title: Track a screen on every platform
description: See which platforms and form factors a screen is drawn at, where each platform implements it, and set per-platform status, files and comps.
sidebar:
  order: 8
art:
  image: /tutorials/platforms/phone.webp
  tools: [starboard]
  alt: The calendar's month screen at the phone form factor, its four platform implementations listed.
---

**[Open Almanac Calendar in Starboard](https://starboard.uijig.com/app/?demo=calendar#/gallery)** · Edits stay in this tab. [Download the project](https://uijig.com/calendar-example.tar.gz) for local work. The first CLI check needs Git and network access to fetch the pinned base.

One registry describes the app on every platform. This tutorial uses the Almanac calendar from uijig.com, which ships on macOS, iOS, Android and Windows.

## See the screens on every platform

The calendar's gallery shows its screens and flows; its wireframes use the calendar's design system, which extends a shared base.

<figure class="shot">
  <a href="/tutorials/platforms/gallery.webp"><img src="/tutorials/platforms/gallery.webp" width="1400" height="880" alt="The calendar's gallery with four flows and five screens." loading="lazy" decoding="async"></a>
  <figcaption>The library lists the project's own widgets and the base's, marked almanac.</figcaption>
</figure>

## One screen, three form factors

Open **calendar.month**. Its tabs are the form factors its platforms have: **desktop** and **tablet** have their own layouts (override), **phone** uses the shared one. **Implemented in** lists the file on each platform.

<figure class="shot">
  <a href="/tutorials/platforms/phone.webp"><img src="/tutorials/platforms/phone.webp" width="1400" height="880" alt="calendar.month at phone: app bar, view switcher, grid and agenda, with its Android, iOS, macOS and Windows files listed." loading="lazy" decoding="async"></a>
  <figcaption>Select a file to open it in the desktop app.</figcaption>
</figure>

## Per-platform properties

The Inspector keeps the rest of a screen's properties in groups under its purpose:

- **Where it appears** has the screen's area and status, a tick for each platform and form factor it is on, and a note that says why it is missing from the others. To give the platforms a status each, pick the one that differs in the **Status** menu.
- **Files and screenshots** has the source files and screenshots for each platform.
- **Design** has the design comp for each form factor.

In the browser each field saves when you leave it. In the desktop app your edits wait together until you choose **Save Changes** (⌘S).

<figure class="shot">
  <a href="/tutorials/platforms/properties.webp"><img src="/tutorials/platforms/properties.webp" width="1400" height="880" alt="The Inspector for calendar.month with Where it appears and Files and screenshots open: area, status, a tick for each platform and form factor, and the files on macOS." loading="lazy" decoding="async"></a>
  <figcaption>A screen proposed on one platform and shipped on another is a status map.</figcaption>
</figure>

## From the command line

```yaml title="docs/flows/screens.yaml"
calendar.month:
  status: {macos: shipped, ios: shipped, android: shipped, windows: proposed}
  files:
    android: [src/android/app/calendar/MonthScreen.kt]
    ios: [src/ios/Calendar/MonthView.swift]
    macos: [src/macos/Calendar/MonthView.swift]
    windows: [src/windows/Calendar/MonthPage.xaml]
```

```sh
starboard lint      # file-missing, platform-note-missing, edge-parity
starboard capture --platform ios   # screenshot shipped screens for Gantry
```
