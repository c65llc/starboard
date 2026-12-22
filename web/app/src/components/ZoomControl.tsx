// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { wireframeZoom } from "../zoom.ts";

const SCALES = [0.5, 0.75, 1, 1.25, 1.5, 2];

/** ZoomControl chooses how large the wireframe is drawn: fitted to the window, or a share of its own size. */
export function ZoomControl() {
  const zoom = wireframeZoom.value;
  return (
      <label class="zoom-control">
        <span class="visually-hidden">Canvas zoom</span>
        <select
          value={zoom ?? "fit"}
          onChange={(event) => {
            const value = event.currentTarget.value;
            wireframeZoom.value = value === "fit" ? undefined : Number(value);
          }}
        >
          <option value="fit">Fit</option>
          {SCALES.map((scale) => (
            <option key={scale} value={scale}>
              {scale * 100}%
            </option>
          ))}
        </select>
      </label>
  );
}
