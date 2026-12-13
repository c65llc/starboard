# Website on Sagegrouse and the uijig site kit: verification

Local build (`pnpm build` in website/, with the Sagegrouse packages packed
from source and the site kit from ui-jig at fb2ccfb): built, markdown
written for 94 pages (the 404, the web app and the blog's listing pages
are excluded on purpose).

- Screenshots against a build of main (1280 px, dark and light, reduced
  motion): the install guide, the layout guide, the blog, the release
  history and the 404 show no difference. The landing page is 8 px taller:
  its calls to action now take the shared site-button heights (52 px, 44 px
  in the header; they were 48 px and 40 px).
- Light accent text in the docs is the darker deep teal (#065F54), so it
  passes 4.5:1 on gray-6, where #087F70 was 4.12:1. contrast.spec now
  holds every pair to 4.5:1.
- The social card is the shared one from the site kit (mark, name, tagline,
  address); scripts/og-image.mjs and public/og-image.png are gone.
- The landing's download section stays Starboard's own: its light section
  and `.container` layout differ from the shared component's, to be
  unified in a later consistency pass.
- `pnpm test:unit`: 11 of 11 pass. e2e: 78 passed on the first full run;
  contrast, footer and responsive then failed only because they read
  colours as rgb(), and the tokens are now OKLCH. They resolve colours
  through a canvas now and pass (47 of 47 with site-design). releases.spec
  needs the GitHub API and site-app needs web/app/dist, so neither ran
  locally.
- `airframe --root website lint --strict`, `gantry --dir website lint
  --strict`, the root `gantry lint --strict` and `bin/starboard lint
  --strict` are clean. The root gantry.yaml now names `airframe:
  [website]`, so the site-entry ruling's refs still resolve. The website
  lint needs Airframe with c65llc/airframe#258; the Makefile's Airframe pin
  moves once that is released.

Not yet possible: a frozen-lockfile install. @sagegrouse/docs 0.1.0 and
@sagegrouse/astro 0.3.0 are not on npm yet, so pnpm-lock.yaml is main's and
is regenerated once they publish.

Dependency age: the website exempts `@sagegrouse/*` and `@uijig/*` from the
72-hour rule (`minimumReleaseAgeExclude`), as the maintainer decided on
2026-12-13. They are the suite's own packages and are released in step with
the site. AGENTS.md now names the exemption. pnpm 12 enforces the age rule
even on a frozen-lockfile install, so without the exemption the site could
not install for 72 hours after each release.

Re-pinned 2026-12-13 to ui-jig d2b9c69 (the squash merge of ui-jig#29) for the site-design base, the vendored Gantry base and the site kit; `airframe build`, `airframe lint` and a frozen install pass with no other changes.

Airframe pin moved to v0.25.0 (3e5c951, includes airframe#258); `make design-check` passes locally with it.
