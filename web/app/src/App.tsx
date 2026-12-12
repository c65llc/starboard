// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The page: the window's chrome (AppShell) around the current route's view,
// and the toasts. Without an open project every route shows the start
// screen (Open). The app map loads as its own chunk (LazyAppMap).

import type { ComponentType } from "preact";
import { useEffect } from "preact/hooks";

import { AppShell } from "./components/AppShell.tsx";
import { Toasts } from "./components/Toasts.tsx";
import { route } from "./router.ts";
import { undoKeysElsewhere } from "./screens/history.ts";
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
 * (desktop.tsx), whose window never leaves the app (D16): the start
 * screen's docs and source show as text, and its Help menu has them.
 */
export function App({ externalLinks = true }: { externalLinks?: boolean }) {
  // Undo and redo outside Screens, for the Project menu's commands (screens/history.ts).
  useEffect(() => {
    document.addEventListener("keydown", undoKeysElsewhere);
    return () => document.removeEventListener("keydown", undoKeysElsewhere);
  }, []);
  const r = route.value;
  const inProject = app.host.value !== null && r.name !== "open";
  const View = inProject ? views[r.name as Exclude<RouteName, "open">] : undefined;
  return (
    <>
      <AppShell inProject={inProject} externalLinks={externalLinks}>
        {View ? <View route={r} /> : <Open externalLinks={externalLinks} />}
      </AppShell>
      <Toasts />
    </>
  );
}
