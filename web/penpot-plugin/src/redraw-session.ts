// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { planSceneInput, ScenePlanError } from "./drawing-plan.js";
import { planReconciliation } from "./reconciliation.js";
import type { ObservedPenpotNode, PenpotNodeTarget, PenpotReconciliationPlan } from "./reconciliation.js";

/** The native host supplies a complete inventory and a stable content stamp.
 * The stamp must change when relevant editor state changes, including geometry
 * or style on managed nodes that are about to be overwritten.
 */
export interface PenpotSnapshot {
  readonly stamp: string;
  readonly nodes: readonly ObservedPenpotNode[];
}

/** Native operations are deliberately behind the reviewed application boundary.
 * Implementations preserve the selected native identity and return completed
 * IDs; the port owns Penpot API permissions, geometry and metadata.
 */
export interface PenpotRedrawPort {
  snapshot(): Promise<PenpotSnapshot>;
  create(target: PenpotNodeTarget, parentId: string | null): Promise<string>;
  update(nativeId: string, target: PenpotNodeTarget, parentId: string | null): Promise<void>;
  remove(nativeId: string): Promise<void>;
}

/** A copy of the reviewed plan suitable for display in the plugin UI. */
export interface RedrawReview {
  readonly id: number;
  readonly plan: PenpotReconciliationPlan;
}

/** Each confirmed native operation, in the order in which it finished. */
export interface CompletedRedrawOperation {
  readonly action: "create" | "update" | "remove";
  readonly identity: string;
  readonly nativeId: string;
}

/** A native write failed after zero or more confirmed operations. Penpot has
 * no multi-node transaction; the completed operations and original cause remain
 * available for review, undo or a fresh redraw.
 */
export class RedrawApplyError extends Error {
  readonly completed: readonly CompletedRedrawOperation[];

  constructor(cause: unknown, completed: readonly CompletedRedrawOperation[]) {
    super(`Penpot redraw stopped after ${completed.length} confirmed operations. Review the completed layers and original cause before previewing again.`, { cause });
    this.name = "RedrawApplyError";
    this.completed = [...completed];
  }
}

function snapshotSignature(snapshot: PenpotSnapshot): string {
  if (!snapshot.stamp.trim()) throw new ScenePlanError("Penpot snapshot stamp is missing. Refresh the file before previewing again.");
  const nodes = [...snapshot.nodes].sort((a, b) => a.id.localeCompare(b.id));
  // Explicit tuple fields make ordering and object property order irrelevant.
  return JSON.stringify([snapshot.stamp, nodes.map(node => [node.id, node.parentId, node.kind, node.identity, node.documentIdentity])]);
}

interface ReviewState extends RedrawReview {
  readonly signature: string;
}

/** Owns the latest immutable preview and admits exactly one native application. */
export class RedrawSession {
  readonly #port: PenpotRedrawPort;
  #sequence = 0;
  #review: ReviewState | null = null;
  #applying = false;

  constructor(port: PenpotRedrawPort) { this.#port = port; }

  #assertIdle(): void {
    if (this.#applying) throw new ScenePlanError("Penpot is already applying a reviewed redraw. Wait for it to finish before continuing.");
  }

  async #snapshot(): Promise<PenpotSnapshot> {
    try {
      return await this.#port.snapshot();
    } catch (cause) {
      throw new ScenePlanError("Cannot read the Penpot file. Check its permissions and preview again.", { cause });
    }
  }

  /** Validate the selected scenes and read the file without changing it. */
  async preview(text: string): Promise<RedrawReview> {
    this.#assertIdle();
    const id = ++this.#sequence;
    this.#review = null;
    const desired = planSceneInput(text);
    const snapshot = await this.#snapshot();
    if (id !== this.#sequence) throw new ScenePlanError("This redraw preview was superseded. Use the latest review.");
    const signature = snapshotSignature(snapshot);
    const plan = planReconciliation(desired, snapshot.nodes);
    this.#review = { id, signature, plan };
    return structuredClone({ id, plan });
  }

  /** Invalidate review when the source picker, settings or selected file changes. */
  discard(): void {
    this.#assertIdle();
    this.#sequence++;
    this.#review = null;
  }

  /** Apply the exact displayed review. Removal approval is required separately
   * when the plan includes deletions. The caller never supplies operations.
   */
  async apply(reviewId: number, approveRemovals: boolean): Promise<readonly CompletedRedrawOperation[]> {
    this.#assertIdle();
    const review = this.#review;
    if (!review || review.id !== reviewId) throw new ScenePlanError("The redraw review is no longer current. Preview the selected scenes again.");
    if (review.plan.removals.length > 0 && !approveRemovals) throw new ScenePlanError("Explicitly approve the listed removals before applying the redraw.");
    this.#review = null;
    this.#applying = true;
    try {
      const current = await this.#snapshot();
      if (snapshotSignature(current) !== review.signature) throw new ScenePlanError("The Penpot file changed since preview. Read the file and review the new redraw plan.");
      return await this.#write(review.plan, current.nodes);
    } finally {
      this.#applying = false;
    }
  }

  async #write(plan: PenpotReconciliationPlan, nodes: readonly ObservedPenpotNode[]): Promise<readonly CompletedRedrawOperation[]> {
    const completed: CompletedRedrawOperation[] = [];
    const existingIds = new Set(nodes.map(node => node.id));
    const targetIds = new Map<string, string>();
    try {
      for (const { target, nativeId } of plan.upserts) {
        const parentId = target.parentIdentity === null ? null : targetIds.get(target.parentIdentity);
        if (parentId === undefined) throw new Error("A reviewed Penpot target has no confirmed parent identity.");
        let id: string;
        if (nativeId === null) {
          id = await this.#port.create(target, parentId);
          if (typeof id !== "string" || !id.trim() || existingIds.has(id)) throw new Error("Penpot returned an invalid native identity for a created layer.");
          existingIds.add(id);
          completed.push({ action: "create", identity: target.identity, nativeId: id });
        } else {
          await this.#port.update(nativeId, target, parentId);
          id = nativeId;
          completed.push({ action: "update", identity: target.identity, nativeId: id });
        }
        targetIds.set(target.identity, id);
      }
      for (const removal of plan.removals) {
        await this.#port.remove(removal.nativeId);
        completed.push({ action: "remove", identity: removal.identity, nativeId: removal.nativeId });
      }
      return completed;
    } catch (cause) {
      throw new RedrawApplyError(cause, completed);
    }
  }
}
