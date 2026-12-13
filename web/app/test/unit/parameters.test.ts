// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { describe, expect, it } from "vitest";
import { parameterRows, parameterSource } from "../../src/screens/parameters.ts";

describe("parameter drafts", () => {
  it("displays scalar types without rounding and retains untouched source literals", () => {
    const params = { count: "9007199254740993", enabled: "true", literal: "20", decimal: "1.0", day: "2026-12-13", unusual: ".nan" };
    const sources = { count: '!!int "9007199254740993"', enabled: '!!bool "true"', literal: '!!str "20"', decimal: '!!float "1.0"', day: '!!timestamp "2026-12-13"', unusual: '!!float ".nan"' };
    const rows = parameterRows(params, sources);
    expect(rows.map(row => row.value)).toEqual(["9007199254740993", "true", '"20"', "1.0", "2026-12-13", ".nan"]);
    expect(parameterSource(rows, "plans.home")).toEqual({ source: '"count":\n  !!int "9007199254740993"\n"enabled":\n  !!bool "true"\n"literal":\n  !!str "20"\n"decimal":\n  !!float "1.0"\n"day":\n  !!timestamp "2026-12-13"\n"unusual":\n  !!float ".nan"' });
    expect(params.count).toBe("9007199254740993");
  });

  it("fences edited values for core validation while keeping untouched values typed", () => {
    const rows = parameterRows({ count: "20", enabled: "true" }, { count: '!!int "20"', enabled: '!!bool "true"' });
    const changed = rows.map(row => row.name === "count" ? { ...row, value: "9007199254740993" } : row);
    expect(parameterSource(changed, "plans.home")).toEqual({ source: '"count":\n  9007199254740993\n"enabled":\n  !!bool "true"' });
    expect(parameterSource([], "")).toEqual({ source: "null" });
  });

  it("quotes normalized fallback strings and preserves non-JSON Go string escapes", () => {
    expect(parameterRows({ count: "20" })[0]?.value).toBe('"20"');
    const rows = parameterRows({ unusual: "a" }, { unusual: '!!str "\\a"' });
    expect(parameterSource(rows, "plans.home")).toEqual({ source: '"unusual":\n  !!str "\\a"' });
  });

  it.each(["Count", "bad_key", "", "1bad", "a.b"])("refuses invalid parameter name %s", name => {
    expect(parameterSource([{ name, value: "20" }], "plans.home")).toHaveProperty("problem");
  });

  it("refuses duplicate names, blank scalar values and parameters without a link", () => {
    expect(parameterSource([{ name: "count", value: "20" }, { name: "count", value: "21" }], "plans.home")).toHaveProperty("problem");
    expect(parameterSource([{ name: "count", value: " " }], "plans.home")).toHaveProperty("problem");
    expect(parameterSource([{ name: "count", value: "20" }], "")).toHaveProperty("problem");
  });
});

it("keeps a constructor parameter as text when a legacy model has no scalar metadata", () => {
  const rows = parameterRows({ constructor: "plain" });
  expect(rows[0]?.value).toBe('"plain"');
  expect(parameterSource(rows, "plans.home")).toEqual({ source: '"constructor":\n  "plain"' });
});
