// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// What a refused edit says to the person who made it. Core's messages name
// the place in screens.yaml ("schema-invalid at screens.trip.timeline
// .layout[0].on[0].to: ..."), which means nothing beside the control that
// was just used, so only the field's own name is kept.

/** plainProblem is message without rule IDs and file paths: each path is cut to the field it ends in. */
export function plainProblem(message: string): string {
  return message
    // The batch a refused edit was in is ours, not something its maker did.
    .replace(/^edit: (?:op \d+ \(\w+\): )?(?:invalid edit: )?/, "")
    .replace(/(^|; )[a-z]+(?:-[a-z]+)* at \S+: /g, "$1")
    .replace(/\b(?:screens|widgets)\.[\w.[\]-]*[\w\]]/g, (path) => path.replace(/(?:\[\d+\])+$/, "").replace(/^.*[.\]]/, ""))
    .trim();
}
