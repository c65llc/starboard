// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The gallery's thumbnail cache and batch queue (Review Focus 4), on a fake
// core: wants are drawn a batch of at most THUMB_BATCH per frame, each key
// once; a key is the screen's own entry less its line numbers, a hash of the
// config's text and the form factor, so a changed screen redraws alone and a
// changed config redraws all.

import type { Files, RenderReq, RenderResult, Screen } from "@c65llc/starboard-core";
import { describe, expect, it } from "vitest";

import { thumbNote } from "../../src/gallery/notes.ts";
import type { Thumb } from "../../src/gallery/thumbs.ts";
import { configHash, createThumbs, RETRY_DELAYS, THUMB_BATCH, thumbKey } from "../../src/gallery/thumbs.ts";

function screen(id: string, title = id): Screen {
  return {
    id,
    title,
    area: "a",
    purpose: "",
    presentation: "push",
    status: { ios: "shipped" },
    platforms: ["ios"],
    formFactors: ["phone"],
    states: [],
    layout: [],
    layouts: {},
    edges: [],
    files: {},
    line: 1,
  };
}

/** A fake core that draws every request, records each call, and fails the screens in broken. */
function fakeCore(broken: string[] = []) {
  const calls: RenderReq[][] = [];
  const core = {
    renderMany(_files: Files, reqs: RenderReq[]): Promise<RenderResult[]> {
      calls.push(reqs);
      return Promise.resolve(
        reqs.map((r) =>
          broken.includes(r.screen)
            ? { ...r, svg: "", error: `cannot draw ${r.screen}` }
            : { ...r, svg: `<svg>${r.screen}</svg>`, error: "" },
        ),
      );
    },
  };
  return { core, calls };
}

/** frames is a requestAnimationFrame the test runs by hand. */
function frames() {
  const queue: (() => void)[] = [];
  return {
    schedule: (fn: () => void) => void queue.push(fn),
    /** run runs every frame asked for, and what they asked for after, until none is left. */
    async run(): Promise<number> {
      let n = 0;
      for (let i = 0; i < 100; i++) {
        await new Promise((r) => setTimeout(r, 0));
        const fn = queue.shift();
        if (!fn) return n;
        fn();
        n++;
      }
      return n;
    },
  };
}

const CONFIG = "version: 1\n";

describe("createThumbs", () => {
  it("draws 30 wants in three renderMany calls of at most THUMB_BATCH, one a frame", async () => {
    expect(THUMB_BATCH).toBe(12);
    const { core, calls } = fakeCore();
    const f = frames();
    const thumbs = createThumbs(core, { schedule: f.schedule });
    thumbs.sync({ "starboard.yaml": CONFIG }, null);
    const screens = Array.from({ length: 30 }, (_, i) => screen(`a.s${i}`));
    for (const s of screens) thumbs.want(thumbKey(s, CONFIG, "phone"), s.id, "phone");
    await f.run();
    expect(calls.map((c) => c.length)).toEqual([12, 12, 6]);
    expect(calls.flat().map((r) => r.screen)).toEqual(screens.map((s) => s.id));
    for (const s of screens) expect(thumbs.get(thumbKey(s, CONFIG, "phone"))).toEqual({ svg: `<svg>${s.id}</svg>` });
  });

  it("draws a key wanted twice once, before and after it lands", async () => {
    const { core, calls } = fakeCore();
    const f = frames();
    const thumbs = createThumbs(core, { schedule: f.schedule });
    thumbs.sync({}, null);
    const s = screen("a.one");
    const key = thumbKey(s, CONFIG, "phone");
    thumbs.want(key, s.id, "phone");
    thumbs.want(key, s.id, "phone");
    await f.run();
    thumbs.want(key, s.id, "phone");
    await f.run();
    expect(calls).toHaveLength(1);
    expect(calls[0]).toHaveLength(1);
  });

  it("caches and returns an error result, and changes its signal when results land", async () => {
    const { core, calls } = fakeCore(["a.bad"]);
    const f = frames();
    const thumbs = createThumbs(core, { schedule: f.schedule });
    thumbs.sync({}, null);
    const bad = screen("a.bad");
    const good = screen("a.good");
    const before = thumbs.version.value;
    thumbs.want(thumbKey(bad, CONFIG, "phone"), bad.id, "phone");
    thumbs.want(thumbKey(good, CONFIG, "phone"), good.id, "phone");
    expect(thumbs.get(thumbKey(bad, CONFIG, "phone"))).toBeUndefined();
    await f.run();
    expect(thumbs.version.value).not.toBe(before);
    expect(thumbs.get(thumbKey(bad, CONFIG, "phone"))).toEqual({ error: "cannot draw a.bad" });
    expect(thumbs.get(thumbKey(good, CONFIG, "phone"))).toEqual({ svg: "<svg>a.good</svg>" });
    thumbs.want(thumbKey(bad, CONFIG, "phone"), bad.id, "phone");
    await f.run();
    expect(calls).toHaveLength(1);
  });

  it("shows a failed call's error on its batch without caching it: the next want, or sync, asks again", async () => {
    let fail = true;
    let calls = 0;
    const core = {
      renderMany(_files: Files, reqs: RenderReq[]): Promise<RenderResult[]> {
        calls++;
        if (fail) return Promise.reject(new Error("the worker restarted"));
        return Promise.resolve(reqs.map((r) => ({ ...r, svg: `<svg>${r.screen}</svg>`, error: "" })));
      },
    };
    const f = frames();
    const thumbs = createThumbs(core, { schedule: f.schedule, delay: () => undefined });
    thumbs.sync({}, null);
    thumbs.want("k1", "a.one", "phone");
    thumbs.want("k2", "a.two", "phone");
    await f.run();
    expect(calls).toBe(1);
    expect(thumbs.get("k1")).toMatchObject({ error: "the worker restarted", call: expect.anything() });
    expect(thumbs.get("k2")).toMatchObject({ error: "the worker restarted", call: expect.anything() });
    fail = false;
    // A want asks for its key again.
    thumbs.want("k1", "a.one", "phone");
    await f.run();
    expect(calls).toBe(2);
    expect(thumbs.get("k1")).toEqual({ svg: "<svg>a.one</svg>" });
    // So does the next sync, for every key still asked for.
    thumbs.sync({}, new Set(["k1", "k2"]));
    await f.run();
    expect(calls).toBe(3);
    expect(thumbs.get("k2")).toEqual({ svg: "<svg>a.two</svg>" });
  });

  /** A core whose calls fail while fail() says so, counting them; and timers the test fires by hand. */
  function flaky(fail: () => boolean) {
    const counts = { calls: 0 };
    const core = {
      renderMany(_files: Files, reqs: RenderReq[]): Promise<RenderResult[]> {
        counts.calls++;
        if (fail()) return Promise.reject(new Error("the worker restarted"));
        return Promise.resolve(reqs.map((r) => ({ ...r, svg: `<svg>${r.screen}</svg>`, error: "" })));
      },
    };
    const timers: { fn: () => void; ms: number }[] = [];
    const delay = (fn: () => void, ms: number) => void timers.push({ fn, ms });
    return { core, counts, timers, delay };
  }

  it("counts only a drawn or core-refused key as settled: a failed key is wanted again without a sync", async () => {
    let failing = true;
    const { core, counts, delay } = flaky(() => failing);
    const f = frames();
    const thumbs = createThumbs(core, { schedule: f.schedule, delay });
    thumbs.sync({}, null);
    thumbs.want("k1", "a.one", "phone");
    expect(thumbs.settled("k1")).toBe(false);
    await f.run();
    expect(thumbs.get("k1")).toMatchObject({ error: "the worker restarted", call: expect.anything() });
    expect(thumbs.settled("k1")).toBe(false);
    failing = false;
    thumbs.want("k1", "a.one", "phone");
    await f.run();
    expect(counts.calls).toBe(2);
    expect(thumbs.settled("k1")).toBe(true);
    expect(thumbs.get("k1")).toEqual({ svg: "<svg>a.one</svg>" });
  });

  it("retries a failed key on its own at most three times, backing off, then stops until the next want", async () => {
    const { core, counts, timers, delay } = flaky(() => true);
    const f = frames();
    const thumbs = createThumbs(core, { schedule: f.schedule, delay });
    thumbs.sync({}, null);
    thumbs.want("k1", "a.one", "phone");
    await f.run();
    expect(counts.calls).toBe(1);
    const waited: number[] = [];
    for (let i = 0; i < 5; i++) {
      const t = timers.shift();
      if (!t) break;
      waited.push(t.ms);
      t.fn();
      await f.run();
    }
    expect(RETRY_DELAYS).toEqual([1_000, 4_000, 16_000]);
    expect(waited).toEqual(RETRY_DELAYS);
    expect(counts.calls).toBe(4);
    expect(timers).toHaveLength(0);
    expect(thumbs.get("k1")).toMatchObject({ error: "the worker restarted", call: expect.anything() });
    // A want starts again, with three retries of its own.
    thumbs.want("k1", "a.one", "phone");
    await f.run();
    expect(counts.calls).toBe(5);
    expect(timers.map((t) => t.ms)).toEqual([1_000]);
  });

  it("lands a timed retry's success, and an old retry's timer for a key wanted since does nothing", async () => {
    let failing = true;
    const { core, counts, timers, delay } = flaky(() => failing);
    const f = frames();
    const thumbs = createThumbs(core, { schedule: f.schedule, delay });
    thumbs.sync({}, null);
    thumbs.want("k1", "a.one", "phone");
    thumbs.want("k2", "a.two", "phone");
    await f.run();
    failing = false;
    // k2 is wanted again and draws before its timer fires.
    thumbs.want("k2", "a.two", "phone");
    await f.run();
    expect(counts.calls).toBe(2);
    expect(thumbs.settled("k2")).toBe(true);
    while (timers.length > 0) {
      timers.shift()?.fn();
      await f.run();
    }
    expect(counts.calls).toBe(3);
    expect(thumbs.get("k1")).toEqual({ svg: "<svg>a.one</svg>" });
    expect(thumbs.settled("k1")).toBe(true);
  });

  it("gives a request core returned no result for an error, so its card is not left waiting", async () => {
    const core = {
      renderMany: (_files: Files, reqs: RenderReq[]) => Promise.resolve(reqs.slice(0, 1).map((r) => ({ ...r, svg: "<svg/>", error: "" }))),
    };
    const f = frames();
    const thumbs = createThumbs(core, { schedule: f.schedule });
    thumbs.sync({}, null);
    thumbs.want("k1", "a.one", "phone");
    thumbs.want("k2", "a.two", "phone");
    await f.run();
    expect(thumbs.get("k1")).toEqual({ svg: "<svg/>" });
    expect(thumbs.get("k2")?.error).toMatch(/a\.two/);
  });

  it("counts each screen it asks core for, when a test has put a counter there", async () => {
    const { core } = fakeCore();
    const f = frames();
    const g = globalThis as { __starboardThumbsAsked?: number };
    g.__starboardThumbsAsked = 0;
    try {
      const thumbs = createThumbs(core, { schedule: f.schedule });
      thumbs.sync({}, null);
      for (let i = 0; i < 5; i++) thumbs.want(`k${i}`, `a.s${i}`, "phone");
      await f.run();
      expect(g.__starboardThumbsAsked).toBe(5);
    } finally {
      delete g.__starboardThumbsAsked;
    }
  });

  it("evicts, when the model changes, every key it is no longer asked for", async () => {
    const { core, calls } = fakeCore();
    const f = frames();
    const thumbs = createThumbs(core, { schedule: f.schedule });
    thumbs.sync({}, null);
    thumbs.want("k1", "a.one", "phone");
    thumbs.want("k2", "a.two", "phone");
    await f.run();
    thumbs.sync({}, new Set(["k2", "k3"]));
    expect(thumbs.get("k1")).toBeUndefined();
    expect(thumbs.get("k2")).toEqual({ svg: "<svg>a.two</svg>" });
    thumbs.want("k1", "a.one", "phone");
    await f.run();
    expect(calls).toHaveLength(2);
  });

  it("drops a result that lands for a key evicted while it was being drawn", async () => {
    let finish: (r: RenderResult[]) => void = () => undefined;
    const core = { renderMany: () => new Promise<RenderResult[]>((r) => (finish = r)) };
    const f = frames();
    const thumbs = createThumbs(core, { schedule: f.schedule });
    thumbs.sync({}, null);
    thumbs.want("old", "a.one", "phone");
    await f.run();
    thumbs.sync({}, new Set(["new"]));
    finish([{ screen: "a.one", formFactor: "phone", svg: "<svg/>", error: "" }]);
    await f.run();
    expect(thumbs.get("old")).toBeUndefined();
  });
});

describe("thumbKey", () => {
  const a = screen("a.one");
  const b = screen("a.two");

  it("writes an entry out once, however often the theme changes", () => {
    let reads = 0;
    const counted = new Proxy(screen("a.three"), {
      get(target, prop, receiver) {
        if (prop === "layout") reads++;
        return Reflect.get(target, prop, receiver) as unknown;
      },
    });
    const keys = ["cosy", "compact", "comfortable"].map((density) => thumbKey(counted, CONFIG, "phone", { modes: { density } }, "hash"));
    expect(new Set(keys).size).toBe(3);
    expect(reads).toBe(1);
  });

  it("changes for a screen whose own entry changed, and for no other", () => {
    const changed = screen("a.one", "A new title");
    expect(thumbKey(changed, CONFIG, "phone")).not.toBe(thumbKey(a, CONFIG, "phone"));
    expect(thumbKey(b, CONFIG, "phone")).toBe(thumbKey(screen("a.two"), CONFIG, "phone"));
  });

  it("ignores where the entry sits in screens.yaml, which changes no drawing", () => {
    expect(thumbKey({ ...a, line: 40 }, CONFIG, "phone")).toBe(thumbKey(a, CONFIG, "phone"));
  });

  it("ignores where every region, nav item and edge sits too: a line added above moves them all", () => {
    const nested = (at: number): Screen => {
      const item = { label: "Home", to: "a.two", requires: "", status: "", path: "layout[0].items[0]", line: at + 2 };
      const region = (name: string, line: number, path: string): Screen["layout"][number] => ({
        name,
        kind: "section",
        label: name,
        to: "",
        requires: "",
        status: "",
        platformNote: "",
        width: "",
        style: {},
        widget: "",
        inWidget: "",
        set: {},
        children: [],
        item: null,
        empty: null,
        items: [],
        path,
        line,
      });
      const tabs = { ...region("tabs", at + 1, "layout[0]"), kind: "tabs", items: [item], children: [region("inner", at + 3, "layout[0].children[0]")] };
      return {
        ...a,
        line: at,
        layout: [tabs],
        layouts: { phone: [region("alt", at + 5, "layouts.phone[0]")] },
        edges: [{ from: "a.one", to: "a.two", region: "tabs", path: "layout[0].items[0]", line: at + 2 }],
      };
    };
    expect(thumbKey(nested(41), CONFIG, "phone")).toBe(thumbKey(nested(1), CONFIG, "phone"));
    // What a region draws still counts.
    const renamed = nested(1);
    renamed.edges = [{ from: "a.one", to: "a.three", region: "tabs", path: "layout[0].items[0]", line: 3 }];
    expect(thumbKey(renamed, CONFIG, "phone")).not.toBe(thumbKey(nested(1), CONFIG, "phone"));
    // A platform named "line" is not a line number.
    expect(thumbKey({ ...a, status: { line: "proposed" } }, CONFIG, "phone")).not.toBe(thumbKey({ ...a, status: { line: "shipped" } }, CONFIG, "phone"));
  });

  it("changes every key when the config's text changes, and with the form factor", () => {
    const one = configHash(CONFIG);
    const other = configHash(`${CONFIG}areas: [a]\n`);
    expect(thumbKey(a, other, "phone")).not.toBe(thumbKey(a, one, "phone"));
    expect(thumbKey(b, other, "phone")).not.toBe(thumbKey(b, one, "phone"));
    expect(thumbKey(a, one, "web-wide")).not.toBe(thumbKey(a, one, "phone"));
  });
});

describe("configHash", () => {
  it("is short and stable, and differs for a changed config, even one of the same length", () => {
    const big = `${CONFIG}${"# a long comment\n".repeat(500)}`;
    expect(configHash(big)).toBe(configHash(`${big}`));
    expect(configHash(big).length).toBeLessThan(24);
    expect(configHash(big)).not.toBe(configHash(big.replace("version: 1", "version: 2")));
    expect(configHash("")).not.toBe(configHash(" "));
    expect(thumbKey(screen("a.one"), configHash(big), "phone")).not.toContain("a long comment");
  });
});

describe("thumbNote", () => {
  it("points a screen core could not draw at its lint findings, keeping core's message as the detail", () => {
    const note = thumbNote({ error: "cannot draw a.bad" });
    expect(note.lead).toMatch(/^This screen could not be drawn\. Open it to see its lint findings\.$/);
    expect(note.detail).toBe("cannot draw a.bad");
  });

  it("says a failed call is being retried while retries remain", () => {
    const note = thumbNote({ error: "worker gone", call: { retrying: true } });
    expect(note.lead).toMatch(/trying again/);
    expect(note.lead).not.toMatch(/reopen/);
  });

  it("tells the user how to recover once a failed call's retries are exhausted", async () => {
    const waits: (() => void)[] = [];
    const thumbs = createThumbs(
      { renderMany: () => Promise.reject(new Error("the worker restarted")) },
      { schedule: (fn) => fn(), delay: (fn) => void waits.push(fn) },
    );
    thumbs.want("k1", "a.one", "phone");
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
    expect(thumbs.get("k1")).toMatchObject({ call: { retrying: true } });
    for (let i = 0; i < RETRY_DELAYS.length; i++) {
      waits.shift()?.();
      await new Promise((r) => setTimeout(r, 0));
    }
    const t = thumbs.get("k1");
    expect(t).toMatchObject({ call: { retrying: false } });
    const note = thumbNote(t as Extract<Thumb, { error: string }>);
    expect(note.lead).toMatch(/scroll this card out of view and back, or reopen the project/i);
    expect(note.lead).toMatch(/Starboard bug worth reporting/);
    expect(note.detail).toBe("the worker restarted");
  });
});

describe("a thumbnail's key and the wireframe theme", () => {
  const s = screen("a.one");

  it("is, for a project with no design, exactly what it was", () => {
    expect(thumbKey(s, CONFIG, "phone")).toBe(JSON.stringify(["phone", CONFIG, { ...s, line: undefined }]));
    expect(thumbKey(s, CONFIG, "phone", null)).toBe(thumbKey(s, CONFIG, "phone"));
  });

  it("has the theme, its modes sorted, and the contract's hash for a project with a design", () => {
    const dark = { modes: { density: "compact", appearance: "dark" } };
    const same = { modes: { appearance: "dark", density: "compact" } };
    expect(thumbKey(s, CONFIG, "phone", dark, "h1")).toBe(thumbKey(s, CONFIG, "phone", same, "h1"));
    const keys = [
      thumbKey(s, CONFIG, "phone"),
      thumbKey(s, CONFIG, "phone", null, "h1"),
      thumbKey(s, CONFIG, "phone", dark, "h1"),
      thumbKey(s, CONFIG, "phone", { modes: { appearance: "light", density: "compact" } }, "h1"),
      thumbKey(s, CONFIG, "phone", dark, "h2"),
      thumbKey(s, CONFIG, "phone", dark, ""),
    ];
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("is drawn by core in the theme sync gave, none for Neutral", async () => {
    const seen: unknown[] = [];
    const core = {
      renderMany(_files: Files, reqs: RenderReq[], theme?: unknown): Promise<RenderResult[]> {
        seen.push(theme);
        return Promise.resolve(reqs.map((r) => ({ ...r, svg: "<svg/>", error: "" })));
      },
    };
    const f = frames();
    const thumbs = createThumbs(core, { schedule: f.schedule });
    const dark = { modes: { appearance: "dark" } };
    thumbs.sync({}, null, dark);
    thumbs.want("k1", "a.one", "phone");
    await f.run();
    thumbs.sync({}, null, null);
    thumbs.want("k2", "a.two", "phone");
    await f.run();
    expect(seen).toEqual([dark, undefined]);
  });

  it("drops a drawing that lands for a key the new theme no longer asks for", async () => {
    let finish: (r: RenderResult[]) => void = () => undefined;
    const core = { renderMany: () => new Promise<RenderResult[]>((r) => (finish = r)) };
    const f = frames();
    const thumbs = createThumbs(core, { schedule: f.schedule });
    thumbs.sync({}, new Set(["old"]), { modes: { appearance: "light" } });
    thumbs.want("old", "a.one", "phone");
    await f.run();
    thumbs.sync({}, new Set(["new"]), { modes: { appearance: "dark" } });
    finish([{ screen: "a.one", formFactor: "phone", svg: "<svg/>", error: "" }]);
    await new Promise((r) => setTimeout(r, 0));
    expect(thumbs.get("old")).toBeUndefined();
  });
});
