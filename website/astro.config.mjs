// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC
//
// starboard.uijig.com: the landing page (src/pages/index.astro), the docs
// (Starlight, from the repository's docs/ by scripts/sync-content.sh), the
// rule pages, the example galleries, the blog, the release history, the
// community pages and, under /app/, the PWA.

import { fileURLToPath } from 'node:url';

import { defineConfig } from 'astro/config';
import starlight from '@sagegrouse/docs';
import { agentHead, socialCardHead } from '@uijig/site-kit/head';
import { discovery } from '@uijig/site-kit/integration';
import { agentMarkdown } from '@sagegrouse/astro/agent-markdown';
import starlightBlog from 'starlight-blog';

import { blogSidebar } from './scripts/blog-sidebar.mjs';
import { landingMarkdown, readLanding } from './scripts/landing-markdown.mjs';
import { releases, releasesMarkdown } from './scripts/releases.mjs';

const site = 'https://starboard.uijig.com';
const github = 'https://github.com/c65llc/starboard';

export default defineConfig({
  site,
  trailingSlash: 'always',
  build: {
    // Never inline CSS into <style> tags: every stylesheet ships as a file
    // served from 'self', so the CSP style-src needs no per-build hashes.
    inlineStylesheets: 'never',
  },
  // No asset becomes a data: URL (Vite inlines small ones by default): the
  // CSP's font-src 'self' would refuse a font inlined that way.
  vite: { build: { assetsInlineLimit: 0 } },
  integrations: [
    // The sitemap (with /llms.txt), robots.txt and the discovery check, which
    // fails the build if the /llms.txt links or the JSON-LD graph drift
    // (ui-jig packages/site-kit). Before the docs theme, which then keeps
    // this sitemap instead of adding its own.
    discovery('starboard'),
    starlight({
      plugins: [
        starlightBlog({
          title: 'Starboard blog',
          navigation: 'none',
          authors: {
            c65: { name: 'C65 LLC', url: 'https://github.com/c65llc' },
          },
        }),
      ],
      title: 'Starboard',
      description:
        "Keep your product's screens and user flows as plain text in your repository: one reference for every platform, checked in CI.",
      logo: { src: './src/assets/starboard-mark.svg', alt: 'Starboard' },
      favicon: '/favicon.svg',
      // The default footer and, under it, the C65 credit (src/components/C65Credit.astro);
      // the page title with the page's header art above it (@uijig/site-kit docs-art).
      components: { Footer: './src/components/Footer.astro', PageTitle: '@uijig/site-kit/components/ArtPageTitle.astro' },
      // A page with art gets its own link card as og:image (src/route-middleware.ts).
      routeMiddleware: './src/route-middleware.ts',
      social: [
        { icon: 'github', label: 'GitHub', href: github },
        { icon: 'rss', label: 'RSS feed', href: `${site}/blog/rss.xml` },
      ],
      // Pages that live in website/ (the blog) edit in place; sync-content.sh
      // gives every page synced from docs/ an editUrl of its own.
      editLink: { baseUrl: `${github}/edit/main/website/` },
      lastUpdated: false,
      defaultLocale: 'root',
      locales: { root: { label: 'English', lang: 'en' } },
      customCss: [
        '@fontsource-variable/inter/wght.css',
        '@fontsource-variable/jetbrains-mono/wght.css',
        // The shared uijig docs theme reads the site tokens, which
        // website/airframe.yaml builds with Starboard's sea-green accent.
        './src/styles/generated/tokens.css',
        '@uijig/site-kit/styles/docs-theme.css',
        './src/styles/starlight.css',
      ],
      sidebar: [
        {
          label: 'Getting Started',
          items: ['getting-started/install', 'getting-started/first-project', 'getting-started/ci'],
        },
        // Using Starboard with coding agents (docs/agents/): set-up, the command
        // line, the skills, the MCP server and a whole session, in reading order.
        {
          label: 'Use with agents',
          items: ['agents/get-started', 'agents/command-line', 'agents/skills', 'agents/mcp', 'agents/walkthrough'],
        },
        // One tutorial per feature of the app (src/content/docs/tutorials/), each
        // with screenshots replayed by scripts/tutorial-tours.mjs.
        { label: 'Tutorials', items: [{ autogenerate: { directory: 'tutorials' } }] },
        { label: 'Concepts', items: [{ autogenerate: { directory: 'concepts' } }] },
        { label: 'Reference', items: [{ autogenerate: { directory: 'reference' } }] },
        { label: 'Rules', collapsed: true, items: [{ autogenerate: { directory: 'rules' } }] },
        // Every page of docs/guides/ is listed, the VS Code extension's included (guides/vscode).
        { label: 'Guides', items: [{ autogenerate: { directory: 'guides' } }] },
        { label: 'Examples', items: [{ autogenerate: { directory: 'examples' } }] },
        // Every post under src/content/docs/blog/, newest first.
        { label: 'Blog', items: blogSidebar(fileURLToPath(new URL('./src/content/docs/blog/', import.meta.url))) },
        // Synced from the repository's CONTRIBUTING.md, SECURITY.md and CODE_OF_CONDUCT.md.
        { label: 'Community', items: ['contributing', 'security', 'code-of-conduct'] },
        // The release history (src/pages/releases/), from GitHub at build time.
        { label: 'More', items: [{ label: 'Release history', link: '/releases/' }, { label: 'Web app', link: '/app/' }, 'agpl'] },
      ],
      head: [
        // The social card (ruling site-social-card) is copied from the brand assets.
        ...socialCardHead(site, 'Starboard'),
        // The /llms.txt link, so crawlers and agents find it from every page.
        ...agentHead(),
        { tag: 'link', attrs: { rel: 'alternate', type: 'application/rss+xml', title: 'Starboard releases', href: `${site}/releases/rss.xml` } },
      ],
    }),
    // Every page is also written as markdown for agents, beside its HTML
    // (page/index.md). The docs come from their markdown source; the
    // landing page and the release history are generated from the data
    // they render. The build fails if a page has none (ruling
    // site-agent-markdown, from ui-jig's site-design). The Worker serves
    // assets only, so an agent reads page/index.md directly.
    agentMarkdown({
      collections: [{ base: 'src/content/docs', layout: 'files', route: (slug) => (slug ? `/${slug}/` : '/') }],
      generate: async () => [
        { route: '/', markdown: landingMarkdown(readLanding(fileURLToPath(new URL('./content/site/landing/index.md', import.meta.url)))) },
        { route: '/releases/', markdown: releasesMarkdown(await releases()) },
      ],
      // The not-found page, the PWA, and the blog's listing pages, which
      // only list posts that each have their own markdown.
      exclude: ['/404', /^\/app(\/|$)/, /^\/blog(\/(tags|authors)\/.*|\/\d+)?$/],
    }),
  ],
});
