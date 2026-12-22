// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { describe, expect, it } from "vitest";

import { idFrom, screenIdFrom } from "../../src/screens/naming.ts";
import { plainProblem } from "../../src/screens/plain-problem.ts";
import { actionWords, triggerWords } from "../../src/screens/words.ts";
import { svgSize, zoomStyle } from "../../src/zoom.ts";

describe("an ID made from a name", () => {
  it.each([
    ["Water every plant", "water-every-plant"],
    ["Café — crème", "cafe-creme"],
    ["Don't stop", "dont-stop"],
    ["2 plants", "plants"],
    ["  ", ""],
    ["植物", ""],
  ])("%j is %j", (name, id) => expect(idFrom(name)).toBe(id));

  it("puts a screen in its area, and is empty until the title gives it a name", () => {
    expect(screenIdFrom("trips", "Trip details")).toBe("trips.trip-details");
    expect(screenIdFrom("trips", "")).toBe("");
    expect(screenIdFrom("", "Trip details")).toBe("trip-details");
  });
});

describe("a refused edit in plain words", () => {
  it("drops the rule and the path, and keeps the field's name", () => {
    expect(plainProblem("schema-invalid at screens.trip.timeline.layout[0].on[0].to: is required")).toBe("is required");
    expect(plainProblem("screens.trip.timeline.layout[0].kind must be a string")).toBe("kind must be a string");
    expect(plainProblem('edit: op 0 (addWidget): invalid edit: a widget ID is lowercase letters, not "Plant card"')).toBe('a widget ID is lowercase letters, not "Plant card"');
    expect(plainProblem("Nothing to say about it")).toBe("Nothing to say about it");
  });
});

describe("interactions in words", () => {
  it.each([
    ["tap", "Tap"],
    ["swipe-left", "Swipe left"],
    ["key:cmd+k", "Press Cmd+K"],
    ["key:escape", "Press Escape"],
    ["after:500ms", "After 500 ms"],
    ["after:1s", "After 1 second"],
    ["after:4s", "After 4 seconds"],
    ["after:motion.breath", "After the breath duration"],
    ["after:motion.duration-breath", "After the breath duration"],
    ["two-finger-tap", "Two finger tap"],
  ])("%s is %s", (trigger, words) => expect(triggerWords(trigger)).toBe(words));

  it("says what an action does, and names one it does not know", () => {
    expect(actionWords("navigate")).toBe("Go to a screen");
    expect(actionWords("play-sound")).toBe("Play sound");
  });
});

describe("a wireframe's size", () => {
  it("is its shape when fitted, and a share of its width at a chosen zoom", () => {
    expect(zoomStyle(400, 200, undefined)).toEqual({ "--wireframe-aspect": 2 });
    expect(zoomStyle(400, 200, 1.5)).toEqual({ width: 600 });
  });

  it("is read from the drawing, or null when it names none", () => {
    expect(svgSize('<svg xmlns="x" width="390" height="844.5"><rect width="1" height="1"/></svg>')).toEqual({ width: 390, height: 844.5 });
    expect(svgSize('<svg viewBox="0 0 1 1"><rect width="1" height="1"/></svg>')).toBeNull();
    expect(svgSize("")).toBeNull();
  });
});
