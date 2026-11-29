// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// A screen's status by platform, and its presentation, as small chips: the
// Screens view's header and the gallery's cards. The chips are spaced by
// text as well as by layout, so a name read from them (a gallery card's)
// says each one apart.

import { Fragment } from "preact";
import type { Screen } from "@c65llc/starboard-core";

/** statusChips is each chip's text: one status every platform shares said once, else each platform's. */
export function statusChips(screen: Screen): string[] {
  const entries = Object.entries(screen.status);
  const statuses = [...new Set(entries.map(([, st]) => st))];
  return statuses.length === 1 ? statuses : entries.map(([platform, st]) => `${platform}: ${st}`);
}

export function StatusPills({ screen }: { screen: Screen }) {
  return (
    <>
      {statusChips(screen).map((c) => (
        <Fragment key={c}>
          <span class={`chip chip--${c.endsWith("proposed") ? "proposed" : "shipped"}`}>{c}</span>{" "}
        </Fragment>
      ))}
      <span class="chip">{screen.presentation}</span>
    </>
  );
}
