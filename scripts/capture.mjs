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
          await page.getByRole('button', { name: 'Explore the example project' }).click();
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
      // The app map lays itself out after the route renders.
      if (shot.screen === 'app.map') {
        await page.getByText(/\d+ links/).first().waitFor({ timeout: 30_000 });
      }
      const out = join(root, shot.file);
      mkdirSync(dirname(out), { recursive: true });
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
