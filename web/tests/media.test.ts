// The window's ranges are named once (src/styles/media.css): the code's copies are the stylesheet's own, the ranges
// meet without a gap or an overlap, and no stylesheet asks for a width or a height by its number.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import * as media from "../src/lib/media";

const STYLES = join(import.meta.dirname, "..", "src", "styles");
const plain = (name: string) => readFileSync(join(STYLES, name), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const ranges = Object.fromEntries(
  [...plain("media.css").matchAll(/@custom-media --([\w-]+) ([^;]+);/g)].map((m) => [m[1] ?? "", m[2] ?? ""]),
);
const edge = (name: string) => Number(/(\d+)px/.exec(ranges[name] ?? "")?.[1]);

describe("the window's ranges", () => {
  it("are the same in the code and in the stylesheets", () => {
    expect(media.PHONE).toBe(ranges["phone"]);
    expect(media.TO_SLIM).toBe(ranges["to-slim"]);
    expect(media.TO_SPLIT).toBe(ranges["to-split"]);
    expect(media.MASTHEAD_STAYS).toBe(ranges["masthead-stays"]);
  });

  it("meet: one begins at the pixel after the one before it ends", () => {
    expect(edge("from-slim")).toBe(edge("phone") + 1);
    expect(edge("from-split")).toBe(edge("to-slim") + 1);
    expect(edge("from-desk")).toBe(edge("to-split") + 1);
    expect(edge("from-full")).toBe(edge("to-desk") + 1);
  });

  it("are asked for by name in every stylesheet that uses one, which imports them", () => {
    for (const name of readdirSync(STYLES).filter((f) => f.endsWith(".css") && f !== "media.css")) {
      const text = plain(name);
      const asked = [...text.matchAll(/@media [^{]+/g)].map((m) => m[0]);
      for (const query of asked) {
        expect(query, name).not.toMatch(/(width|height)\s*[:<>=]/);
        for (const m of query.matchAll(/\(--([\w-]+)\)/g)) expect(Object.keys(ranges), name).toContain(m[1]);
      }
      if (asked.some((query) => query.includes("(--"))) expect(text, name).toContain('@import "./media.css";');
    }
  });
});
