# Website: site-kit scripts and the agent-markdown Worker

- **Date:** 2026-12-14
- **Related:** c65llc/ui-jig#34 (the kit's `agent-worker` export)

The site now takes its release history, landing markdown, llms.txt check
and desktop download section from `@uijig/site-kit` (pinned at ui-jig
`1c2ea7e`), and its Worker runs a script in front of the static assets that
answers `Accept: text/markdown` with the page's Sagegrouse markdown copy.

Checked locally (Node 24, `pnpm build` with the Go binary built from this
branch):

- `pnpm build` runs `scripts/agent-worker.mjs`, which wrote
  `dist-worker/index.js` and the vendored `@sagegrouse/astro` worker modules.
  With `/examples/*` among the exclusions it failed, naming
  `/examples/desktop-notes/index.md` and `/examples/travel-app/index.md`, so
  the exclusion was dropped: the guard works.
- A `live`-shaped tree (`wrangler.jsonc` from `website/deploy/`, `dist` as
  `public/`, `dist-worker` as `worker/`) under `wrangler dev --local`:
  `/getting-started/install/` returns HTML by default and
  `text/markdown; charset=utf-8` with `Accept: text/markdown`, both with
  `Vary: Accept` and the `_headers` CSP; the markdown one carries
  `Content-Signal`. `/` gives the landing markdown. `/_astro/` skips the
  script.
- `pnpm test:unit` passes. `site-check.mjs` reports only the PWA checks (the
  PWA was not built locally). Playwright: download, a11y and site-design
  specs pass; the axe contrast failure the kit's light-tone download card
  first showed was fixed in the kit (white card, accent links). The release
  specs need `GITHUB_TOKEN` at build (with it the history lists 16 releases);
  `site-app` specs need the PWA. CI builds both.

Not verified: `publish.yml`'s new Worker download and checks (they run only
on a release or dispatch), and the Cloudflare deploy itself, which goes live
with the next stable release.
