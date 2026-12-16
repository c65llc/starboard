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

One registry describes the app on every platform. This tutorial uses the Almanac calendar from uijig.com, which ships on macOS, iOS, Android and Windows: [download the calendar example](https://uijig.com/calendar-example.tar.gz).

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

Open **More screen properties**. Each field takes one value for every platform or a map per platform: **Status**, **Platforms** and **Platform note**, **Implementation files by platform**, **Screenshots by platform** and **Design comp by form factor**. Edit the JSON and choose **Apply** beside a field.

<figure class="shot">
  <a href="/tutorials/platforms/properties.webp"><img src="/tutorials/platforms/properties.webp" width="1400" height="880" alt="More screen properties for calendar.month: area, status, platforms, files, screenshots, comps and fidelity." loading="lazy" decoding="async"></a>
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
