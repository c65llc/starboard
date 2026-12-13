// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { createHash } from "node:crypto";

import type { Files } from "@c65llc/starboard-core";

/** MAX_SVG_EXPORTS bounds each panel's retained renderer authorizations. */
export const MAX_SVG_EXPORTS = 8;

/** A consumed renderer authorization that must still match before a file write. */
export interface SvgExportGrant {
  /** isCurrent accepts only unchanged own source files in the same invalidation epoch. */
  isCurrent(files: Files): boolean;
}

/** A single-use receipt created before an asynchronous authoritative render. */
export interface SvgRenderReceipt {
  /** record admits exact renderer bytes, or returns false after reuse/invalidation. */
  record(svg: string): boolean;
}

const digest = (text: string): string => createHash("sha256").update(text, "utf8").digest("hex");
const sourceDigest = (files: Files): string =>
  digest(JSON.stringify(Object.keys(files).sort().map(path => [path, files[path]])));

/**
 * SvgExportLog admits only a panel's own renderer outputs from current sources.
 * It retains fingerprints, never project or SVG text. Create a receipt before
 * awaiting core; clear on invalidation, reread and disposal. Consume a matching
 * result before showing the save dialog and recheck its grant before writing.
 *
 * @example
 * const receipt = log.begin(files);
 * const svg = await core.render(files, screen, formFactor);
 * receipt.record(svg);
 * const grant = log.claim(svg, currentFiles);
 * // After the user's dialog, require grant?.isCurrent(freshFiles).
 */
export class SvgExportLog {
  private epoch = 0;
  private renders: { svg: string; source: string }[] = [];

  /** begin captures authoritative source identity before a render starts. */
  begin(files: Files): SvgRenderReceipt {
    const source = sourceDigest(files);
    const epoch = this.epoch;
    let isRecorded = false;
    return {
      record: svg => {
        if (isRecorded || epoch !== this.epoch) return false;
        isRecorded = true;
        this.renders.push({ svg: digest(svg), source });
        if (this.renders.length > MAX_SVG_EXPORTS) this.renders.shift();
        return true;
      },
    };
  }

  /** clear invalidates retained results, in-flight receipts and claimed grants. */
  clear(): void {
    this.epoch++;
    this.renders = [];
  }

  /** claim consumes the newest exact SVG/source match, or returns undefined. */
  claim(svg: string, files: Files): SvgExportGrant | undefined {
    const rendered = digest(svg);
    const source = sourceDigest(files);
    const index = this.renders.findLastIndex(entry => entry.svg === rendered && entry.source === source);
    if (index < 0) return undefined;
    this.renders.splice(index, 1);
    const epoch = this.epoch;
    return { isCurrent: current => epoch === this.epoch && sourceDigest(current) === source };
  }
}
