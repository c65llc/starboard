// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// IDs made from names, so that a new screen, widget or flow is named first
// and its ID follows until it is typed over; a name made from an ID, for a
// screen created where it is first linked; and the IDs one mistyped may mean.

/** idFrom is name as an ID: lower-case words joined with hyphens, or "" when nothing in it can be one. */
export function idFrom(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^[-0-9]+|-+$/g, "");
}

/** screenIdFrom is a screen's ID from its area and title: "Trip details" in trips is trips.trip-details. */
export function screenIdFrom(area: string, title: string): string {
  const name = idFrom(title);
  const prefix = idFrom(area);
  return name && prefix ? `${prefix}.${name}` : name;
}

/** titleFrom is a title for a screen known only by its ID: trip.new-stop is "New stop". */
export function titleFrom(id: string): string {
  const words = id.slice(id.lastIndexOf(".") + 1).replace(/-/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** edits is how many letters must be added, dropped or changed to make b from a. */
function edits(a: string, b: string): number {
  let above = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (const [i, letter] of [...a].entries()) {
    let left = i + 1;
    const row = [left];
    for (let j = 0; j < b.length; j++) {
      left = Math.min((above[j + 1] ?? 0) + 1, left + 1, (above[j] ?? 0) + (letter === b[j] ? 0 : 1));
      row.push(left);
    }
    above = row;
  }
  return above.at(-1) ?? 0;
}

/** closeIds is up to three of ids that typed may have meant: those it is part of, or a few letters from, the nearest first. */
export function closeIds(typed: string, ids: readonly string[]): string[] {
  const want = typed.trim().toLowerCase();
  if (want === "") return [];
  return ids
    .map((id) => ({ id, far: id.includes(want) ? 0 : edits(want, id) }))
    .filter(({ far }) => far <= Math.max(2, Math.floor(want.length / 4)))
    .sort((a, b) => a.far - b.far || (a.id < b.id ? -1 : 1))
    .slice(0, 3)
    .map(({ id }) => id);
}
