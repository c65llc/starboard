// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { useEffect, useRef, useState } from "preact/hooks";
import { starboardCommands } from "../shell-adapter.ts";

/** The editor embed's File menu, backed by the app's current export command. */
export function EmbedFileMenu() {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const item = useRef<HTMLButtonElement>(null);
  const command = starboardCommands().find(candidate => candidate.id === "export-wireframe-svg");
  useEffect(() => {
    if (!open) return;
    item.current?.focus();
    const outside = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  return (
    <div ref={root} class="project-menu" onKeyDown={event => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        button.current?.focus();
      } else if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
        event.preventDefault();
        setOpen(true);
        item.current?.focus();
      } else if (event.key === "Tab") setOpen(false);
    }}>
      <button ref={button} type="button" class="button button--small" aria-haspopup="menu" aria-expanded={open}
        aria-controls={open ? "editor-file-menu" : undefined} disabled={!command} onClick={() => setOpen(!open)}>File</button>
      {open && command ? (
        <div id="editor-file-menu" class="menu" role="menu" aria-label="File">
          <button ref={item} type="button" class="menu__item" role="menuitem" tabIndex={-1}
            disabled={command.enabled === false} onClick={() => {
              if (command.enabled === false) return;
              setOpen(false);
              command.run();
            }}>{command.label}</button>
        </div>
      ) : null}
    </div>
  );
}
