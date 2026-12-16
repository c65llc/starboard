# Site tutorials and page art verification

starboard.uijig.com gains a Tutorials section: one tutorial per feature of
the app (gallery, screens, layout containers, widgets, flows, app map, form
factors, per-platform properties, lint), each a screenshot per step and the
command-line equivalent. Tutorials, the GUI guides and the blog post carry
`art` front matter, from which the shared site kit draws a header above the
title, a thumbnail for the Tutorials cards and a link card used as the
page's og:image and twitter:image.

## How the pictures are made

- `node website/scripts/tutorial-tours.mjs` replays `website/tours/<slug>/tour.yaml`
  against `web/app/dist` and writes `website/public/tutorials/<slug>/*.webp`.
  Most tours open uijig.com's Greenhouse example (platforms: the calendar)
  pinned at one ui-jig commit, downloaded into `.tours/` (ignored).
- `node website/scripts/content-art.mjs` draws `website/public/art/docs/**`;
  `--check` runs in `prebuild` and fails on missing or stale art without a
  browser.

## Automated checks run

- `pnpm build` in `website/` (sync-content, sagegrouse check, content-art
  check, Astro build, CSP postbuild, agent worker).
- `bash website/scripts/test-csp-postbuild.sh`, `bash website/scripts/test-check-links.sh`,
  `pnpm test:unit`, `node website/scripts/site-check.mjs`,
  `node website/scripts/check-links.mjs`.
- `go test ./skills/ ./internal/skills/` (the packages whose tests read docs/guides).

## Not verified

- The two release-history specs of `pnpm exec playwright test` (Chromium):
  they fail locally because this sandbox's GitHub API call returns 401 and the
  build writes an empty history; CI has a token. Every other spec passes,
  after updating the social-card spec for pages that share their own art card.
- Link previews on real services (Slack, LinkedIn, X) until the pages are live.
- Screenshots were taken from the app built from main on 2026-12-16; a later
  app change needs `tutorial-tours.mjs` and `content-art.mjs` run again.
