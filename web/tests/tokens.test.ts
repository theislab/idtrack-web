// Every token a rule of the stylesheets names exists.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(import.meta.dirname, "..", "src");
const STYLES = join(SRC, "styles");
const sheets = readdirSync(STYLES)
  .filter((f) => f.endsWith(".css"))
  .map((f) => readFileSync(join(STYLES, f), "utf8").replace(/\/\*[\s\S]*?\*\//g, ""));

describe("the stylesheets", () => {
  it("name only tokens some stylesheet defines", () => {
    // Defined in a stylesheet, or set by the code on an element (a style's custom property).
    const code = readdirSync(SRC, { recursive: true, encoding: "utf8" })
      .filter((f) => /\.(ts|tsx)$/.test(f))
      .map((f) => readFileSync(join(SRC, f), "utf8"))
      .join("\n");
    const defined = new Set([
      ...sheets.flatMap((css) => [...css.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1])),
      ...[...code.matchAll(/["'`](--[a-z0-9-]+)["'`]/g)].map((m) => m[1]),
    ]);
    const all = sheets.join("\n");
    const used = [...all.matchAll(/var\((--[a-z0-9-]+)\s*\)/g)].map((m) => m[1]);
    const missing = [...new Set(used)].filter((name) => !defined.has(name));
    expect(missing).toEqual([]);
  });
});
