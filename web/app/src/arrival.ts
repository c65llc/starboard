// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Where opening a project lands. A link followed here with no project open,
// such as the ones in Gantry's rulings, names what it wants to show; the
// project that is opened next shows it.

import type { Model } from "@c65llc/starboard-core";

import type { Route } from "./router.ts";

/** recordOf is what route names, in words, or null when it names nothing in particular. */
export function recordOf(route: Route): string | null {
  if ((route.name === "screens" || route.name === "play" || route.name === "map") && route.screen) return `the screen ${route.screen}`;
  if (route.name === "flowEdit" || route.name === "flowWalk") return `the flow ${route.flow}`;
  if (route.name === "widgets") return `the widget ${route.widget}`;
  return null;
}

/** has reports whether model holds what route names. */
function has(route: Route, model: Model): boolean {
  if ((route.name === "screens" || route.name === "play" || route.name === "map") && route.screen) return model.screens.some((s) => s.id === route.screen);
  if (route.name === "flowEdit" || route.name === "flowWalk") return model.flows.some((f) => f.id === route.flow);
  if (route.name === "widgets") return model.widgets.some((w) => w.id === route.widget);
  return true;
}

/**
 * arrivalFor is where a project with model opens for a link to wanted, and
 * what to say when it has no such record: the gallery, then. A project that
 * cannot be read keeps the link, whose view says what is wrong.
 */
export function arrivalFor(wanted: Route, model: Model | null): { to: Route; notice?: string } {
  if (wanted.name === "open" || wanted.name === "notFound") return { to: { name: "gallery" } };
  if (model && !has(wanted, model)) return { to: { name: "gallery" }, notice: `This project does not have ${recordOf(wanted)}, so this is its gallery.` };
  return { to: wanted };
}
