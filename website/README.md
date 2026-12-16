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

Capture the desktop editor on the Waypoint project for
`public/showcase/editor.png` and the Travel App project for
`public/editor/screen-editor.webp`. Save the full desktop window at
1600 × 1075. The window can show the project path, so open each demo
from a folder suitable for publishing.

The Waypoint source is in `hero/waypoint.json`. To refresh the two
wireframe previews from a built local site:

```sh
node e2e/server.mjs --port 4321
# In a second terminal, from website/:
capture_directory="$(mktemp -d)"
STARBOARD_CAPTURE_DIRECTORY="$capture_directory" node scripts/capture-home.mjs
cp "$capture_directory/desktop.svg" "$capture_directory/phone.svg" public/showcase/
```

The capture command accepts a loopback preview URL in `STARBOARD_SITE_URL`.

Related: https://github.com/c65llc/starboard/issues/127
