// The hand of the piece, read from every stylesheet and every figure component (DESIGN.md, "The direction" and "How
// the page behaves"): three weights of line and no other; no mark moves through a false value (no transition or
// animation of a mark's geometry, no number that counts); the pen's numbers are the tokens'.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DRAW_MAX_MS, DRAW_MIN_MS, PEN_PACE } from "../src/lib/motion";

const SRC = join(import.meta.dirname, "..", "src");
const STYLES = join(SRC, "styles");

function files(dir: string, test: (name: string) => boolean): { name: string; text: string }[] {
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter(test)
    .map((name) => ({ name, text: readFileSync(join(dir, name), "utf8") }));
}

const sheets = files(STYLES, (f) => f.endsWith(".css"));
const components = files(join(SRC, "components"), (f) => f.endsWith(".tsx") || f.endsWith(".ts"));
const scripts = [...components, ...files(join(SRC, "lib"), (f) => f.endsWith(".ts") || f.endsWith(".tsx"))];

/** Each rule of a sheet: its selector and its declarations (comments removed; nested at-rules flattened). */
function rules(text: string): { selector: string; body: string }[] {
  const plain = text.replace(/\/\*[\s\S]*?\*\//g, "");
  const out: { selector: string; body: string }[] = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(plain))) out.push({ selector: (m[1] ?? "").trim(), body: m[2] ?? "" });
  return out;
}

/** The value of each declaration of a property in a rule's body (a value may run over several lines). */
function values(body: string, property: string): string[] {
  return [...body.matchAll(new RegExp(`(?:^|;|\\s)${property}\\s*:\\s*([^;]+)`, "g"))].map((m) =>
    (m[1] ?? "").replace(/\s+/g, " ").trim(),
  );
}

/** The three weights, as a token or as their value. */
const WEIGHT = /^(var\(--thread-[123]\)|0|1(px)?|1\.5(px)?|3(px)?)$/;

/** Marks that are not lines of the drawing, named by their selector: a step's glyph (its outline belongs to its
 *  shape, as a letter's stroke does), the halo of the ground that cuts a line behind a label or a thread, a hit area
 *  (transparent), the focus ring, and the pen (its wet stretch is the pen, not a line). */
const NOT_A_LINE = /glyph|halo|hit|focus|pen/;

describe("three weights of line", () => {
  it("sets every stroke of every stylesheet in one of the three weights", () => {
    const off: string[] = [];
    for (const { name, text } of sheets) {
      for (const rule of rules(text)) {
        // A label's halo (`paint-order: stroke`) is the ground cutting the lines behind its letters.
        if (NOT_A_LINE.test(rule.selector) || /paint-order:\s*stroke/.test(rule.body)) continue;
        for (const value of values(rule.body, "stroke-width")) {
          if (!WEIGHT.test(value)) off.push(`${name}: ${rule.selector} { stroke-width: ${value} }`);
        }
      }
    }
    expect(off).toEqual([]);
  });

  it("draws the figure components' strokes in the three weights", () => {
    const off: string[] = [];
    for (const { name, text } of files(join(SRC, "components", "figure"), (f) => f.endsWith(".tsx"))) {
      for (const m of text.matchAll(/strokeWidth=\{?"?([^"}\s]+)"?\}?/g)) {
        const value = m[1] ?? "";
        if (!WEIGHT.test(value)) off.push(`${name}: strokeWidth ${value}`);
      }
    }
    expect(off).toEqual([]);
  });

  it("holds the three weights and the context ink as tokens", () => {
    const tokens = readFileSync(join(STYLES, "tokens.css"), "utf8");
    expect(tokens).toMatch(/--thread-1: 1px;/);
    expect(tokens).toMatch(/--thread-2: 1\.5px;/);
    expect(tokens).toMatch(/--thread-3: 3px;/);
    expect(tokens).toMatch(/--thread-context: #7f858c;/);
    expect(tokens.match(/--thread-context: #6b727c;/g)).toHaveLength(2);
  });
});

/** The geometry of a mark: a change of one of these moves the mark through values it does not hold. */
const GEOMETRY = /(^|[\s,])(width|height|r|cx|cy|x|y|d|x1|x2|y1|y2|top|left|right|bottom|inset|all)(?=[\s,]|$)/;

/** What may change its size by a transition because it is layout, not a value: a row or a caption that opens and
 *  folds (its grid rows); the bar under the chosen tab and the pill of a segmented control, which follow the choice
 *  (a control, not a mark of a value). */
const LAYOUT = "grid-template-rows";
const LAYOUT_SELECTOR = /^\.(tabs__bar|segmented__pill)\b/;

/** The properties a rule's transitions move. */
function transitioned(body: string): string[] {
  const moved = values(body, "transition").flatMap((v) => v.split(",").map((p) => p.trim().split(" ")[0] ?? ""));
  const listed = values(body, "transition-property").flatMap((v) => v.split(",").map((p) => p.trim()));
  return [...moved, ...listed].filter((p) => p && !/^(none|var\()/.test(p) && p !== LAYOUT);
}

describe("no mark moves through a false value", () => {
  it("gives no transition to a mark's geometry in any stylesheet", () => {
    const moved: string[] = [];
    for (const { name, text } of sheets) {
      for (const rule of rules(text)) {
        if (rule.selector.split(",").every((part) => LAYOUT_SELECTOR.test(part.trim()))) continue;
        const geometry = transitioned(rule.body).filter((p) => GEOMETRY.test(` ${p} `));
        if (geometry.length) moved.push(`${name}: ${rule.selector} { ${geometry.join(", ")} }`);
      }
    }
    expect(moved).toEqual([]);
  });

  it("animates no mark's geometry by script, but an opened row's height", () => {
    const moved: string[] = [];
    for (const { name, text } of scripts) {
      for (const m of text.matchAll(/\.animate\(\s*\[([\s\S]*?)\]\s*,/g)) {
        const keyframes = m[1] ?? "";
        const keys = [...keyframes.matchAll(/([A-Za-z]+)\s*:/g)].map((k) => k[1] ?? "");
        const geometry = keys.filter((k) => /^(width|height|r|cx|cy|x|y|d|top|left)$/.test(k));
        if (geometry.length && !(name.endsWith("EndpointSection.tsx") && geometry.every((k) => k === "height")))
          moved.push(`${name}: ${geometry.join(", ")}`);
      }
    }
    expect(moved).toEqual([]);
  });

  it("counts no number up: no stylesheet animates a counter or a registered number", () => {
    for (const { name, text } of sheets) {
      expect(text, name).not.toMatch(/@property[^{]*\{[^}]*syntax:\s*"<(integer|number)>"/);
      expect(text, name).not.toMatch(/counter-(reset|increment|set)[^;]*var\(/);
    }
  });

  it("loops nothing but the hero and the masthead's wait", () => {
    const looping = sheets
      .filter(({ name }) => !["hero.css", "masthead.css"].includes(name))
      .filter(({ text }) => /\binfinite\b/.test(text.replace(/\/\*[\s\S]*?\*\//g, "")))
      .map(({ name }) => name);
    expect(looping).toEqual([]);
  });
});

describe("the pen's numbers", () => {
  it("are the tokens' (the script and the stylesheet agree)", () => {
    const tokens = readFileSync(join(STYLES, "tokens.css"), "utf8");
    expect(tokens).toContain(`--pen-pace: ${String(PEN_PACE)};`);
    expect(tokens).toContain(`--dur-draw-min: ${String(DRAW_MIN_MS)}ms;`);
    expect(tokens).toContain(`--dur-draw-max: ${String(DRAW_MAX_MS)}ms;`);
  });
});
