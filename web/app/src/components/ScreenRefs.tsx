// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// What a screen connects to: the files that implement it on each
// platform, the flows it appears in, the screens it navigates to, and the
// Gantry rulings that cite it.

import { Fragment } from "preact";
import type { Flow, Ruling, Screen } from "@c65llc/starboard-core";

import { demoIn } from "../demo.ts";
import { hrefFor } from "../router.ts";
import { flowsUsing, navigatesTo } from "../screens/logic.ts";
import { regionsIn } from "../screens/properties.ts";
import { hasSuiteRecord, jumpToSuiteRecord } from "../shell-adapter.ts";
import { app } from "../store.ts";

/** PathText lets a path wrap after each / and before each ., so a file name stays whole on its line. */
export function PathText({ path }: { path: string }) {
  const parts = path.split(/(?<=\/)|(?=\.)/);
  return <>{parts.map((part, i) => <Fragment key={i}>{i > 0 ? <wbr /> : null}{part}</Fragment>)}</>;
}

/** hrefInGantry is ruling id's page in Gantry on the web, in the demo open here if one is. */
function hrefInGantry(id: string): string {
  const demo = demoIn(app.host.value);
  return `https://gantry.uijig.com/app/${demo ? `?demo=${encodeURIComponent(demo)}` : ""}#/ruling/${encodeURIComponent(id)}`;
}

/** RulingName is a ruling's noun, as a way to it in Gantry where there is one. */
function RulingName({ ruling }: { ruling: Ruling }) {
  if (hasSuiteRecord("gantry", "ruling", ruling.id)) {
    return (
      <button type="button" class="button button--small" aria-label={`Open the ruling ${ruling.noun} in Gantry`} onClick={() => {
        jumpToSuiteRecord("gantry", "ruling", ruling.id);
      }}>{ruling.noun}</button>
    );
  }
  // The desktop window and an editor's panel have no Gantry on the web beside them that holds this project.
  const kind = app.host.value?.kind;
  if (kind === "tauri" || kind === "vscode") return <>{ruling.noun}</>;
  return (
    <a href={hrefInGantry(ruling.id)} target="_blank" rel="noopener noreferrer">
      {ruling.noun}<span class="visually-hidden"> (open in Gantry, in a new tab)</span>
    </a>
  );
}

export function ScreenRefs({ screen, flows, rulings = [] }: { screen: Screen; flows: Flow[]; rulings?: Ruling[] | undefined }) {
  const files = Object.entries(screen.files).flatMap(([platform, paths]) => paths.map((p) => ({ platform, path: p })));
  const used = flowsUsing(flows, screen.id);
  const to = navigatesTo(screen);
  const here = new Set([screen.layout, ...Object.values(screen.layouts)].flatMap((layout) => regionsIn(layout).map((region) => region.name)));
  const ruled = rulings.flatMap((ruling) => {
    const cited = ruling.cites.find((cite) => cite.screen === screen.id);
    return cited ? [{ ruling, regions: cited.regions }] : [];
  });
  return (
    <section class="refs" aria-label="References">
      <h2 class="refs__title">Implemented in</h2>
      {files.length === 0 ? (
        <p class="refs__none">No files listed in screens.yaml.</p>
      ) : (
        <ul class="refs__list">
          {files.map((f) => (
            <li key={`${f.platform}:${f.path}`} class="mono">
              {f.platform} · <PathText path={f.path} />
            </li>
          ))}
        </ul>
      )}
      <h2 class="refs__title">Used in flows</h2>
      {used.length === 0 ? (
        <p class="refs__none">No flow uses this screen.</p>
      ) : (
        <ul class="refs__list">
          {used.map((f) => (
            <li key={f.id}>
              <a href={hrefFor({ name: "flowEdit", flow: f.id })}>{f.title || f.id}</a>
            </li>
          ))}
        </ul>
      )}
      <h2 class="refs__title">Navigates to</h2>
      {to.length === 0 ? (
        <p class="refs__none">Nowhere yet. Choose a region and set Navigates to.</p>
      ) : (
        <ul class="refs__list">
          {to.map((id) => (
            <li key={id}>
              <a class="mono" href={hrefFor({ name: "screens", screen: id })}>
                {id}
              </a>
            </li>
          ))}
        </ul>
      )}
      {ruled.length > 0 ? (
        <>
          <h2 class="refs__title">Rulings that cite it</h2>
          <ul class="refs__list">
            {ruled.map(({ ruling, regions }) => (
              <li key={ruling.id}>
                <RulingName ruling={ruling} /> · {ruling.status}
                {regions.length > 0 ? <span class="refs__none"> · {regions.join(", ")}</span> : null}
                {regions.filter((name) => !here.has(name)).map((name) => (
                  <p key={name} class="field__problem">This screen has no region {name} now. Change the ruling in Gantry.</p>
                ))}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}
