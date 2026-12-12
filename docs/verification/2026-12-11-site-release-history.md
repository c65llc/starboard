# Verification: the site's release history and release feed

- **Date:** 2026-12-11
- **Change:** `/releases/` on starboard.uijig.com lists every published GitHub release, newest first, with its notes, each linking to its release on GitHub; `/releases/rss.xml` is the same list as RSS. Both read the GitHub releases API at build time.
- **Code:** `website/scripts/releases.mjs`, `website/src/pages/releases/`, `website/astro.config.mjs`, `website/src/pages/index.astro`, `.github/workflows/site.yml`

## Verified

| Check | How | Result |
|-------|-----|--------|
| Drafts are left out, releases sort newest first, an empty name falls back to the tag, the notes lose class/id/style/data-* attributes and their headings move down one level, and `RELEASES_JSON` replaces the network | `website/scripts/releases.test.mjs` (`pnpm test:unit`) | pass |
| A build against the live API renders all 14 published releases, and the feed has an item per release | `pnpm build` with network access | pass |
| Every entry on `/releases/` and every feed item links to `https://github.com/c65llc/starboard/releases/tag/vX.Y.Z`, newest first; the landing page and the docs advertise both feeds | `website/e2e/releases.spec.ts` | pass |
| `/releases/` has no axe violations in the light and dark schemes | `website/e2e/a11y.spec.ts` | pass |
| The CI build reads the API with the workflow's read-only token and passes every site check | CI `site / site` job on this PR | pass |

## Not verified

- The deployed page: it goes live with the next publish of the site (a release, or Publish site by hand), and was not checked on starboard.uijig.com.
- A build when the GitHub API is unavailable under CI: by design it fails rather than publish an empty history; this path is not exercised by a test.
- Release notes holding images: none of the current releases have any, so how they look on the page, and whether the CSP allows them, is unchecked.
- The local e2e run skipped nothing new, but the five `/app/` specs failed locally because the PWA was not built; CI built it and they passed there.
