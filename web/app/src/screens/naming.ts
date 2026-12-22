// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// IDs made from names, so that a new screen, widget or flow is named first
// and its ID follows until it is typed over.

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
