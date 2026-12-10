// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The shell: header, the current route's view, footer and toasts. Without
// an open project every route shows Open. The app map loads as its own
// chunk (LazyAppMap).

import type { ComponentType } from "preact";

import { AgentPanel } from "./components/AgentPanel.tsx";
import { AppFooter } from "./components/AppFooter.tsx";
import { OpenHeader, ProjectHeader } from "./components/AppHeader.tsx";
import { Toasts } from "./components/Toasts.tsx";
import { route } from "./router.ts";
import type { Route, RouteName } from "./router.ts";
import { app } from "./store.ts";
import { FlowEdit } from "./views/FlowEdit.tsx";
import { Flows } from "./views/Flows.tsx";
import { FlowWalk } from "./views/FlowWalk.tsx";
import { Gallery } from "./views/Gallery.tsx";
import { LazyAppMap } from "./views/LazyAppMap.tsx";
import { NotFound } from "./views/NotFound.tsx";
import { Open } from "./views/Open.tsx";
import { Screens } from "./views/Screens.tsx";

/** The view for each route inside a project. */
const views: Record<Exclude<RouteName, "open">, ComponentType<{ route: Route }>> = {
  gallery: Gallery,
  screens: Screens,
  flows: Flows,
  flowEdit: FlowEdit,
  flowWalk: FlowWalk,
  map: LazyAppMap,
  notFound: NotFound,
};

/**
 * App is the whole page. externalLinks is false in the desktop app
 * (desktop.tsx), whose footer shows the docs' and source's addresses as
 * text: its window never leaves the app (D16).
 */
export function App({ externalLinks = true }: { externalLinks?: boolean }) {
  const r = route.value;
  const inProject = app.host.value !== null && r.name !== "open";
  const View = inProject ? views[r.name as Exclude<RouteName, "open">] : undefined;
  return (
    <>
      <a class="skip-link" href="#main">
        Skip to content
      </a>
      {View ? <ProjectHeader /> : <OpenHeader />}
      {View ? <View route={r} /> : <Open />}
      {View ? <AgentPanel /> : null}
      <AppFooter externalLinks={externalLinks} />
      <Toasts />
    </>
  );
}
