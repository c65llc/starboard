// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// How large the wireframes are drawn in the screen editor, Walk through and
// Play: fitted to the window until a scale is chosen, which then holds in
// all three.

import { signal } from "@preact/signals";

/** The chosen scale, 1 being the form factor's own size; undefined fits. */
export const wireframeZoom = signal<number | undefined>(undefined);

/** The style of a wireframe width by height pixels at the chosen zoom: its scaled width, or its shape for CSS (.fits) to fit. */
export function zoomStyle(width: number, height: number, zoom: number | undefined): Record<string, string | number> {
  return zoom === undefined ? { "--wireframe-aspect": width / height } : { width: width * zoom };
}

/** svgSize is the width and height a wireframe's SVG names, or null when it names none. */
export function svgSize(svg: string): { width: number; height: number } | null {
  const tag = /<svg\b[^>]*>/.exec(svg)?.[0] ?? "";
  const width = Number(/\swidth="([\d.]+)"/.exec(tag)?.[1]);
  const height = Number(/\sheight="([\d.]+)"/.exec(tag)?.[1]);
  return width > 0 && height > 0 ? { width, height } : null;
}
