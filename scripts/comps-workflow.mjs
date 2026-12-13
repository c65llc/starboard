// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { execFileSync } from 'node:child_process';
import { appendFileSync, closeSync, mkdirSync, openSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { compPolicy, validateCompIndex } from './comps-patch.mjs';

const artifact = process.env.COMPS_ARTIFACT;
const git = (...args) => execFileSync('git', args, { maxBuffer: 64 * 1024 * 1024, timeout: 30_000 });
const fail = (message) => { throw new Error(`${message}; check the comp patch and rerun the workflow from the current branch.`); };
const json = (path) => {
  if (statSync(path).size > 1024 * 1024) fail('Oversized comp patch manifest');
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(path)));
};
const validate = (policy) => validateCompIndex(
  git('diff', '--cached', '--raw', '--no-abbrev', '--no-renames', '--no-ext-diff', '--no-textconv', '-z'),
  git('diff', '--cached', '--numstat', '--no-renames', '--no-ext-diff', '--no-textconv', '-z'), policy,
  (oid) => git('cat-file', 'blob', oid));

if (!artifact) fail('Missing comp patch artifact directory');
if (process.argv[2] === 'prepare') {
  const policy = compPolicy(process.env.CONTENT, json(process.env.COMPS_REPORT));
  // --no-renames gives exactly one NUL record per path, including deletions.
  const status = new TextDecoder('utf-8', { fatal: true }).decode(git('status', '--porcelain=v1', '-z', '--untracked-files=all', '--no-renames'));
  for (const record of status.split('\0').filter(Boolean)) {
    const path = record.slice(3);
    if (/\.png$/i.test(path) && !path.startsWith(`${policy.content}/`) && !policy.paths.has(path)) fail('Unreported PNG outside the content directory in comp patch');
  }
  git('add', '-A', '--', ...[policy.content, ...policy.paths].map((path) => `:(literal)${path}`));
  const paths = validate(policy);
  mkdirSync(artifact, { recursive: true });
  const output = openSync(join(artifact, 'comps.patch'), 'w');
  try {
    execFileSync('git', ['diff', '--cached', '--binary', '--full-index', '--no-renames', '--no-ext-diff', '--no-textconv'],
      { stdio: ['ignore', output, 'pipe'], timeout: 30_000 });
  } finally { closeSync(output); }
  writeFileSync(join(artifact, 'paths.json'), JSON.stringify({ version: 1, content: policy.content,
    written: [...policy.paths].filter((path) => /\.png$/i.test(path)) }));
  for (const path of paths.filter((path) => /\.png$/i.test(path))) {
    const destination = join(artifact, 'png', path);
    mkdirSync(dirname(destination), { recursive: true });
    // Use the validated index bytes, never a possibly replaced working-tree file.
    writeFileSync(destination, git('show', `:${path}`));
  }
  appendFileSync(process.env.GITHUB_OUTPUT, `changed=${paths.length > 0}\n`);
} else if (process.argv[2] === 'validate') {
  const expected = process.env.EXPECTED_SHA;
  if (!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(expected ?? '') || git('rev-parse', 'HEAD').toString().trim() !== expected) fail('Checkout no longer matches the original commit');
  if (!process.env.GIT_INDEX_FILE) fail('Missing scratch index for comp patch');
  const manifest = json(join(artifact, 'paths.json'));
  const policy = compPolicy(manifest.content, manifest);
  git('read-tree', expected);
  const patch = join(artifact, 'comps.patch');
  if (statSync(patch).size > 0) git('apply', '--cached', '--whitespace=nowarn', '--', patch);
  validate(policy);
} else { fail('Unknown comp patch workflow mode'); }
