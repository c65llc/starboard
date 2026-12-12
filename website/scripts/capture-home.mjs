// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC
// Run a built local site first: node e2e/server.mjs --port 4321.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';

const url = new URL(process.env['STARBOARD_SITE_URL'] ?? 'http://localhost:4321/app/');
if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
  throw new Error('Capture needs a local preview. Set STARBOARD_SITE_URL to its local /app/ URL.');
}
const files = JSON.parse(readFileSync(new URL('../hero/waypoint.json', import.meta.url), 'utf8'));
const directory = process.env['STARBOARD_CAPTURE_DIRECTORY'] ?? fileURLToPath(new URL('../public/showcase/', import.meta.url));
mkdirSync(directory, { recursive: true });
const target = file => resolve(directory, file);
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
  const page = await context.newPage();
  await page.goto(url.href);
  await page.waitForFunction(() => !!globalThis.__starboardE2E);
  await page.evaluate(async source => {
    await globalThis.__starboardE2E.open(source, 'waypoint');
    location.hash = '#/screens/trip.itinerary';
  }, files);
  await page.locator('.canvas__image').waitFor();
  const fix = page.getByRole('button', { name: /^Fix \d+ automatically/ });
  if (await fix.count() && await fix.isEnabled()) await fix.click();
  for (const form of ['desktop', 'phone']) {
    await page.getByRole('tab', { name: new RegExp(`^${form}`) }).click();
    const image = page.locator('.canvas__image');
    await image.waitFor();
    await page.waitForFunction(form => document.querySelector('.canvas__image')?.alt.endsWith(` on ${form}`), form);
    // Wait for the selected form factor's new render instead of capturing a late prior render.
    await page.waitForFunction(form => document.querySelector('.canvas figcaption')?.textContent?.startsWith(form), form);
    const src = await image.getAttribute('src');
    const data = src.split(',')[1];
    writeFileSync(target(`${form}.svg`), src.includes(';base64,') ? Buffer.from(data, 'base64') : decodeURIComponent(data));
  }
  await page.getByRole('tab', { name: /^desktop/ }).click();
  await page.waitForFunction(() => document.querySelector('.canvas__image')?.alt.endsWith(' on desktop'));
  await page.getByRole('option', { name: 'places · card', exact: true }).click();
  await page.mouse.move(0, 0);
  await page.screenshot({ path: target('editor.png') });
} finally {
  await browser.close();
}
