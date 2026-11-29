import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { pythonFloat, releaseRanges } from "../src/lib/numbers";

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
