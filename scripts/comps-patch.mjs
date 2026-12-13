// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

const decoder = new TextDecoder('utf-8', { fatal: true });
const signature = Buffer.from('89504e470d0a1a0a', 'hex');
const fail = () => { throw new Error('Unsafe comp patch; check the content directory, reported paths and binary PNG attributes before retrying.'); };

function safePath(value) {
  if (typeof value !== 'string' || !value || /[\\:\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/u.test(value)) fail();
  if (value.split('/').some((part) => !part || part.startsWith('.') || /[. ]$/.test(part))) fail();
  return value;
}

/**
 * Validate an untrusted version-1 pull report and content directory.
 * Returns literal paths to stage; only PNGs can extend the content boundary.
 * Throws a recovery message for unsafe paths or unsupported report formats.
 * @example compPolicy('docs/flows', {version: 1, written: ['design/home.png']})
 */
export function compPolicy(content, report) {
  safePath(content);
  if (!report || Array.isArray(report) || report.version !== 1 || !Array.isArray(report.written)) fail();
  const paths = new Set();
  for (const path of report.written) {
    safePath(path);
    if (!/\.png$/i.test(path) && !(path.startsWith(`${content}/`) && /\.ya?ml$/.test(path))) fail();
    paths.add(path);
  }
  return { content, paths };
}

function records(data) {
  try {
    const value = decoder.decode(data);
    if (!value) return [];
    if (!value.endsWith('\0')) fail();
    return value.slice(0, -1).split('\0');
  } catch { return fail(); }
}

/**
 * Validate scratch-index raw/numstat output produced with --no-renames -z.
 * readBlob receives a validated Git object ID and returns that blob's bytes.
 * Returns sorted literal staged paths. Rejects metadata paths, executable or
 * symbolic modes, non-binary PNGs, bad signatures and inconsistent records.
 * No filesystem writes or project code execution occurs here.
 */
export function validateCompIndex(raw, numstat, policy, readBlob) {
  const statistics = new Map();
  for (const record of records(numstat)) {
    const match = /^(-|\d+)\t(-|\d+)\t([^\t]+)$/u.exec(record);
    if (!match || statistics.has(match[3])) fail();
    statistics.set(match[3], match[1] === '-' && match[2] === '-');
  }
  const changes = records(raw);
  if (changes.length % 2) fail();
  const paths = new Set();
  for (let offset = 0; offset < changes.length; offset += 2) {
    const match = /^:(000000|100644) (000000|100644) ([0-9a-f]{40}|[0-9a-f]{64}) ([0-9a-f]{40}|[0-9a-f]{64}) ([AMD])$/.exec(changes[offset]);
    const path = safePath(changes[offset + 1]);
    if (!match || paths.has(path) || !statistics.has(path)) fail();
    const [, before, after, , oid, status] = match;
    if ((status === 'D') !== (after === '000000') || (status === 'A') !== (before === '000000')) fail();
    const isPNG = /\.png$/i.test(path);
    if (!path.startsWith(`${policy.content}/`) && !(isPNG && policy.paths.has(path))) fail();
    if (!/\.(?:png|md|svg|ya?ml)$/i.test(path)) fail();
    if (isPNG && (status === 'D' || !statistics.get(path) || !Buffer.from(readBlob(oid)).subarray(0, 8).equals(signature))) fail();
    paths.add(path);
  }
  if (paths.size !== statistics.size) fail();
  return [...paths].sort();
}
