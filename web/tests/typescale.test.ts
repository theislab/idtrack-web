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

  it("has six steps of type, 40, 28, 17, 15, 13.5 and 11 px, and the home's two display steps", () => {
    const tokens = readFileSync(join(STYLES, "tokens.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const steps = Object.fromEntries(
      [...tokens.matchAll(/(--text-[\w-]+)\s*:\s*([\d.]+)rem;/g)].map((m) => [m[1] ?? "", Number(m[2]) * 16]),
    );
    expect(steps).toEqual({
      "--text-2xs": 11,
      "--text-sm": 13.5,
      "--text-md": 15,
      "--text-lg": 17,
      "--text-2xl": 28,
      "--text-3xl": 40,
      "--text-display": 72,
      "--text-display-narrow": 44,
    });
  });

  it("sets every weight with one of the three tokens", () => {
    const tokens = readFileSync(join(STYLES, "tokens.css"), "utf8");
    expect(tokens).toMatch(/--weight-regular: 400;/);
    expect(tokens).toMatch(/--weight-medium: 520;/);
    expect(tokens).toMatch(/--weight-strong: 640;/);
    for (const { name, text } of sheets) {
      const literal = [...text.matchAll(/font-weight:\s*([^;]+);/g)]
        .map((m) => (m[1] ?? "").trim())
        .filter((v) => !/^var\(--weight-(regular|medium|strong)\)$/.test(v));
      expect(literal, name).toEqual([]);
    }
  });

  it("sets the sections' headings once, in app.css: no page's stylesheet gives them a face, size or weight", () => {
    const app = sheets.find((s) => s.name === "app.css")?.text ?? "";
    const registry = /\/\* A section of the page\. \*\/\s*([^{]+)\{/.exec(app)?.[1] ?? "";
    const selectors = registry
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s && s !== "h2");
    // The registry is read whole: every heading of a section the pages draw (a selector of a class no page names is
    // removed with it: scripts/unused-classes.ts).
    expect(selectors).toEqual([
      ".api-section__head h2",
      ".figure-panel__title",
      ".home-section-head h3",
      ".hero-figure__title h3",
      ".explore-head h2",
    ]);
    for (const { name, text } of sheets.filter((s) => s.name !== "app.css")) {
      for (const rule of rules(text)) {
        const parts = rule.selector.split(",").map((s) => s.trim());
        if (!parts.some((p) => selectors.includes(p))) continue;
        expect(rule.body, `${name}: ${rule.selector}`).not.toMatch(/font-(family|size|weight)\s*:/);
      }
    }
  });

  it("sets the panels' titles once, in app.css, in the third tier: h3, h4 and the cards' titles", () => {
    const app = sheets.find((s) => s.name === "app.css")?.text ?? "";
    const registry = /\/\* A panel's title inside a section[^*]*\*\/\s*([^{]+)\{([^}]*)\}/.exec(app);
    const selectors = (registry?.[1] ?? "").split(",").map((s) => s.trim());
    expect(selectors).toEqual(["h3", "h4", ".case__title", ".endpoint__title"]);
    expect(registry?.[2]).toMatch(/font-size:\s*var\(--heading-panel\)/);
    for (const { name, text } of sheets.filter((s) => s.name !== "app.css")) {
      for (const rule of rules(text)) {
        const parts = rule.selector.split(",").map((s) => s.trim());
        if (!parts.some((p) => selectors.includes(p) && p.startsWith("."))) continue;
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
