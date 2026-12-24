import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { percent, pythonFloat, releaseRanges } from "../src/lib/numbers";

const table = JSON.parse(readFileSync(join(import.meta.dirname, "fixtures", "python_float_repr.json"), "utf8")) as {
  repr: string[];
};

describe("pythonFloat", () => {
  it.each(table.repr)("writes %s as Python's repr does", (text) => {
    expect(pythonFloat(Number(text))).toBe(text);
  });

  it("reads back every value exactly", () => {
    for (const text of table.repr) expect(Number(pythonFloat(Number(text)))).toBe(Number(text));
  });
});

describe("releaseRanges", () => {
  it("writes every release, in ranges", () => {
    expect(releaseRanges([56, 57, 58, 60])).toBe("56–58, 60");
    expect(releaseRanges([90, 92, 93, 94])).toBe("90, 92–94");
    expect(releaseRanges([115])).toBe("115");
    expect(releaseRanges([])).toBe("");
  });
});

describe("percent", () => {
  it("writes a share with its sign one narrow space after it, in whole percents or to a tenth", () => {
    expect([percent(0.25), percent(1 / 3), percent(1 / 3, 1), percent(0), percent(1)]).toEqual([
      "25\u202f%",
      "33\u202f%",
      "33.3\u202f%",
      "0\u202f%",
      "100\u202f%",
    ]);
  });

  it("writes a share that is not none and not all as neither", () => {
    expect([percent(1e-6), percent(1 - 1e-6), percent(1e-6, 1), percent(1 - 1e-6, 1)]).toEqual([
      "under 1\u202f%",
      "over 99\u202f%",
      "under 0.1\u202f%",
      "over 99.9\u202f%",
    ]);
  });
});
