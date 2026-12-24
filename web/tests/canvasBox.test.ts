// Every canvas of the site takes its box's size, never its backing store's (DESIGN.md, "How the page behaves"): a
// drawing sets a canvas's `width` and `height` to its CSS size times the device's pixel ratio, and a canvas is a
// replaced element, so a canvas whose CSS size its stylesheet leaves to it would be drawn at twice its box on a screen
// of ratio 2. Each canvas the code makes or renders carries a class (or an inline size), and some rule of the
// stylesheets gives that class a width and a height.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(import.meta.dirname, "..", "src");

function files(dir: string, test: (name: string) => boolean): { name: string; text: string }[] {
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter(test)
    .map((name) => ({ name, text: readFileSync(join(dir, name), "utf8") }));
}

const code = files(SRC, (f) => /\.(ts|tsx)$/.test(f) && !f.endsWith(".d.ts"));
const sheets = files(join(SRC, "styles"), (f) => f.endsWith(".css"));

/** The canvases the code puts on a page: a `<canvas>` it renders (its class, or "inline" where it sets its own CSS
 *  size) and a canvas it makes and puts into the page (the class it gives it), by file. A canvas only drawn on (a
 *  probe, a copy for a measure) is never put into a page and has no box. */
function canvases(): { file: string; kind: string; inline: string[] }[] {
  const out: { file: string; kind: string; inline: string[] }[] = [];
  for (const { name, text } of code) {
    for (const m of text.matchAll(/<canvas\b([^>]*)>/g)) {
      const attributes = m[1] ?? "";
      const inline = /style=\{\{[^}]*width[^}]*height|style=\{\{[^}]*height[^}]*width/.test(attributes);
      const named = /className="([^"]+)"/.exec(attributes)?.[1];
      out.push({ file: name, kind: inline ? "inline" : (named ?? "none"), inline: [] });
    }
    for (const m of text.matchAll(/(\w+)\s*=\s*document\.createElement\("canvas"\)/g)) {
      const variable = m[1] ?? "";
      const placed = new RegExp(`\\.(prepend|append|appendChild|replaceChildren|insertBefore)\\(${variable}\\b`).test(
        text,
      );
      if (!placed) continue;
      const named = new RegExp(`${variable}\\.className\\s*=\\s*"([^"]+)"`).exec(text)?.[1];
      // The sizes the code sets on its style itself.
      const inline = ["width", "height"].filter((p) =>
        new RegExp(`${variable}\\.style\\.(setProperty\\("${p}"|${p}\\s*=)`).test(text),
      );
      out.push({ file: name, kind: named ?? "none", inline });
    }
  }
  return out;
}

/** The declarations every rule of the stylesheets gives a class (comments removed, nested at-rules flattened). */
function declarationsOf(className: string): string {
  const out: string[] = [];
  for (const { text } of sheets) {
    const plain = text.replace(/\/\*[\s\S]*?\*\//g, "");
    for (const m of plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const selectors = (m[1] ?? "").split(",").map((s) => s.trim());
      if (selectors.some((s) => new RegExp(`\\.${className}(?![\\w-])`).test(s))) out.push(m[2] ?? "");
    }
  }
  return out.join(";");
}

describe("the site's canvases", () => {
  const found = canvases();

  it("are found in the code (the test reads what it means to)", () => {
    expect(found.map((c) => c.file).sort()).toEqual([
      "components/NotFound.tsx",
      "components/hero/PathLayer.tsx",
      "components/hero/Rings.tsx",
    ]);
    expect(found.map((c) => c.kind)).toContain("notfound__canvas");
  });

  it("each take their box's width and height from the stylesheet (or their own inline size)", () => {
    for (const { file, kind, inline } of found) {
      expect(kind, `${file}: a canvas put into the page without a class`).not.toBe("none");
      if (kind === "inline") continue;
      const body = declarationsOf(kind.split(/\s+/)[0] ?? "");
      for (const property of ["width", "height"])
        if (!inline.includes(property))
          expect(body, `${file}: .${kind} sets no ${property}`).toMatch(new RegExp(`(^|;)\\s*${property}\\s*:`));
    }
  });
});
