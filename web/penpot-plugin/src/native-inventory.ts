// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { ScenePlanError } from "./drawing-plan.js";
import type { ObservedPenpotNode, PenpotNodeTarget } from "./reconciliation.js";
import type { PenpotSnapshot } from "./redraw-session.js";

/** Private plugin data, bound to the native ID to distinguish designer copies. */
export const STARBOARD_OWNERSHIP_KEY = "starboard-scene";

interface PluginDataReader {
  getPluginData(key: string): string | null | undefined;
}

interface NativeLayout {
  readonly dir?: unknown;
  readonly wrap?: unknown;
  readonly alignItems?: unknown;
  readonly alignContent?: unknown;
  readonly justifyItems?: unknown;
  readonly justifyContent?: unknown;
  readonly rowGap?: unknown;
  readonly columnGap?: unknown;
  readonly topPadding?: unknown;
  readonly rightPadding?: unknown;
  readonly bottomPadding?: unknown;
  readonly leftPadding?: unknown;
  readonly rows?: unknown;
  readonly columns?: unknown;
}

interface NativeChildLayout {
  readonly absolute?: boolean;
  readonly zIndex?: number;
  readonly horizontalSizing?: string;
  readonly verticalSizing?: string;
  readonly alignSelf?: string;
  readonly horizontalMargin?: number;
  readonly verticalMargin?: number;
  readonly topMargin?: number;
  readonly rightMargin?: number;
  readonly bottomMargin?: number;
  readonly leftMargin?: number;
  readonly marginType?: string;
  readonly minWidth?: number | null;
  readonly maxWidth?: number | null;
  readonly minHeight?: number | null;
  readonly maxHeight?: number | null;
}

/** The styling of some of a text's characters. Penpot reports a property as
 * "mixed" where they differ, on a range as on the whole text. */
export interface NativePenpotTextRange {
  readonly fills?: unknown;
  readonly fontId?: string;
  readonly fontFamily?: string;
  readonly fontSize?: string;
  readonly fontWeight?: string;
  readonly fontStyle?: string | null;
  readonly fontVariantId?: string;
  readonly lineHeight?: string;
  readonly letterSpacing?: string;
  readonly textTransform?: string | null;
  readonly textDecoration?: string | null;
  readonly direction?: string | null;
  readonly align?: string | null;
  readonly verticalAlign?: string | null;
}

/** Read-only subset of the Penpot shape proxy needed by the redraw review. */
export interface NativePenpotShape extends PluginDataReader {
  readonly id: string;
  readonly type: string;
  readonly name: string;
  readonly children?: readonly NativePenpotShape[];
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly hidden?: boolean;
  readonly rotation?: number;
  readonly flipX?: boolean;
  readonly flipY?: boolean;
  readonly opacity?: number;
  readonly blendMode?: string;
  readonly shadows?: unknown;
  readonly blur?: unknown;
  readonly backgroundBlur?: unknown;
  readonly fills?: unknown;
  readonly strokes?: unknown;
  readonly borderRadius?: unknown;
  readonly borderRadiusTopLeft?: unknown;
  readonly borderRadiusTopRight?: unknown;
  readonly borderRadiusBottomLeft?: unknown;
  readonly borderRadiusBottomRight?: unknown;
  readonly characters?: string;
  readonly fontId?: string;
  readonly fontFamily?: string;
  readonly fontSize?: string;
  readonly fontWeight?: string;
  readonly fontStyle?: string | null;
  readonly fontVariantId?: string;
  readonly lineHeight?: string;
  readonly letterSpacing?: string;
  readonly textTransform?: string | null;
  readonly textDecoration?: string | null;
  readonly direction?: string | null;
  readonly align?: string | null;
  readonly verticalAlign?: string | null;
  readonly growType?: string;
  getRange?(start: number, end: number): NativePenpotTextRange;
  /** A path's or boolean's outline, as SVG path data. */
  readonly d?: string;
  readonly clipContent?: boolean;
  readonly flex?: NativeLayout;
  readonly grid?: NativeLayout;
  readonly layoutChild?: NativeChildLayout;
  readonly tokens?: unknown;
}

export interface NativePenpotPage extends PluginDataReader {
  readonly id: string;
  readonly name: string;
  readonly root: NativePenpotShape;
}

export interface NativePenpotFile {
  readonly id: string;
  readonly revn: number;
  readonly pages: readonly NativePenpotPage[];
}

type Ownership = Pick<PenpotNodeTarget, "kind" | "identity" | "documentIdentity">;
const kinds: ReadonlySet<string> = new Set<Ownership["kind"]>(["page", "board", "component", "region", "instance"]);
const maxNodes = 100_000;

function refuse(reason: string): never {
  throw new ScenePlanError(`${reason}. Review the Penpot file's managed layers and preview again.`);
}

/** Encode identity for a confirmed native page or shape. Copied metadata alone
 * cannot establish ownership because a copy has a different native ID. */
export function encodePenpotOwnership(id: string, target: Ownership): string {
  return JSON.stringify({ version: 1, nativeId: id, kind: target.kind, identity: target.identity, documentIdentity: target.documentIdentity });
}

function ownership(raw: string, id: string, isPage: boolean): Ownership | null {
  if (raw === "") return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch (cause) {
    throw new ScenePlanError("Starboard ownership metadata is malformed. Review the Penpot file before previewing again.", { cause });
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) refuse("Starboard ownership metadata is invalid");
  const item = value as Record<string, unknown>;
  if (item.version !== 1 || typeof item.nativeId !== "string" || !item.nativeId.trim() || typeof item.kind !== "string" || !kinds.has(item.kind) || typeof item.identity !== "string" || !item.identity.trim()) refuse("Starboard ownership metadata is invalid");
  const kind = item.kind as Ownership["kind"];
  const documentIdentity = item.documentIdentity;
  if (kind === "page" ? documentIdentity !== null : typeof documentIdentity !== "string" || !documentIdentity.trim()) refuse("Starboard ownership has inconsistent document identity");
  if ((kind === "board" || kind === "component") && item.identity !== documentIdentity) refuse("Starboard document ownership has inconsistent root identity");
  if (item.nativeId !== id) return null;
  if ((kind === "page") !== isPage) refuse("Starboard ownership is on the wrong native object");
  return { kind, identity: item.identity, documentIdentity: documentIdentity as string | null };
}

function layoutStamp(layout: NativeLayout | undefined): unknown {
  if (!layout) return null;
  return [layout.dir, layout.wrap, layout.alignItems, layout.alignContent, layout.justifyItems, layout.justifyContent,
    layout.rowGap, layout.columnGap, layout.topPadding, layout.rightPadding, layout.bottomPadding, layout.leftPadding,
    layout.rows, layout.columns];
}

// Penpot exposes these values on the child proxy, independently of the
// resulting geometry and persisted file revision.
function childLayoutStamp(layout: NativeChildLayout | undefined): unknown {
  if (!layout) return null;
  return [layout.absolute, layout.zIndex, layout.horizontalSizing, layout.verticalSizing, layout.alignSelf,
    layout.horizontalMargin, layout.verticalMargin, layout.topMargin, layout.rightMargin, layout.bottomMargin,
    layout.leftMargin, layout.marginType, layout.minWidth, layout.maxWidth, layout.minHeight, layout.maxHeight];
}

// What a layer looks like beyond its geometry and paint: a designer can change
// any of these before the file's revision moves.
function effectStamp(shape: NativePenpotShape): unknown {
  return [shape.blendMode, shape.shadows, shape.blur, shape.backgroundBlur];
}

function textStyle(text: NativePenpotTextRange): readonly unknown[] {
  return [text.fills, text.fontId, text.fontFamily, text.fontSize, text.fontWeight, text.fontStyle, text.fontVariantId,
    text.lineHeight, text.letterSpacing, text.textTransform, text.textDecoration, text.direction, text.align, text.verticalAlign];
}

// "mixed" says only that styles differ, so a change to one of them would leave
// it as it was. Halve the text until each piece has one style: that reads a
// few ranges for each change of style, not one for each character.
function textRuns(shape: NativePenpotShape): unknown {
  if (!textStyle(shape).includes("mixed")) return null;
  const unreadable = (): never => refuse(`Text layer "${shape.name}" mixes styles that cannot be read`);
  const length = shape.characters?.length ?? 0;
  if (length === 0) unreadable();
  const runs: unknown[] = [];
  const read = (start: number, end: number): void => {
    const style = textStyle(shape.getRange?.(start, end) ?? unreadable());
    if (!style.includes("mixed")) {
      runs.push([start, end, style]);
    } else if (end - start === 1) {
      unreadable();
    } else {
      const middle = start + Math.floor((end - start) / 2);
      read(start, middle);
      read(middle, end);
    }
  };
  read(0, length);
  return runs;
}

function textStamp(shape: NativePenpotShape): unknown {
  return [shape.characters, textStyle(shape), shape.growType, textRuns(shape)];
}

function shapeStamp(shape: NativePenpotShape): unknown {
  return [shape.type, shape.name, shape.x, shape.y, shape.width, shape.height, shape.hidden, shape.rotation, shape.flipX, shape.flipY,
    shape.opacity, shape.fills, shape.strokes, shape.borderRadius, shape.borderRadiusTopLeft, shape.borderRadiusTopRight,
    shape.borderRadiusBottomLeft, shape.borderRadiusBottomRight, effectStamp(shape), textStamp(shape), shape.d, shape.clipContent, layoutStamp(shape.flex), layoutStamp(shape.grid), childLayoutStamp(shape.layoutChild), shape.tokens];
}

/** Capture every native page and layer, plus relevant current proxy values.
 * The file revision complements these live values because unsaved edits can
 * precede the next persisted revision. The synthetic root is page-local and
 * deliberately absent from the global native ID inventory.
 */
export function readPenpotSnapshot(file: NativePenpotFile | null): PenpotSnapshot {
  if (!file || !file.id.trim() || !Number.isSafeInteger(file.revn)) refuse("There is no readable Penpot file revision");
  const nodes: ObservedPenpotNode[] = [];
  const stamps: unknown[] = [];
  const seen = new Set<string>();
  const add = (value: PluginDataReader & { readonly id: string }, parentId: string | null, isPage: boolean, properties: unknown): void => {
    if (!value.id.trim() || seen.has(value.id)) refuse("Penpot inventory has an empty or repeated native ID");
    seen.add(value.id);
    const raw = value.getPluginData(STARBOARD_OWNERSHIP_KEY) ?? "";
    const marker = ownership(raw, value.id, isPage);
    nodes.push({ id: value.id, parentId, kind: marker?.kind ?? "unmanaged", identity: marker?.identity ?? null, documentIdentity: marker?.documentIdentity ?? null });
    stamps.push([value.id, parentId, raw, properties]);
  };
  if (file.pages.length > maxNodes) refuse("Penpot inventory exceeds 100,000 nodes");
  for (const page of file.pages) {
    add(page, null, true, page.name);
    const children = page.root.children;
    if (!Array.isArray(children)) refuse("Penpot page root has no readable child inventory");
    if (nodes.length + children.length > maxNodes) refuse("Penpot inventory exceeds 100,000 nodes");
    const queue = children.map(shape => ({ shape, parentId: page.id }));
    const pageStart = nodes.length;
    for (const { shape, parentId } of queue) {
      add(shape, parentId, false, shapeStamp(shape));
      if (shape.children) {
        if (pageStart + queue.length + shape.children.length > maxNodes) refuse("Penpot inventory exceeds 100,000 nodes");
        for (const child of shape.children) queue.push({ shape: child, parentId: shape.id });
      } else if (shape.type === "board" || shape.type === "group") {
        refuse("Penpot container has no readable child inventory");
      }
    }
  }
  return { stamp: JSON.stringify([file.id, file.revn, stamps]), nodes };
}
