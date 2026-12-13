// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC
//
// The landing page (/) as markdown for agents (astro.config.mjs,
// agentMarkdown's generate), from the same content the page renders,
// content/site/landing/index.md, so the two cannot drift: the claim, each
// section with its items, then where to go next. A section is any
// top-level entry with a title; an item is any entry of a section with a
// title or heading. Alt text and command fragments are left out.

import { readFileSync } from 'node:fs';
import { parse } from 'yaml';

/** The landing content's frontmatter. */
export function readLanding(file) {
  const source = readFileSync(file, 'utf8');
  const match = source.match(/^---\n([\s\S]*?)\n---/);
  if (!match) throw new Error(`${file}: no frontmatter`);
  return parse(match[1]);
}

const join = (...parts) => parts.filter(Boolean).join(' ');
const isEntry = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Markdown for the landing page from its content. */
export function landingMarkdown(landing) {
  const { title, description, hero, ...sections } = landing;
  const name = (e) => join(e.title ?? e.heading, e.continuation, e.emphasis);
  const text = (e) => e.summary ?? e.lede ?? e.body ?? e.beforeCommand ?? '';
  const out = ['---', `title: ${JSON.stringify(title)}`, `description: ${JSON.stringify(description)}`, '---', ''];
  out.push(`# ${hero.heading ?? join(hero.firstLine, hero.secondLine, hero.emphasis)}`, '', [text(hero), hero.lede && hero.body ? hero.body : ''].filter(Boolean).join('\n\n') || description, '');
  for (const section of Object.values(sections)) {
    if (!isEntry(section) || !name(section)) continue;
    out.push(`## ${name(section)}`, '');
    if (text(section)) out.push(text(section), '');
    for (const item of Object.values(section)) {
      if (!isEntry(item) || !name(item)) continue;
      out.push(`### ${name(item)}`, '', text(item), '');
    }
  }
  out.push(
    '## Next',
    '',
    '- Getting started: /getting-started/install/',
    '- Download the desktop app: /#download',
    '- Web app: /app/',
    '- Every command and MCP tool: /llms.txt',
    '- Part of UI Jig, with Starboard (https://airframe.uijig.com/) and Gantry (https://gantry.uijig.com/): https://uijig.com/',
    '',
  );
  return out.join('\n');
}
