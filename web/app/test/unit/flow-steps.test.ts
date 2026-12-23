// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { describe, expect, it } from "vitest";

import { isEmptyStep, nextStep, stepsFromPath, unvisited, visitAll, whereOf, withWhere } from "../../src/flows/steps.ts";
import { byId, path, screen, written } from "./flow-fixture.ts";
import { syntax } from "./ref-pattern.ts";

const screens = byId(screen("app.home", "Home", { join: "app.join" }), screen("app.join", "Join", { done: "app.trip" }), screen("app.trip", "Trip"));
const join = path(["@app.home", "#join -> @app.join"], ["@app.join", "#done -> @app.trip", '-> "No such code" when "the code is wrong"'], ["@app.trip"], ['"No such code"', "-> @app.join"]);
const at = (screenId: string, region = "", state = "") => ({ screen: screenId, region, state });

describe("where a step happens", () => {
  it("is its first reference", () => {
    expect(whereOf("Tap @app.home#join, which opens @app.join.", syntax)).toMatchObject(at("app.home", "join"));
    expect(whereOf("Wait.", syntax)).toBeUndefined();
  });

  it("changes that reference and no other word", () => {
    expect(withWhere("Tap @app.home#join, then see @app.trip.", at("app.join", "done", "empty"), syntax)).toBe("Tap @app.join#done~empty, then see @app.trip.");
  });

  it("is the region named later on the first screen, as core reads it", () => {
    const text = "On @app.home~empty, tap @app.home#join, then @app.home#more.";
    expect(whereOf(text, syntax)).toEqual(at("app.home", "join", "empty"));
    expect(whereOf("On @app.home, tap @app.home#join~empty.", syntax)).toEqual(at("app.home", "join", "empty"));
    expect(whereOf("From @app.home to @app.join#done.", syntax)).toEqual(at("app.home"));
    expect(withWhere(text, at("app.home", "leave", "full"), syntax)).toBe("On @app.home~full, tap @app.home#leave, then @app.home#more.");
    expect(withWhere(text, at("app.home"), syntax)).toBe("On @app.home, tap @app.home, then @app.home.");
    expect(withWhere(text, at("app.join", "done"), syntax)).toBe("On @app.join, tap @app.join#done, then @app.home#more.");
    expect(withWhere("On @app.home, tap @app.home#join.", at("app.home", "join", "empty"), syntax)).toBe("On @app.home, tap @app.home#join~empty.");
  });

  it("is what was chosen, whatever else the sentence names", () => {
    for (const text of ["Tap @app.home#join, then see @app.join#done.", "On @app.home, by @app.join#done, tap @app.home#join~empty.", "See @app.home~empty."]) {
      for (const where of [at("app.home"), at("app.home", "", "full"), at("app.join"), at("app.join", "leave", "full"), at("app.home", "leave")]) {
        expect(whereOf(withWhere(text, where, syntax), syntax)).toEqual(where);
      }
    }
  });

  it("is added to a sentence that names no screen, and starts an empty one", () => {
    expect(withWhere("Wait for it.", at("app.home"), syntax)).toBe("Wait for it (@app.home).");
    expect(withWhere("Wait", at("app.home"), syntax)).toBe("Wait (@app.home)");
    expect(withWhere("", at("app.home"), syntax)).toBe("Look at @app.home.");
    expect(withWhere(" ", at("app.home", "join"), syntax)).toBe("Choose @app.home#join.");
  });

  it("knows a step with no words", () => expect([" ", "a"].map((text) => isEmptyStep({ text, branches: [], code: "" }))).toEqual([true, false]));
});

describe("steps and the path", () => {
  it("writes the main line as steps, and the other ways as what happens otherwise", () => {
    expect(stepsFromPath(join, "app.home")).toEqual([
      { text: "Choose @app.home#join, which opens @app.join.", branches: [], code: "" },
      { text: "Choose @app.join#done, which opens @app.trip.", branches: ['If the code is wrong, it goes to "No such code".'], code: "" },
      { text: "Look at @app.trip.", branches: [], code: "" },
    ]);
  });

  it("starts at the first place without an entry, says a moment in its own words, and ends on a loop", () => {
    expect(stepsFromPath(path(['"Mail arrives"', "-> @app.home"], ["@app.home", "-> @app.home"]), "").map((s) => s.text)).toEqual(['From "Mail arrives", which opens @app.home.', "Look at @app.home."]);
    expect(stepsFromPath(path(), "")).toEqual([]);
  });

  it("suggests the next step where the last one leads", () => {
    const next = (text: string) => nextStep([{ text, branches: [], code: "" }], join, "app.home", screens, syntax).text;
    expect(next("Tap @app.home#join.")).toBe("Look at @app.join.");
    expect(next("See @app.home, then @app.trip.")).toBe("Look at @app.trip.");
    expect(next("On @app.home, tap @app.home#join.")).toBe("Look at @app.join.");
    expect(next("Wait.")).toBe("Look at @app.home.");
    expect(nextStep([], join, "gone", screens, syntax).text).toBe("");
  });

  it("finds the registered screens the text names that the path does not visit, and adds them from the one before", () => {
    const short = path(["@app.home", "#join -> @app.join"], ["@app.join"]);
    const missing = unvisited(["Tap @app.home#join.", "Tap @app.join#done to see @app.trip.", "See @app.trip and @app.gone."], short, screens, syntax);
    expect(missing).toEqual([{ screen: "app.trip", from: "app.join" }]);
    expect(written(visitAll(short, missing, screens))).toEqual([["@app.home", "#join -> @app.join"], ["@app.join", "#done -> @app.trip"], ["@app.trip"]]);
    expect(written(visitAll(path(), [{ screen: "app.trip", from: undefined }], screens))).toEqual([["@app.trip"]]);
  });
});
