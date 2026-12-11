// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The canvas project linked to the design package's test contract, with
// widgets for the library specs: a toolbar linked to tokens the contract
// declared for it (the Airframe round trip: airframe widget declare,
// airframe build, starboard widget link), a price card the contract
// declared tokens for that is not linked yet, a search bar of the
// project's own, and a token set (chip) with no widget in screens.yaml.

import { REGISTRY } from "../helpers.ts";
import type { Files } from "../helpers.ts";
import { contractIn, designedProject } from "./designed.ts";

const WIDGETS = `widgets:
  price-card:
    title: Price card
    purpose: A plan's name, its price and the button to choose it.
    layout:
      - region: card
        kind: section
        children:
          - {region: name, kind: header, label: Plan name}
          - {region: price, kind: text, label: Price / month}
          - {region: choose, kind: primary-action, label: Choose plan}
  search-bar:
    title: Search bar
    purpose: A field and its button, for finding things.
    layout:
      - region: bar
        kind: row
        children:
          - {region: query, kind: field, label: Search}
          - {region: go, kind: action, label: Go}
  toolbar:
    title: Toolbar
    purpose: The window's one toolbar, in the design system's tokens.
    tokens: toolbar
    layout:
      - region: bar
        kind: bar
        style: {surface: toolbar-bar-surface}
        children:
          - {region: title, kind: header, label: Title}
          - {region: done, kind: action, label: Done}
`;

/** The color token every declared widget token copies, from the contract. */
const declared = (widget: string) => ({
  type: "color",
  tier: "semantic",
  value: { colorSpace: "oklch", components: [0.96, 0, 0] },
  modes: { "appearance:dark": { colorSpace: "oklch", components: [0.25, 0, 0] } },
  widget,
});

/** widgetsProject is designedProject() with WIDGETS in screens.yaml and their tokens in the contract. */
export function widgetsProject(): Files {
  const files = designedProject();
  files[REGISTRY] = `${files[REGISTRY] ?? ""}${WIDGETS}`;
  const path = contractIn();
  const contract = JSON.parse(files[path] ?? "{}") as { tokens: Record<string, unknown> };
  contract.tokens["toolbar-bar-surface"] = declared("toolbar");
  contract.tokens["price-card-card-surface"] = declared("price-card");
  contract.tokens["chip-surface"] = declared("chip");
  files[path] = `${JSON.stringify(contract, null, 2)}\n`;
  return files;
}
