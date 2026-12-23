// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The screens' wireframes, small, for the flow editor's cards and its list
// of screens: the gallery's thumbnails (gallery/thumbs.ts), drawn by core
// once each and kept until the screen, the config or the theme changes.

import { useLayoutEffect, useMemo } from "preact/hooks";
import type { Files, Model } from "@c65llc/starboard-core";

import { getCore } from "../core.ts";
import { configHash, createThumbs, thumbKey } from "../gallery/thumbs.ts";
import type { Thumbs } from "../gallery/thumbs.ts";
import { CONFIG_FILE } from "../host/host.ts";
import { wireframeTheme } from "../state/theme.ts";

/** The most screens drawn without being on the canvas: past it a project is large, and the list shows those it has. */
const MAX_LISTED = 80;

let cache: Thumbs | undefined;
const thumbs = (): Thumbs => (cache ??= createThumbs(getCore()));

/**
 * useThumbs answers with the image URL of a screen's wireframe, or undefined
 * until it is drawn (or when it cannot be). first are the screens to draw
 * before the others.
 */
export function useThumbs(model: Model | null, files: Files, first: readonly string[]): (screen: string) => string | undefined {
  const config = files[CONFIG_FILE] ?? "";
  const design = model?.design?.hash;
  const themeKey = wireframeTheme.key.value;
  const screens = model?.screens;
  const wanted = useMemo(() => {
    const hash = configHash(config);
    const theme = wireframeTheme.theme.peek();
    return new Map((screens ?? []).flatMap((s) => (s.formFactors[0] ? [[s.id, { key: thumbKey(s, hash, s.formFactors[0], theme, design), formFactor: s.formFactors[0] }] as const] : [])));
    // themeKey stands for the theme: it changes when, and only when, the theme does.
  }, [screens, config, themeKey, design]);
  useLayoutEffect(() => {
    thumbs().sync(files, new Set([...wanted.values()].map((w) => w.key)), wireframeTheme.theme.peek());
    for (const screen of new Set([...first, ...[...wanted.keys()].slice(0, MAX_LISTED)])) {
      const w = wanted.get(screen);
      if (w) thumbs().want(w.key, screen, w.formFactor);
    }
  }, [files, wanted, first.join("\n")]);
  void thumbs().version.value;
  return (screen) => {
    const svg = thumbs().get(wanted.get(screen)?.key ?? "")?.svg;
    return svg === undefined ? undefined : imageOf(svg);
  };
}

const images = new Map<string, string>();
/** imageOf is svg as an image URL, kept as many times as it is asked for: encoding it again on every render would hold the page up. */
function imageOf(svg: string): string {
  let url = images.get(svg);
  if (url === undefined) {
    if (images.size > 500) images.clear();
    url = `data:image/svg+xml,${encodeURIComponent(svg)}`;
    images.set(svg, url);
  }
  return url;
}
