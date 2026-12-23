// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { describe, expect, it, vi } from "vitest";

import { checkChanges, DeletionRefusedError, isGenerated, NoProjectError, selectFiles, VendorWriteRefusedError } from "../../src/host/host.ts";
import type { ScopeFn, Tree } from "../../src/host/host.ts";
import { createMemoryHost } from "../../src/host/memory.ts";

/** tree serves texts as a folder would, recording what was walked, probed and read. */
function tree(texts: Record<string, string>): Tree & { walks: string[]; probes: string[]; reads: string[] } {
  const walks: string[] = [];
  const probes: string[] = [];
  const reads: string[] = [];
  return {
    walks,
    probes,
    reads,
    walk: (dir) => {
      walks.push(dir);
      return Promise.resolve(Object.keys(texts).filter((p) => dir === "." || p.startsWith(`${dir}/`)));
    },
    isFile: (path) => {
      probes.push(path);
      return Promise.resolve(path in texts);
    },
    read: (path) => {
      reads.push(path);
      return Promise.resolve(texts[path] ?? "");
    },
  };
}

// scope stands in for core.scope on a project whose content root is the
// folder itself: src/ is a root, listed by name, and screens.yaml is named.
const dotScope: ScopeFn = (files) =>
  Promise.resolve({
    content: ".",
    read: [],
    present: Object.keys(files).filter((p) => p.startsWith("src/")),
    walk: ["flows", "generated", "src"],
    named: ["screens.yaml"],
  });

describe("selectFiles over several scope passes", () => {
  it("reads a design's contract, which scope names only once airframe.yaml is read", async () => {
    const l = tree({
      "starboard.yaml": "version: 1\ndesign:\n  path: brand\n",
      "brand/airframe.yaml": "content: out\n",
      "brand/out/tokens.json": '{"version":1}',
    });
    // A stand-in for core.scope: airframe.yaml is named at once, the contract
    // only when airframe.yaml has contents.
    const scope: ScopeFn = (files) => {
      const contract = files["brand/airframe.yaml"] ? ["brand/out/tokens.json"] : [];
      return Promise.resolve({
        content: "docs/flows",
        read: ["brand/airframe.yaml", ...contract].filter((p) => p in files),
        present: [],
        walk: [],
        named: ["brand/airframe.yaml", ...contract],
      });
    };
    const { files } = await selectFiles(l, scope);
    expect(files["brand/airframe.yaml"]).toBe("content: out\n");
    expect(files["brand/out/tokens.json"]).toBe('{"version":1}');
  });

  it("walks the folder scope names only once another file is read, and once", async () => {
    const l = tree({
      "starboard.yaml": "version: 1\n",
      "gantry.yaml": "version: 1\n",
      "docs/design/rulings/pay.md": "---\nid: pay\n---\n",
    });
    const scope: ScopeFn = (files) => Promise.resolve({
      content: "docs/flows",
      read: ["gantry.yaml", "docs/design/rulings/pay.md"].filter((p) => p in files),
      present: [],
      walk: files["gantry.yaml"] ? ["docs/design/rulings", "docs/flows"] : ["docs/flows"],
      named: ["gantry.yaml"],
    });
    const { files } = await selectFiles(l, scope);
    expect(files["docs/design/rulings/pay.md"]).toContain("id: pay");
    expect(l.walks).toEqual(["docs/flows", "docs/design/rulings"]);
  });

  it.each(["gantry.yaml", "docs/design/rulings", "docs/design/rulings/pay.md"])("goes on without %s when it cannot be read, and says so", async (broken) => {
    const l = tree({ "starboard.yaml": "version: 1\n", "gantry.yaml": "version: 1\n", "docs/design/rulings/pay.md": "---\nid: pay\n---\n", "docs/design/rulings/add.md": "---\nid: add\n---\n" });
    const denied = new Error("permission denied");
    const guard = <T>(path: string, go: () => Promise<T>) => (path === broken ? Promise.reject(denied) : go());
    const folder: Tree = { ...l, walk: (dir) => guard(dir, () => l.walk(dir)), read: (path) => guard(path, () => l.read(path)) };
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const scope: ScopeFn = (files) => {
      const read = ["docs/design/rulings/add.md", "docs/design/rulings/pay.md", "gantry.yaml"].filter((p) => p in files);
      return Promise.resolve({ content: "docs/flows", read, present: [], walk: files["gantry.yaml"] ? ["docs/design/rulings", "docs/flows"] : ["docs/flows"], named: ["gantry.yaml"], optional: ["docs/design/rulings", ...read] });
    };
    const { files } = await selectFiles(folder, scope);
    expect(files["starboard.yaml"]).toBe("version: 1\n");
    expect(files).not.toHaveProperty([broken]);
    expect("docs/design/rulings/add.md" in files).toBe(broken === "docs/design/rulings/pay.md");
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(broken), denied);
    warn.mockRestore();
  });

  it("still fails when a file the project needs cannot be read", async () => {
    const l = tree({ "starboard.yaml": "version: 1\n", "caps.json": "{}" });
    const folder: Tree = { ...l, read: (path) => (path === "caps.json" ? Promise.reject(new Error("permission denied")) : l.read(path)) };
    const scope: ScopeFn = (files) => Promise.resolve({ content: "docs/flows", read: "caps.json" in files ? ["caps.json"] : [], present: [], walk: [], named: ["caps.json"] });
    await expect(selectFiles(folder, scope)).rejects.toThrow("permission denied");
  });

  it("stops after four passes when scope keeps naming new files", async () => {
    const texts: Record<string, string> = { "starboard.yaml": "version: 1\n" };
    for (let i = 0; i < 20; i++) texts[`f${i}`] = "x";
    let calls = 0;
    const scope: ScopeFn = () => {
      calls++;
      return Promise.resolve({ content: "docs/flows", read: [], present: [], walk: [], named: [`f${calls}`] });
    };
    await selectFiles(tree(texts), scope);
    expect(calls).toBeLessThanOrEqual(5);
  });
});

describe("selectFiles", () => {
  it("with content '.', reads screens.yaml, flows/ and generated/ at the top, and lists the rest", async () => {
    const l = tree({
      "starboard.yaml": "version: 1\ncontent: .\n",
      "screens.yaml": "screens: {}\n",
      "flows/a.md": "# A\n",
      "generated/screens.md": "old\n",
      "src/App.tsx": "export {}\n",
      "notes/todo.txt": "unrelated\n",
    });
    const { files, content, listedOnly } = await selectFiles(l, dotScope);
    expect(content).toBe(".");
    expect(files).toEqual({
      "starboard.yaml": "version: 1\ncontent: .\n",
      "screens.yaml": "screens: {}\n",
      "flows/a.md": "# A\n",
      "generated/screens.md": "old\n",
      "src/App.tsx": "",
    });
    expect(l.reads).not.toContain("src/App.tsx");
    expect([...listedOnly]).toEqual(["src/App.tsx"]);
    expect(l.reads).not.toContain("notes/todo.txt");
    expect(l.walks).toEqual(["flows", "generated", "src"]);
  });

  // scope stands in for core.scope on a project with the content root
  // design/ and a root app/: the configuration names caps.json, and the
  // registry, once read, names a screen's file under dist/ and a screenshot.
  const named: ScopeFn = (files) => {
    const registry = files["design/screens.yaml"] ?? "";
    const names = ["caps.json", ...(registry.includes("dist/") ? ["dist/Home.tsx", "shots/home.png"] : [])];
    return Promise.resolve({
      content: "design",
      read: "caps.json" in files ? ["caps.json"] : [],
      present: Object.keys(files).filter((p) => p.startsWith("app/") || p.startsWith("dist/") || p.startsWith("shots/")),
      walk: ["app", "design"],
      named: names,
    });
  };

  it("walks only the directories scope names, and asks for the files it names one by one", async () => {
    const l = tree({
      "starboard.yaml": "version: 1\n",
      "design/screens.yaml": "files: [dist/Home.tsx]\n",
      "caps.json": "{}\n",
      "app/Card.tsx": "x",
      "dist/Home.tsx": "x",
      "dist/bundle.js": "x",
      "target/debug/app": "x",
      ".venv/lib/site.py": "x",
    });
    const { files, listedOnly } = await selectFiles(l, named);
    expect(files).toEqual({
      "starboard.yaml": "version: 1\n",
      "design/screens.yaml": "files: [dist/Home.tsx]\n",
      "caps.json": "{}\n",
      "app/Card.tsx": "",
      "dist/Home.tsx": "",
    });
    expect([...listedOnly].sort()).toEqual(["app/Card.tsx", "dist/Home.tsx"]);
    // Each directory once; the files named once each, missing ones included.
    expect(l.walks).toEqual(["app", "design"]);
    expect(l.probes).toEqual(["caps.json", "dist/Home.tsx", "shots/home.png"]);
    expect(l.reads.sort()).toEqual(["caps.json", "design/screens.yaml", "starboard.yaml"]);
  });

  it("walks the whole folder when scope says the project can reach anywhere", async () => {
    const whole: ScopeFn = (files) =>
      Promise.resolve({
        content: "docs/flows",
        read: [],
        present: Object.keys(files).filter((p) => p.endsWith(".tsx")),
        walk: ["."],
        named: [],
      });
    const l = tree({ "starboard.yaml": "version: 1\n", "dist/bundle.tsx": "x", "src/App.tsx": "x" });
    const { files } = await selectFiles(l, whole);
    expect(l.walks).toEqual(["."]);
    expect(l.probes).toEqual([]);
    expect(files).toEqual({ "starboard.yaml": "version: 1\n", "dist/bundle.tsx": "", "src/App.tsx": "" });
  });
});

describe("checkChanges", () => {
  it("with content '.', deletes only generated pages and flows at the top", () => {
    expect(() => checkChanges({ "generated/screens.md": null, "flows/a.md": null, "screens.yaml": "x\n" }, ".")).not.toThrow();
    expect(() => checkChanges({ "flows/a.yaml": null }, ".")).toThrow(DeletionRefusedError);
    expect(() => checkChanges({ "docs/flows/generated/x.md": null }, ".")).toThrow(DeletionRefusedError);
  });

  it("with any other content root, deletes only generated pages and flows under it", () => {
    expect(() => checkChanges({ "design/generated/x.md": null, "design/flows/x.md": null }, "design")).not.toThrow();
    for (const path of ["generated/x.md", "flows/x.md", "design/screens.yaml", "design/x.md"]) expect(() => checkChanges({ [path]: null }, "design")).toThrow(DeletionRefusedError);
  });

  it("never writes or deletes the vendored base or its lock", () => {
    for (const path of [".starboard/base/shell/screens.yaml", "starboard.lock.json"]) {
      expect(() => checkChanges({ [path]: "x\n" }, "docs/flows")).toThrow(VendorWriteRefusedError);
      expect(() => checkChanges({ [path]: null }, "docs/flows")).toThrow(VendorWriteRefusedError);
    }
    expect(() => checkChanges({ ".starboard/base/shell/screens.yaml": "x\n" }, ".")).toThrow(/starboard extends update/);
    expect(() => checkChanges({ ".starboard/captures/plan.json": "{}" }, "docs/flows")).not.toThrow();
  });
});

describe("the memory host", () => {
  it("given scope, takes its content root from it, so a content '.' project deletes its generated pages", async () => {
    const host = createMemoryHost(
      { "starboard.yaml": "version: 1\ncontent: .\n", "screens.yaml": "screens: {}\n", "generated/old.md": "old\n" },
      { name: "p", scope: dotScope },
    );
    expect(Object.keys(await host.readAll())).toContain("screens.yaml");
    await host.write({ "generated/old.md": null });
    expect(await host.stat("generated/old.md")).toBeNull();
    await expect(host.write({ "screens.yaml": null })).rejects.toBeInstanceOf(DeletionRefusedError);
  });

  it("refuses a project without starboard.yaml, as the folder hosts do, before asking scope", async () => {
    let asked = false;
    const scope: ScopeFn = (files) => {
      asked = true;
      return dotScope(files);
    };
    const host = createMemoryHost({ "docs/flows/screens.yaml": "screens: {}\n" }, { name: "loose", scope });
    await expect(host.readAll()).rejects.toBeInstanceOf(NoProjectError);
    await expect(host.readAll()).rejects.toThrow(/^loose has no starboard\.yaml/);
    expect(asked).toBe(false);
  });

  it("reads one file, or null for a missing one", async () => {
    const host = createMemoryHost({ "starboard.yaml": "version: 1\n" }, { name: "p" });
    expect(await host.read("starboard.yaml")).toBe("version: 1\n");
    expect(await host.read("nope.md")).toBeNull();
  });
});

describe("isGenerated", () => {
  it("takes only the content root's own generated folder", () => {
    expect(isGenerated("docs/flows/generated/map.md", "docs/flows")).toBe(true);
    expect(isGenerated("generated/map.md", ".")).toBe(true);
    // A content root that is itself named generated holds files people write.
    expect(isGenerated("generated/screens.yaml", "generated")).toBe(false);
    expect(isGenerated("docs/generated/flows/a.md", "docs/generated")).toBe(false);
    expect(isGenerated("generated/generated/map.md", "generated")).toBe(true);
  });
});
