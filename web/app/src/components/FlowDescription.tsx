// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The flow's description, in SprigEdit (src/flows/sprig.ts, loaded on
// first use): Markdown edited as it reads. If it cannot load, the
// description is a plain text field, so it can always be edited.

import { useEffect, useRef, useState } from "preact/hooks";
import type { Screen } from "@c65llc/starboard-core";

import { refOptions } from "../flows/refs.ts";
import type { RefSyntax } from "../flows/refs.ts";
import type { FlowSession } from "../flows/session.ts";
import type { DescriptionEditor } from "../flows/sprig.ts";

interface Props {
  session: FlowSession;
  /** The description as last drawn; the session may already hold a newer one. */
  value: string;
  screens: ReadonlyMap<string, Screen>;
  syntax: RefSyntax;
}

export function FlowDescription(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<DescriptionEditor | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const { session, value, syntax } = props;
  const change = (text: string) => session.change({ description: text }, "idle");

  useEffect(() => {
    let live = true;
    import("../flows/sprig.ts")
      .then(async (sprig) => {
        if (!live || !host.current) return;
        const mounted = await sprig.mount(host.current, {
          text: latest.current.value,
          label: "Description",
          placeholder: "What this flow is for. Type @ to name a screen.",
          syntax,
          complete: (typed) => refOptions(latest.current.screens.values(), typed),
          onChange: (text) => latest.current.session.change({ description: text }, "idle"),
        });
        if (!live) return mounted.destroy();
        editor.current = mounted;
        // What the file said while the editor loaded.
        mounted.set(latest.current.session.sections.peek().description ?? latest.current.value);
      })
      .catch((err: unknown) => live && setFailed(err instanceof Error ? err.message : String(err)));
    return () => {
      live = false;
      editor.current?.destroy();
      editor.current = null;
    };
  }, [syntax]);

  // Drawn after a keystroke, value can be older than what is typed since; the session's draft never is.
  useEffect(() => editor.current?.set(session.sections.peek().description ?? value), [session, value]);

  return (
    <section class="flow-description" aria-labelledby="flow-description-title">
      <div class="flow-section__head">
        <h2 id="flow-description-title">Description</h2>
      </div>
      {failed === null ? (
        <div class="flow-description__editor" ref={host} />
      ) : (
        <>
          <p class="field__hint">The formatted editor could not load ({failed}), so this is the description as Markdown.</p>
          <textarea aria-labelledby="flow-description-title" rows={4} value={value} onInput={(e) => change(e.currentTarget.value)} />
        </>
      )}
    </section>
  );
}
