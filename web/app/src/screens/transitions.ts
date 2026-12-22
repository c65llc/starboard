// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import type { Files } from "@c65llc/starboard-core";
import { useEffect, useState } from "preact/hooks";

import { getCore } from "../core.ts";

const NONE: readonly string[] = [];

/** useTransitions is the names of the linked design system's transition tokens, sorted; none until they are read, or when there are none. */
export function useTransitions(files: Files | null): readonly string[] {
  const [names, setNames] = useState(NONE);
  useEffect(() => {
    let isCurrent = true;
    if (files) {
      // A design system that cannot be read offers nothing here; lint says why.
      getCore().playMotion(files).then(
        (motion) => { if (isCurrent) setNames(Object.keys(motion.transitions).sort()); },
        () => { if (isCurrent) setNames(NONE); },
      );
    }
    return () => { isCurrent = false; };
  }, [files]);
  return names;
}
