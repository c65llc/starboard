// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// What a gallery card says when its thumbnail is an error. Two different
// things happen, and the fix for each differs: core refused the screen (its
// own problem, fixed in the screen), or the call failed as a whole (the
// worker crashed or stopped replying: nothing wrong with the screen).

import type { Thumb } from "./thumbs.ts";

/** A card's error note: what to do, then the raw detail, which is kept but does not lead. */
export interface ThumbNote {
  lead: string;
  detail: string;
}

export function thumbNote(thumb: Extract<Thumb, { error: string }>): ThumbNote {
  const detail = thumb.error;
  if (thumb.call === undefined) {
    return { lead: "This screen could not be drawn. Open it to see its lint findings.", detail };
  }
  if (thumb.call.retrying) {
    return { lead: "The drawing stopped before it finished. Starboard is trying again.", detail };
  }
  return {
    lead:
      "The drawing failed and Starboard has stopped trying. Scroll this card out of view and back, or reopen the project. " +
      "If it keeps happening, that is a Starboard bug worth reporting.",
    detail,
  };
}
