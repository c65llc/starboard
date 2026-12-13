# Starboard website

Astro/Starlight marketing site, documentation and local-first app for Starboard.
Use Node 24 and the pinned pnpm version from this directory.

```sh
pnpm install --frozen-lockfile
pnpm dev
pnpm test:unit
```

From the repository root, `make site` builds the CLI, WebAssembly,
app and site, then runs the complete website gate. Configuration lives in
`astro.config.mjs`, `sagegrouse.config.ts` and `content/site/landing/index.md`.

## Home page visuals

`src/components/HomeVisual.astro` owns the layered screenshot, foreground
preview and icon. Replace files under `public/showcase/` to refresh captures;
keep their dimensions or update the image dimensions in the component.
`RelatedTools.astro` owns the linked toolkit below the hero. Its current-app
mark uses the existing brand asset published by sync-content.sh;
peer marks live in `public/showcase/suite/`. Replace those SVGs in place when
the suite icons change. Source peer marks are UI Jig’s `public/assets/*-mark.svg`.

The hero plays once, then replays on mouse/pen or keyboard entry. Reduced motion
prevents playback and stops an active animation. The app screenshot remains a
normal link if JavaScript is unavailable. No canvas content is simulated in CSS.

The screenshots are marketing assets, not visual-test baselines. Starboard’s synthetic Waypoint project and local capture script are in `hero/waypoint.json` and `scripts/capture-home.mjs`.

Related: https://github.com/c65llc/starboard/issues/127

To refresh Starboard’s hero from a built local site:

```sh
node e2e/server.mjs --port 4321
# In a second terminal, from website/:
node scripts/capture-home.mjs
```

The capture script accepts only a loopback preview URL (`STARBOARD_SITE_URL`).
`STARBOARD_CAPTURE_DIRECTORY` redirects output for verification without replacing
assets. It waits for each form factor’s rendered image before saving it.
