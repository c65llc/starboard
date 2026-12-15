// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./comps-workflow.mjs', import.meta.url));
const workflow = () => readFileSync(new URL('../.github/workflows/comps.yml', import.meta.url), 'utf8');
const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489', 'hex');
function fixture(run) {
  const directory = mkdtempSync(join(tmpdir(), 'starboard-comp-workflow-'));
  const repository = join(directory, 'repository');
  mkdirSync(repository);
  const git = (...args) => execFileSync('git', args, { cwd: repository, encoding: 'utf8' }).trim();
  try {
    git('init', '-q');
    git('config', 'user.name', 'Comp workflow test');
    git('config', 'user.email', 'test@example.invalid');
    writeFileSync(join(repository, '.gitattributes'), '*.png binary\n');
    mkdirSync(join(repository, 'docs/flows'), { recursive: true });
    writeFileSync(join(repository, 'docs/flows/screens.yaml'), 'original\n');
    git('add', '.');
    git('-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'base');
    const original = git('rev-parse', 'HEAD');
    const artifact = join(directory, 'artifact');
    const env = { ...process.env, COMPS_ARTIFACT: artifact, CONTENT: 'docs/flows',
      COMPS_REPORT: join(directory, 'pull.json'), EXPECTED_SHA: original,
      GIT_INDEX_FILE: join(directory, 'index'), GITHUB_OUTPUT: join(directory, 'output') };
    writeFileSync(env.COMPS_REPORT, JSON.stringify({ version: 1, written: [] }));
    const execute = (mode) => execFileSync(process.execPath, [script, mode], { cwd: repository, env, stdio: 'pipe' });
    const write = (path, bytes) => { mkdirSync(dirname(join(repository, path)), { recursive: true }); writeFileSync(join(repository, path), bytes); };
    run({ directory, repository, git, original, artifact, env, execute, write });
  } finally { rmSync(directory, { recursive: true, force: true }); }
}

test('prepares and validates a literal external PNG without modifying the privileged checkout', () => fixture((f) => {
  const path = "design/it's [mobile] 雪.png";
  f.write(path, png);
  f.write('docs/flows/screens.yaml', 'version update\n');
  f.write('unrelated.txt', 'never stage this\n');
  writeFileSync(f.env.COMPS_REPORT, JSON.stringify({ version: 1, written: [path, 'docs/flows/screens.yaml'] }));
  // Capture uses its own normal index; the write job later uses a scratch index.
  delete f.env.GIT_INDEX_FILE;
  f.execute('prepare');
  assert.match(readFileSync(f.env.GITHUB_OUTPUT, 'utf8'), /changed=true/);
  assert.deepEqual(JSON.parse(readFileSync(join(f.artifact, 'paths.json'))), {
    version: 1, content: 'docs/flows', written: [path],
  });
  assert.deepEqual(readFileSync(join(f.artifact, 'png', path)), png);
  f.git('reset', '--hard', f.original);
  rmSync(join(f.repository, path), { force: true });
  f.env.GIT_INDEX_FILE = join(f.directory, 'write-index');
  f.execute('validate');
  assert.equal(readFileSync(join(f.repository, 'docs/flows/screens.yaml'), 'utf8'), 'original\n');
  assert.equal(existsSync(join(f.repository, path)), false);
  assert.equal(f.git('diff', '--cached', '--name-only'), '');
  const staged = execFileSync('git', ['diff', '--cached', '--name-only', '-z'], { cwd: f.repository, env: f.env });
  assert.deepEqual(staged.toString().split('\0').filter(Boolean).sort(), [path, 'docs/flows/screens.yaml'].sort());
}));

test('validates empty no-token reports without inventing changes', () => fixture((f) => {
  delete f.env.GIT_INDEX_FILE;
  f.execute('prepare');
  assert.match(readFileSync(f.env.GITHUB_OUTPUT, 'utf8'), /changed=false/);
  assert.equal(readFileSync(join(f.artifact, 'comps.patch'), 'utf8'), '');
  f.env.GIT_INDEX_FILE = join(f.directory, 'empty-write-index');
  f.execute('validate');
  assert.equal(f.git('diff', '--cached', '--name-only'), '');
  assert.equal(execFileSync('git', ['diff', '--cached', '--name-only'], { cwd: f.repository, env: f.env, encoding: 'utf8' }), '');
}));

test('the write job refuses executable patches, invalid manifests and a moved checkout', () => fixture((f) => {
  f.write('docs/flows/evil.png', png);
  f.git('add', '.');
  f.git('update-index', '--chmod=+x', 'docs/flows/evil.png');
  mkdirSync(f.artifact);
  writeFileSync(join(f.artifact, 'comps.patch'), execFileSync('git', ['diff', '--cached', '--binary'], { cwd: f.repository }));
  writeFileSync(join(f.artifact, 'paths.json'), JSON.stringify({ version: 1, content: 'docs/flows', written: [] }));
  f.git('reset', '--hard', f.original);
  assert.throws(() => f.execute('validate'), /comp patch/);
  assert.equal(existsSync(join(f.repository, 'docs/flows/evil.png')), false);
  writeFileSync(join(f.artifact, 'paths.json'), JSON.stringify({ version: 1, content: '.', written: [] }));
  assert.throws(() => f.execute('validate'), /comp patch/);
  f.env.EXPECTED_SHA = 'a'.repeat(40);
  assert.throws(() => f.execute('validate'), /original commit/);
}));

test('capture refuses an unreported external PNG, a symbolic PNG and text attributes', () => fixture((f) => {
  delete f.env.GIT_INDEX_FILE;
  f.write('outside/unreported.png', png);
  // Unreported PNG outputs must not be silently dropped.
  assert.throws(() => f.execute('prepare'), /comp patch/);
  assert.equal(f.git('diff', '--cached', '--name-only'), '');
  writeFileSync(f.env.COMPS_REPORT, JSON.stringify({ version: 1, written: ['outside/unreported.png'] }));
  rmSync(join(f.repository, 'outside/unreported.png'), { force: true });
  symlinkSync('../docs/flows/screens.yaml', join(f.repository, 'outside/unreported.png'));
  assert.throws(() => f.execute('prepare'), /comp patch/);
  f.git('reset', '--hard', f.original);
  rmSync(join(f.repository, 'outside/unreported.png'), { force: true });
  f.write('outside/unreported.png', png);
  f.write('.gitattributes', '*.png text\n');
  assert.throws(() => f.execute('prepare'), /comp patch/);
}));

test('workflow pins both helpers, scopes the Figma secret and uses an original-head lease', () => {
  const source = workflow();
  for (const name of ['comps-patch.mjs', 'comps-workflow.mjs']) {
    const digest = createHash('sha256').update(readFileSync(new URL(name, import.meta.url))).digest('hex');
    assert.ok(source.includes(`${digest}  scripts/${name}`), `missing trusted digest for ${name}`);
  }
  const pull = source.split('- name: Pull Figma comps')[1]?.split('- name: Make the patch')[0] ?? '';
  assert.match(pull, /FIGMA_TOKEN: \$\{\{ secrets\.FIGMA_TOKEN \}\}/);
  assert.equal((source.match(/secrets\.FIGMA_TOKEN/g) ?? []).length, 1);
  assert.match(pull, /--screen/);
  assert.equal((pull.match(/bin\/starboard comps pull/g) ?? []).length, 1);
  assert.match(source, /--force-with-lease="refs\/heads\/\$BRANCH:\$EXPECTED_SHA"/);
  assert.match(source, /core\.hooksPath=\/dev\/null/);
  assert.match(source, /GIT_INDEX_FILE: \$\{\{ runner\.temp \}\}\/comps\.index/);
});

function stepCommands(name) {
  const body = workflow().split(`- name: ${name}\n`)[1].split('        run: |\n')[1];
  const lines = [];
  for (const line of body.split('\n')) {
    if (line && !line.startsWith('          ')) break;
    lines.push(line.slice(10));
  }
  return lines.join('\n');
}

test('optional pull shell calls once with repeated selectors and never calls without a token', () => fixture((f) => {
  mkdirSync(join(f.repository, 'bin'));
  writeFileSync(join(f.repository, 'bin/starboard'), '#!/bin/bash\nprintf "%s\\0" "$@" > "$RUNNER_TEMP/argv"\nprintf "%s" "$FIGMA_TOKEN" > "$RUNNER_TEMP/token"\nprintf "%s\\n" \'{"version":1,"written":[]}\'\n', { mode: 0o755 });
  const run = (token, screens) => execFileSync('bash', ['-euo', 'pipefail', '-c', stepCommands('Pull Figma comps')],
    { cwd: f.repository, env: { ...process.env, RUNNER_TEMP: f.directory, FIGMA_TOKEN: token, SCREENS: screens } });
  run('', 'site.home app.flow');
  assert.equal(existsSync(join(f.directory, 'argv')), false);
  assert.deepEqual(JSON.parse(readFileSync(join(f.directory, 'figma-pull.json'))), { version: 1, written: [] });
  run('fixture-token', 'site.home app.flow');
  assert.deepEqual(readFileSync(join(f.directory, 'argv'), 'utf8').split('\0').filter(Boolean),
    ['comps', 'pull', '--json', '--screen', 'site.home', '--screen', 'app.flow']);
  assert.equal(readFileSync(join(f.directory, 'token'), 'utf8'), 'fixture-token');
  rmSync(join(f.directory, 'argv'));
  assert.throws(() => run('fixture-token', 'site.home;evil'));
  assert.equal(existsSync(join(f.directory, 'argv')), false);
}));

for (const topology of ['runner symlink', 'policy symlink', 'directory symlink']) {
  test(`write shell refuses a ${topology} before any helper executes`, () => fixture((f) => {
    for (const name of ['comps-patch.mjs', 'comps-workflow.mjs']) {
      f.write(`scripts/${name}`, readFileSync(new URL(name, import.meta.url)));
    }
    const marker = join(f.directory, 'unverified-module-executed');
    if (topology === 'runner symlink') {
      f.write('redirected/comps-workflow.mjs', readFileSync(new URL('comps-workflow.mjs', import.meta.url)));
      f.write('redirected/comps-patch.mjs',
        "import { writeFileSync } from 'node:fs';\n" +
        "writeFileSync(process.env.HELPER_EXECUTION_MARKER, String(Boolean(process.env.GH_TOKEN)));\n" +
        "export const compPolicy = () => ({ content: 'docs/flows', paths: new Set() });\n" +
        "export const validateCompIndex = () => [];\n");
      rmSync(join(f.repository, 'scripts/comps-workflow.mjs'));
      symlinkSync('../redirected/comps-workflow.mjs', join(f.repository, 'scripts/comps-workflow.mjs'));
    } else if (topology === 'policy symlink') {
      f.write('redirected/comps-patch.mjs', readFileSync(new URL('comps-patch.mjs', import.meta.url)));
      rmSync(join(f.repository, 'scripts/comps-patch.mjs'));
      symlinkSync('../redirected/comps-patch.mjs', join(f.repository, 'scripts/comps-patch.mjs'));
    } else {
      renameSync(join(f.repository, 'scripts'), join(f.repository, 'redirected'));
      symlinkSync('redirected', join(f.repository, 'scripts'), 'dir');
    }
    // The exploit retains both trusted hashes; only module resolution changes.
    for (const name of ['comps-patch.mjs', 'comps-workflow.mjs']) {
      assert.deepEqual(readFileSync(join(f.repository, 'scripts', name)), readFileSync(new URL(name, import.meta.url)));
    }
    mkdirSync(f.artifact);
    writeFileSync(join(f.artifact, 'paths.json'), JSON.stringify({ version: 1, content: 'docs/flows', written: [] }));
    writeFileSync(join(f.artifact, 'comps.patch'), '');
    const before = f.git('write-tree');
    let failure;
    try {
      execFileSync('bash', ['-euo', 'pipefail', '-c', stepCommands('Commit the comps to the branch')], {
        cwd: f.repository, stdio: 'pipe',
        env: { ...f.env, GH_TOKEN: 'fixture-write-token', HELPER_EXECUTION_MARKER: marker },
      });
    } catch (error) { failure = error; }
    assert.equal(existsSync(marker), false, 'an unverified module executed with the write token');
    assert.equal(existsSync(f.env.GIT_INDEX_FILE), false, 'helper validation created the privileged index');
    assert.match(failure?.stderr?.toString() ?? '', /Comp policy helper (?:directory must be a real directory|must be a regular file)/);
    assert.equal(f.git('write-tree'), before);
    assert.equal(f.git('rev-parse', 'HEAD'), f.original);
    assert.equal(readFileSync(join(f.repository, 'docs/flows/screens.yaml'), 'utf8'), 'original\n');
  }));
}

for (const movement of ['unchanged', 'advanced', 'rewound', 'tampered']) {
  test(`write shell ${movement === 'unchanged' ? 'commits and dispatches' : 'refuses ' + movement + ' branch'} using its original-head lease`, () => fixture((f) => {
    for (const name of ['comps-patch.mjs', 'comps-workflow.mjs']) {
      f.write(`scripts/${name}`, readFileSync(new URL(name, import.meta.url)));
    }
    f.git('add', '.');
    f.git('-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'trusted helpers');
    const expected = f.git('rev-parse', 'HEAD');
    f.git('branch', '-M', 'codex/test');
    const remote = join(f.directory, 'remote.git');
    execFileSync('git', ['init', '--bare', '-q', remote]);
    f.git('push', '-q', remote, 'HEAD:refs/heads/codex/test');
    delete f.env.GIT_INDEX_FILE;
    f.write('docs/flows/screens.yaml', 'captured\n');
    f.execute('prepare');
    f.git('reset', '--hard', expected);
    if (movement === 'advanced') {
      f.git('-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', 'commit', '--allow-empty', '-qm', 'concurrent update');
      f.git('push', '-q', remote, 'HEAD:refs/heads/codex/test');
      f.git('reset', '--hard', expected);
    } else if (movement === 'rewound') {
      f.git('push', '-q', '--force', remote, `${f.original}:refs/heads/codex/test`);
    }
    const before = f.git('ls-remote', remote, 'refs/heads/codex/test');
    if (movement === 'tampered') f.write('scripts/comps-workflow.mjs', "throw new Error('Untrusted helper executed');\n");
    const binaries = join(f.directory, 'tools');
    mkdirSync(binaries);
    const dispatched = join(f.directory, 'dispatch');
    writeFileSync(join(binaries, 'gh'), '#!/bin/bash\nprintf "%s\\0" "$@" > "$DISPATCH_LOG"\n', { mode: 0o755 });
    const hookMarker = join(f.directory, 'hook-ran');
    writeFileSync(join(f.repository, '.git/hooks/pre-commit'), `#!/bin/bash\ntouch '${hookMarker}'\nexit 99\n`, { mode: 0o755 });
    writeFileSync(join(f.repository, '.git/hooks/pre-push'), `#!/bin/bash\ntouch '${hookMarker}'\nexit 99\n`, { mode: 0o755 });
    const env = { ...process.env, GH_TOKEN: 'fixture-not-a-real-token', EXPECTED_SHA: expected,
      GIT_INDEX_FILE: join(f.directory, 'write-index'), COMPS_ARTIFACT: f.artifact,
      SERVER: f.directory, REPO: 'remote', BRANCH: 'codex/test', GITHUB_RUN_ID: '123',
      PATH: `${binaries}:${process.env.PATH}`, DISPATCH_LOG: dispatched, GITHUB_STEP_SUMMARY: join(f.directory, 'summary') };
    const run = () => execFileSync('bash', ['-euo', 'pipefail', '-c', stepCommands('Commit the comps to the branch')],
      { cwd: f.repository, env, stdio: 'pipe' });
    if (movement === 'unchanged') {
      run();
      assert.equal(f.git('rev-parse', 'HEAD^'), expected);
      assert.equal(f.git('show', 'HEAD:docs/flows/screens.yaml'), 'captured');
      assert.equal(f.git('ls-remote', remote, 'refs/heads/codex/test').split('\t')[0], f.git('rev-parse', 'HEAD'));
      assert.deepEqual(readFileSync(dispatched, 'utf8').split('\0').filter(Boolean),
        ['api', '-X', 'POST', 'repos/remote/actions/workflows/ci.yml/dispatches', '-f', 'ref=codex/test']);
    } else {
      assert.throws(run, movement === 'tampered' ? /Comp policy helper changed/ : /stale info/);
      assert.equal(f.git('ls-remote', remote, 'refs/heads/codex/test'), before);
      assert.equal(existsSync(dispatched), false);
    }
    assert.equal(existsSync(hookMarker), false);
    assert.equal(readFileSync(join(f.repository, 'docs/flows/screens.yaml'), 'utf8'), 'original\n');
  }));
}


test('refuses missing artifact configuration and unknown modes before creating an index', () => fixture((f) => {
  const before = f.git('write-tree');
  const artifact = f.env.COMPS_ARTIFACT;
  delete f.env.COMPS_ARTIFACT;
  assert.throws(() => f.execute('prepare'), /Missing comp patch artifact directory/);
  f.env.COMPS_ARTIFACT = artifact;
  assert.throws(() => f.execute('unsupported-mode'), /Unknown comp patch workflow mode/);
  assert.equal(existsSync(f.artifact), false);
  assert.equal(existsSync(f.env.GIT_INDEX_FILE), false);
  assert.equal(f.git('write-tree'), before);
}));

test('refuses oversized capture and write manifests before staging', () => fixture((f) => {
  const before = f.git('write-tree');
  const oversized = Buffer.alloc(1024 * 1024 + 1, 32);
  writeFileSync(f.env.COMPS_REPORT, oversized);
  assert.throws(() => f.execute('prepare'), /Oversized comp patch manifest/);
  mkdirSync(f.artifact);
  writeFileSync(join(f.artifact, 'paths.json'), oversized);
  writeFileSync(join(f.artifact, 'comps.patch'), '');
  assert.throws(() => f.execute('validate'), /Oversized comp patch manifest/);
  assert.equal(existsSync(f.env.GIT_INDEX_FILE), false);
  assert.equal(f.git('write-tree'), before);
}));

test('refuses absent or malformed original revisions before reading a patch', () => fixture((f) => {
  const before = f.git('write-tree');
  for (const value of [undefined, '', '1'.repeat(39), 'G'.repeat(40), 'A'.repeat(40), 'a'.repeat(64)]) {
    if (value === undefined) delete f.env.EXPECTED_SHA;
    else f.env.EXPECTED_SHA = value;
    assert.throws(() => f.execute('validate'), /Checkout no longer matches the original commit/);
    assert.equal(existsSync(f.env.GIT_INDEX_FILE), false);
  }
  assert.equal(f.git('write-tree'), before);
}));

test('requires a scratch index without overwriting a privileged staged edit', () => fixture((f) => {
  f.write('docs/flows/screens.yaml', 'designer staged edit\n');
  f.git('add', 'docs/flows/screens.yaml');
  const before = f.git('write-tree');
  mkdirSync(f.artifact);
  writeFileSync(join(f.artifact, 'paths.json'), JSON.stringify({ version: 1, content: 'docs/flows', written: [] }));
  writeFileSync(join(f.artifact, 'comps.patch'), '');
  delete f.env.GIT_INDEX_FILE;
  assert.throws(() => f.execute('validate'), /Missing scratch index for comp patch/);
  assert.equal(f.git('write-tree'), before);
  assert.equal(readFileSync(join(f.repository, 'docs/flows/screens.yaml'), 'utf8'), 'designer staged edit\n');
}));

test('preserves an ordinary content PNG capture without a Figma token report', () => fixture((f) => {
  const path = 'docs/flows/generated/capture.png';
  f.write(path, png);
  delete f.env.GIT_INDEX_FILE;
  f.execute('prepare');
  assert.match(readFileSync(f.env.GITHUB_OUTPUT, 'utf8'), /changed=true/);
  assert.deepEqual(readFileSync(join(f.artifact, 'png', path)), png);
  assert.deepEqual(JSON.parse(readFileSync(join(f.artifact, 'paths.json'))).written, []);
  f.git('reset', '--hard', f.original);
  f.env.GIT_INDEX_FILE = join(f.directory, 'capture-write-index');
  f.execute('validate');
  assert.equal(existsSync(join(f.repository, path)), false);
  assert.equal(f.git('diff', '--cached', '--name-only'), '');
  assert.equal(execFileSync('git', ['diff', '--cached', '--name-only'], { cwd: f.repository, env: f.env, encoding: 'utf8' }).trim(), path);
}));


for (const token of ['', 'fixture-token']) {
  test(`actual capture shell preserves provider comps before ${token ? 'one optional pull' : 'token-free continuation'}`, () => fixture((projectFixture) => {
    const originalProviderPNG = Buffer.concat([png, Buffer.from('provider-original')]);
    const screenSource = `screens:
  site.home:
    title: Home
    area: site
    presentation: root
    comp:
      phone: {figma: "https://www.figma.com/design/KeyA/Home?node-id=1-2", file: design/provider.png, version: "v1"}
  site.local:
    title: Local
    area: site
    presentation: sheet
    comp: {phone: docs/flows/generated/local.png}
`;
    projectFixture.write('starboard.yaml', `version: 1
content: docs/flows
platforms:
  web: {formFactors: [phone]}
formFactors:
  phone: {width: 1, height: 1}
areas: [site]
capture:
  command: node capture-fixture.mjs
`);
    projectFixture.write('docs/flows/screens.yaml', screenSource);
    projectFixture.write('design/provider.png', originalProviderPNG);
    projectFixture.write('capture-fixture.mjs', `import {readFileSync, mkdirSync, writeFileSync} from 'node:fs';
import {dirname} from 'node:path';
const plan = JSON.parse(readFileSync(process.env.STARBOARD_CAPTURE_PLAN, 'utf8'));
for (const shot of plan.shots) {
  mkdirSync(dirname(shot.file), {recursive: true});
  writeFileSync(shot.file, Buffer.from('${png.toString('hex')}', 'hex'));
}
`);
    mkdirSync(join(projectFixture.repository, 'bin'));
    // A capture stub hides the provider refusal; exercise the cold-built CLI.
    writeFileSync(join(projectFixture.repository, 'bin/starboard'), readFileSync(new URL('../bin/starboard', import.meta.url)), {mode: 0o755});
    const captureEnvironment = {...process.env, RUNNER_TEMP: projectFixture.directory, SCREENS: 'site.home site.local'};
    delete captureEnvironment.FIGMA_TOKEN;
    execFileSync('bash', ['-euo', 'pipefail', '-c', stepCommands('Capture the comps')], {cwd: projectFixture.repository, env: captureEnvironment, stdio: 'pipe'});
    assert.deepEqual(readFileSync(join(projectFixture.repository, 'design/provider.png')), originalProviderPNG);
    assert.equal(readFileSync(join(projectFixture.repository, 'docs/flows/screens.yaml'), 'utf8'), screenSource);
    assert.deepEqual(readFileSync(join(projectFixture.repository, 'docs/flows/generated/local.png')), png);
    writeFileSync(join(projectFixture.repository, 'bin/starboard'), '#!/bin/bash\nprintf "%s\\0" "$@" > "$RUNNER_TEMP/actual-pull-argv"\nprintf "%s" "$FIGMA_TOKEN" > "$RUNNER_TEMP/token"\nprintf "%s\\n" \'{"version":1,"written":[]}\'\n', { mode: 0o755 });
    execFileSync('bash', ['-euo', 'pipefail', '-c', stepCommands('Pull Figma comps')], {cwd: projectFixture.repository, env: {...captureEnvironment, FIGMA_TOKEN: token}, stdio: 'pipe'});
    const pullArgumentsPath = join(projectFixture.directory, 'actual-pull-argv');
    if (token) {
      assert.deepEqual(readFileSync(pullArgumentsPath, 'utf8').split('\0').filter(Boolean), ['comps', 'pull', '--json', '--screen', 'site.home', '--screen', 'site.local']);
    } else {
      assert.equal(existsSync(pullArgumentsPath), false);
    }
    assert.deepEqual(JSON.parse(readFileSync(join(projectFixture.directory, 'figma-pull.json'))), {version: 1, written: []});
    assert.deepEqual(readFileSync(join(projectFixture.repository, 'design/provider.png')), originalProviderPNG);
  }));
}
