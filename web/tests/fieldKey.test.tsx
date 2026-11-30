// The lineage fields have one Key (components/explore/fieldKey.tsx), its entries the marks the renderer draws, used
// by the strip, the History field and Explore's fields of the graphs; every token a swatch or a rule of the fields
// names exists; the History field's column never takes the width of what it holds.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fieldKey } from "../src/components/explore/fieldKey";

const SRC = join(import.meta.dirname, "..", "src");
const read = (path: string) => readFileSync(join(SRC, path), "utf8");
const STYLES = join(SRC, "styles");
const sheets = readdirSync(STYLES)
  .filter((f) => f.endsWith(".css"))
  .map((f) => readFileSync(join(STYLES, f), "utf8").replace(/\/\*[\s\S]*?\*\//g, ""));

describe("the lineage fields' one Key", () => {
  it("names the line, the knot and the assembly, and the tick only where the frame draws one", () => {
    expect(fieldKey({ ticks: false }).map((e) => e.key)).toEqual(["line", "knot", "assembly"]);
    expect(fieldKey({ ticks: true }).map((e) => e.key)).toEqual(["line", "tick", "knot", "assembly"]);
    // The assembly's entry in the path drawings' words.
    const assembly = fieldKey({ ticks: false }).find((e) => e.key === "assembly")?.text;
    expect(typeof assembly).toBe("string");
    expect(read("components/path/key.tsx")).toContain(typeof assembly === "string" ? assembly : "");
  });

  it("is the Key of the strip, the History field and the graphs' fields, none of them writing its own", () => {
    for (const file of [
      "pages/OrganismPage.tsx",
      "components/explore/LineageField.tsx",
      "components/explore/GraphsField.tsx",
    ])
      expect(read(file)).toMatch(/legend=\{fieldKey\(/);
    expect(read("components/explore/LineageField.tsx")).not.toContain("keyExtra");
    expect(read("components/explore/GraphsField.tsx")).not.toContain("keyExtra");
    expect(read("pages/OrganismPage.tsx")).not.toContain("STRIP_KEY");
  });

  it("says of the graphs' fields what they do: a band takes no press, its graph's name is the link", () => {
    const graphs = read("components/explore/GraphsField.tsx");
    expect(graphs).not.toMatch(/a press opens that graph|Enter opens the graph|on to the next band/);
    expect(graphs).toContain("a graph&apos;s name opens its page");
  });

  it("names only tokens some stylesheet defines", () => {
    // Defined in a stylesheet, or set by the code on an element (a style's custom property).
    const code = readdirSync(SRC, { recursive: true, encoding: "utf8" })
      .filter((f) => /\.(ts|tsx)$/.test(f))
      .map((f) => readFileSync(join(SRC, f), "utf8"))
      .join("\n");
    const defined = new Set([
      ...sheets.flatMap((css) => [...css.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1])),
      ...[...code.matchAll(/["'`](--[a-z0-9-]+)["'`]/g)].map((m) => m[1]),
    ]);
    const explore = sheets.join("\n");
    const used = [...explore.matchAll(/var\((--[a-z0-9-]+)\s*\)/g)].map((m) => m[1]);
    const missing = [...new Set(used)].filter((name) => !defined.has(name));
    expect(missing).toEqual([]);
  });
});

describe("the History field's column", () => {
  it("is a grid whose items never take the width of the canvas they hold", () => {
    const css = sheets.join("\n");
    const tab = /\.history-tab\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(tab).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\)/);
    const items = /\.history-tab\s*>\s*\*\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(items).toMatch(/min-width:\s*0/);
  });
});

describe("the History field's assemblies", () => {
  it("are drawn by the figures' one drawing of assemblies, on the boundary between two releases", () => {
    const field = read("components/explore/LineageField.tsx");
    // `Bands` puts each hairline at a band's first release less half a release: where every line of the field breaks.
    expect(field).toMatch(/<Bands\b/);
    expect(field).not.toContain("lineage-field__change");
    for (const sheet of sheets) expect(sheet).not.toContain("lineage-field__change");
  });
});

describe("the strip's card", () => {
  it("never hangs onto the release rule under the strip: above its point wherever it would", async () => {
    const { noteAbove, NOTE_ROOM, STRIP } = await import("../src/lib/explore/strip");
    for (let y = 0; y <= STRIP.HEIGHT; y++) if (!noteAbove(y)) expect(y + NOTE_ROOM).toBeLessThanOrEqual(STRIP.HEIGHT);
    expect(noteAbove(STRIP.HEIGHT * 0.4)).toBe(true);
    expect(noteAbove(10)).toBe(false);
  });
});

describe("the fields' More", () => {
  it("says how many fans are drawn of the fans, on the strip and the graphs' fields as on the History field", () => {
    for (const file of [
      "pages/OrganismPage.tsx",
      "components/explore/GraphsField.tsx",
      "components/explore/LineageField.tsx",
    ])
      expect(read(file), file).toMatch(/fansWords\(/);
  });
});
