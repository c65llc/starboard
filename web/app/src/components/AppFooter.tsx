// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The footer: where the docs and the source are, and what Starboard does
// not do. In the desktop app (externalLinks false) the docs' and the
// source's addresses are text, not links: its one window never leaves the
// app (D16), and it opens no browser, so a link there would only be refused.

const DOCS = "https://starboard.uijig.com";
const SOURCE = "https://github.com/c65llc/starboard";

export function AppFooter({ externalLinks = true }: { externalLinks?: boolean }) {
  return (
    <footer class="app-footer">
      {externalLinks ? (
        <>
          <a href={DOCS}>Docs</a>
          <a href={SOURCE}>Source (AGPL-3.0)</a>
        </>
      ) : (
        <>
          <span>Docs: {DOCS}</span>
          <span>Source (AGPL-3.0): {SOURCE}</span>
        </>
      )}
      <span>No account, no server, no telemetry.</span>
    </footer>
  );
}
