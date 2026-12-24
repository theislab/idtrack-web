// The type system's rules, read from every stylesheet: three weights (the tokens), sizes from the tokens only (no size
// written in rem outside tokens.css), and the headings' three tiers set once in app.css (no page's stylesheet sets the
// face, size or weight of a section's heading or a panel's title).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const STYLES = join(import.meta.dirname, "..", "src", "styles");
const sheets = readdirSync(STYLES)
  .filter((f) => f.endsWith(".css"))
  .map((f) => ({ name: f, text: readFileSync(join(STYLES, f), "utf8") }));

/** Each rule of a sheet: its selector and its declarations (comments removed; nested at-rules flattened). */
function rules(text: string): { selector: string; body: string }[] {
  const plain = text.replace(/\/\*[\s\S]*?\*\//g, "");
  const out: { selector: string; body: string }[] = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(plain))) out.push({ selector: (m[1] ?? "").trim(), body: m[2] ?? "" });
  return out;
}

describe("the type system", () => {
  it("names every size of tokens.css in web/DESIGN.md's table of the type, and no other", () => {
    const tokens = readFileSync(join(STYLES, "tokens.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const declared = new Set([...tokens.matchAll(/(--text-[\w-]+)\s*:/g)].map((m) => m[1] ?? ""));
    const design = readFileSync(join(import.meta.dirname, "..", "DESIGN.md"), "utf8");
    const section = /\n### Type\n([\s\S]*?)\n### /.exec(design)?.[1] ?? "";
    const tabled = new Set([...section.matchAll(/^\| `(--text-[\w-]+)` \|/gm)].map((m) => m[1] ?? ""));
    expect([...tabled].sort()).toEqual([...declared].sort());
  });

  it("has seven steps of type, 40, 28, 22, 17, 15, 13.5 and 11 px, and the home's title in a size for each window", () => {
    const tokens = readFileSync(join(STYLES, "tokens.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const sizes = [...tokens.matchAll(/(--text-[\w-]+)\s*:\s*([\d.]+)rem;/g)];
    const title = sizes.filter((m) => m[1] === "--text-display").map((m) => Number(m[2]) * 16);
    expect(title).toEqual([88, 44, 64, 104, 128]);
    const steps = Object.fromEntries(
      sizes.filter((m) => m[1] !== "--text-display").map((m) => [m[1] ?? "", Number(m[2]) * 16]),
    );
    expect(steps).toEqual({
      "--text-2xs": 11,
      "--text-sm": 13.5,
      "--text-md": 15,
      "--text-lg": 17,
      "--text-xl": 22,
      "--text-2xl": 28,
      "--text-3xl": 40,
    });
  });

  it("sets every weight with one of the three tokens", () => {
    const tokens = readFileSync(join(STYLES, "tokens.css"), "utf8");
    expect(tokens).toMatch(/--weight-regular: 400;/);
    expect(tokens).toMatch(/--weight-medium: 520;/);
    expect(tokens).toMatch(/--weight-strong: 640;/);
    for (const { name, text } of sheets) {
      // A face's own declaration says which weight its file holds.
      const set = text.replace(/@font-face \{[^}]*\}/g, "");
      const literal = [...set.matchAll(/font-weight:\s*([^;]+);/g)]
        .map((m) => (m[1] ?? "").trim())
        .filter((v) => !/^var\(--weight-(regular|medium|strong)\)$/.test(v));
      expect(literal, name).toEqual([]);
    }
  });

  it("sets the headings once, in app.css: no page's stylesheet gives an h2, h3 or h4 a face, size or weight", () => {
    const app = sheets.find((s) => s.name === "app.css")?.text ?? "";
    expect(app).toMatch(/\/\* A section of the page\. \*\/\s*h2 \{[^}]*font-size:\s*var\(--heading-section\)/);
    expect(app).toMatch(/\/\* A panel's title[^*]*\*\/\s*h3,\s*h4 \{[^}]*font-size:\s*var\(--heading-panel\)/);
    for (const { name, text } of sheets.filter((s) => s.name !== "app.css")) {
      for (const rule of rules(text)) {
        if (!rule.selector.split(",").some((part) => /(^|[\s>+~])h[234]$/.test(part.trim()))) continue;
        expect(rule.body, `${name}: ${rule.selector}`).not.toMatch(/font-(family|size|weight)\s*:/);
      }
    }
  });

  it("writes no size in rem outside tokens.css: a size is a token of the scale", () => {
    for (const { name, text } of sheets.filter((s) => s.name !== "tokens.css")) {
      const plain = text.replace(/\/\*[\s\S]*?\*\//g, "");
      const literal = [...plain.matchAll(/font-size:\s*([^;]+);/g)]
        .map((m) => (m[1] ?? "").trim())
        .filter((v) => /\d(\.\d+)?rem\b/.test(v));
      expect(literal, name).toEqual([]);
    }
  });
});
