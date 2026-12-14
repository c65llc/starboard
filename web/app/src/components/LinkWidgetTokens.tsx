// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { useEffect, useRef, useState } from "preact/hooks";
import { projectCommand } from "../screens/history.ts";
import { app } from "../store.ts";

/** Link the selected definition with the app's existing save, error and undo behavior. */
export function LinkWidgetTokens({ widget }: { widget: string }) {
  const project = app.reads.value;
  const request = useRef(0);
  const pending = useRef(false);
  const [isLinking, setLinking] = useState(false);
  useEffect(() => {
    request.current++;
    pending.current = false;
    setLinking(false);
    return () => { request.current++; };
  }, [project, widget]);

  const link = async () => {
    if (pending.current) return;
    pending.current = true;
    const sequence = ++request.current;
    setLinking(true);
    try {
      await projectCommand(change => app.applyLinkWidget(widget, change), "linked");
    } finally {
      if (request.current === sequence) {
        pending.current = false;
        setLinking(false);
      }
    }
  };
  return <button type="button" class="button button--small" disabled={isLinking} onClick={() => void link()}>{isLinking ? "Linking…" : "Link to Tokens"}</button>;
}
