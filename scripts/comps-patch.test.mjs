// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { compPolicy, validateCompIndex } from './comps-patch.mjs';

const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489', 'hex');
const sha = 'a'.repeat(40);
const entry = (path, mode = '100644', status = 'A', binary = true) => ({
  raw: Buffer.from(`:${status === 'A' ? '000000' : '100644'} ${mode} ${'0'.repeat(40)} ${sha} ${status}\0${path}\0`),
  numstat: Buffer.from(`${binary ? '-\t-' : '1\t0'}\t${path}\0`),
});
const policy = (paths = []) => compPolicy('docs/flows', { version: 1, written: paths });
const validate = (value, paths = [], blob = png) => validateCompIndex(value.raw, value.numstat, policy(paths), () => blob);

test('literal external PNGs survive actual Git NUL records', () => {
  const directory = mkdtempSync(join(tmpdir(), 'starboard-comps-'));
  try {
    const git = (...args) => execFileSync('git', args, { cwd: directory });
    git('init', '-q');
    git('config', 'user.name', 'Comp policy test');
    git('config', 'user.email', 'test@example.invalid');
    writeFileSync(join(directory, '.gitattributes'), '*.png binary\n');
    git('add', '.');
    git('-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'base');
    const paths = ["design/it's [mobile] 雪.png", 'docs/flows/screens.yaml', 'docs/flows/generated/screen.svg'];
    for (const path of paths) {
      mkdirSync(dirname(join(directory, path)), { recursive: true });
      writeFileSync(join(directory, path), path.endsWith('.png') ? png : 'fixture\n');
      git('add', '--', `:(literal)${path}`);
    }
    const result = validateCompIndex(git('diff', '--cached', '--raw', '--no-abbrev', '--no-renames', '-z'),
      git('diff', '--cached', '--numstat', '--no-renames', '-z'), policy(paths.slice(0, 2)),
      (oid) => git('cat-file', 'blob', oid));
    assert.deepEqual(result, paths.slice().sort());
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('rejects unsafe content and reported paths before staging', () => {
  for (const path of ['', '.', '/tmp/comp', '../comp', 'docs/../comp', 'docs//comp', 'docs/comp/',
    'C:/comp', 'docs\\comp', 'docs/\ncomp', 'docs/\u007fcomp', '.git/config', '.GiT/hooks/x',
    '.github/workflows/x', 'docs/.git/x', 'docs/\u202ecomp']) {
    assert.throws(() => compPolicy(path, { version: 1, written: [] }), /comp patch/);
    assert.throws(() => policy([path]), /comp patch/);
  }
  for (const report of [null, [], {}, { version: 2, written: [] }, { version: 1, written: null },
    { version: 1, written: [123] }, { version: 1, written: ['src/program.mjs'] },
    { version: 1, written: ['.github/job.png'] }, { version: 1, written: ['docs/flows/app.js'] }]) {
    assert.throws(() => compPolicy('docs/flows', report), /comp patch/);
  }
});

test('external allowlist never admits neighboring or glob-matched files', () => {
  assert.deepEqual(validate(entry('design/[a].png'), ['design/[a].png']), ['design/[a].png']);
  for (const path of ['design/a.png', 'design/[a].png.js', 'docs/flows-other/x.md', 'src/app.js',
    'docs/flows/app.mjs', 'docs/flows/.git/config', '.github/evil.png']) {
    assert.throws(() => validate(entry(path), ['design/[a].png']), /comp patch/);
  }
});

test('requires regular non-executable files and binary PNG bytes', () => {
  for (const mode of ['120000', '160000', '100755', '040000']) {
    assert.throws(() => validate(entry('docs/flows/x.png', mode)), /comp patch/);
  }
  assert.throws(() => validate(entry('docs/flows/x.png', '100644', 'D')), /comp patch/);
  assert.throws(() => validate(entry('docs/flows/x.png', '100644', 'A', false)), /comp patch/);
  assert.throws(() => validate(entry('docs/flows/x.png'), [], Buffer.from('text')), /comp patch/);
  assert.deepEqual(validate(entry('docs/flows/generated/old.svg', '000000', 'D', false)), ['docs/flows/generated/old.svg']);
});

test('rejects malformed, renamed, duplicate, invalid UTF-8 and mismatched records', () => {
  const good = entry('docs/flows/x.png');
  const invalid = [
    { ...good, raw: good.raw.subarray(0, -1) },
    { ...good, raw: Buffer.from(':000000 100644 bad bad A\0docs/flows/x.png\0') },
    { ...good, raw: Buffer.from(`:100644 100644 ${sha} ${sha} R100\0old.png\0new.png\0`) },
    { ...good, raw: Buffer.concat([good.raw, good.raw]) },
    { ...good, raw: Buffer.concat([Buffer.from(`:000000 100644 ${'0'.repeat(40)} ${sha} A\0docs/flows/`), Buffer.from([0xff, 0])]) },
    { ...good, numstat: Buffer.from('-\t-\tdocs/flows/other.png\0') },
    { ...good, numstat: Buffer.concat([good.numstat, good.numstat]) },
    { ...good, numstat: Buffer.from('oops\tdocs/flows/x.png\0') },
  ];
  for (const value of invalid) assert.throws(() => validate(value), /comp patch/);
  assert.deepEqual(validate({ raw: Buffer.alloc(0), numstat: Buffer.alloc(0) }), []);
});
