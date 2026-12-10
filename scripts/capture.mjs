#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC
//
// capture.command for this repo: screenshots each shot in the plan
// starboard capture writes, from the built site (make site, or cd website &&
// pnpm build) served the way Cloudflare Pages serves it. The app's screens
// are shot inside the travel example, which the Open screen loads.
//
// Usage: starboard capture [--pass N]   (runs: node scripts/capture.mjs)

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const require = createRequire(join(root, 'website', 'package.json'));
// @playwright/test is what website/package.json declares; it re-exports chromium.
const { chromium } = require('@playwright/test');

const planFile = process.env.STARBOARD_CAPTURE_PLAN;
if (!planFile) throw new Error('run me through starboard capture: STARBOARD_CAPTURE_PLAN is not set');
const plan = JSON.parse(readFileSync(planFile, 'utf8'));
if (!existsSync(join(root, 'website', 'dist', 'index.html'))) {
  throw new Error('website/dist is not built: run make site, or cd website && pnpm build');
}

// Where each screen lives. App screens other than Open are hash routes
// inside the travel example.
const site = { 'site.home': '/' };
const app = {
  'app.open': null,
  'app.gallery': '#/gallery',
  'app.screens': '#/screens',
  'app.flows': '#/flows',
  'app.flow-edit': '#/flows/add-activity/edit',
  'app.flow-walk': '#/flows/add-activity/walk',
  'app.map': '#/map',
  'app.not-found': '#/no-such-route',
  // The window itself, on the view a project opens to; About over it.
  'app.project-window': '#/gallery',
  'app.about': '#/gallery',
};

// Screens that are a step past their route: About opens from the project menu.
const after = {
  'app.about': async (page) => {
    await page.locator('.toolbar__title').click();
    await page.getByRole('menuitem', { name: 'About Starboard' }).click();
    await page.getByRole('dialog', { name: 'Starboard' }).waitFor({ timeout: 30_000 });
  },
};

// What each view draws after its route renders, so the shot is not of a
// placeholder: the map lays itself out, Mermaid draws the flow diagram (in
// a shadow root, which locators pierce) after a pause, and core renders the
// walk's wireframes and the gallery's thumbnails in a worker.
const allLoaded = (sel) => (page) => page.waitForFunction(
  (s) => { const imgs = [...document.querySelectorAll(s)]; return imgs.length > 0 && imgs.every((i) => i.complete && i.naturalWidth > 0); },
  sel, { timeout: 30_000 });
const ready = {
  'app.map': (page) => page.getByText(/\d+ links/).first().waitFor({ timeout: 30_000 }),
  'app.flow-edit': (page) => page.locator('.diagram__canvas svg').first().waitFor({ timeout: 30_000 }),
  'app.flow-walk': allLoaded('img.walk__wireframe'),
  'app.gallery': allLoaded('img.gallery-card__image'),
  'app.project-window': allLoaded('img.gallery-card__image'),
  'app.about': allLoaded('img.gallery-card__image'),
};

const port = 4400 + Math.floor(Math.random() * 500);
const server = spawn(process.execPath, [join(root, 'website', 'e2e', 'server.mjs'), '--port', String(port)], { stdio: 'inherit' });
const base = `http://localhost:${port}`;
let browser;
let failed = 0;
try {
  for (let i = 0; ; i++) {
    try { await fetch(base + '/'); break; } catch { if (i > 100) throw new Error('the site server did not start'); }
    await new Promise((r) => setTimeout(r, 100));
  }
  browser = await chromium.launch();
  for (const shot of plan.shots) {
    const context = await browser.newContext({
      viewport: { width: shot.width, height: shot.height },
      colorScheme: plan.appearance === 'dark' ? 'dark' : 'light',
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    try {
      if (shot.screen in site) {
        await page.goto(base + site[shot.screen]);
      } else if (shot.screen in app) {
        await page.goto(base + '/app/');
        const hash = app[shot.screen];
        if (hash !== null) {
          await page.getByRole('button', { name: 'Open Example Project' }).click();
          await page.getByRole('link', { name: /\d+ errors?, \d+ warnings?/ }).waitFor({ timeout: 30_000 });
          await page.evaluate((h) => { location.hash = h; }, hash);
        }
      } else {
        console.error(`capture: no route for ${shot.screen}; add one to scripts/capture.mjs`);
        failed++;
        continue;
      }
      await page.waitForLoadState('networkidle');
      await page.evaluate(() => document.fonts.ready);
      // Some views draw after the route renders: wait for what they draw.
      const drawn = ready[shot.screen];
      if (drawn) await drawn(page);
      await after[shot.screen]?.(page);
      // Core draws every wireframe in a worker; until one arrives its view
      // says "Drawing the wireframe…". Shoot none of those placeholders (a
      // hidden one, such as a closed popover's, is not in the shot).
      await page.waitForFunction(
        () => ![...document.querySelectorAll('p, span, div')].some((e) => e.childElementCount === 0 && e.textContent.includes('Drawing the wireframe') && e.checkVisibility()),
        null, { timeout: 30_000 });
      const out = join(root, shot.file);
      mkdirSync(dirname(out), { recursive: true });
      // Every release changes the version the pages print, which is not
      // drift: shoot each vX.Y.Z as vX.Y.Z (and About's Version X.Y.Z as
      // that), so comps and captures agree.
      await page.evaluate(() => {
        const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n = walk.nextNode(); n; n = walk.nextNode()) {
          if (/\bv\d+\.\d+\.\d+\b/.test(n.data)) n.data = n.data.replace(/\bv\d+\.\d+\.\d+\b/g, 'vX.Y.Z');
          // About says "Version X.Y.Z".
          if (/\bVersion \d+\.\d+\.\d+\S*/.test(n.data)) n.data = n.data.replace(/\bVersion \d+\.\d+\.\d+\S*/g, 'Version X.Y.Z');
        }
      });
      await page.screenshot({ path: out });
      console.error(`capture: ${shot.file}`);
    } finally {
      await context.close();
    }
  }
} finally {
  await browser?.close();
  server.kill();
}
process.exit(failed > 0 ? 1 : 0);
