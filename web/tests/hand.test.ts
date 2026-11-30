// The hand of the piece, read from every stylesheet, every component and page, and every canvas (DESIGN.md, "The
// direction" and "How the page behaves"): three weights of line and no other; hue at the knots alone (a joining line,
// an arch, a fork, a column is ink); no mark moves through a false value (no transition or animation of a mark's
// geometry or place, no number that counts); the pen's numbers are the tokens'.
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
const pages = files(join(SRC, "pages"), (f) => f.endsWith(".tsx"));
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

  it("draws every component's and page's strokes in the three weights (an interface icon at a glyph's 1.5)", () => {
    const off: string[] = [];
    for (const { name, text } of [...components, ...pages].filter(({ name }) => name.endsWith(".tsx"))) {
      // The owner's mark is drawn to its own design (Logo.tsx, logoPaths.ts).
      if (name === "Logo.tsx") continue;
      for (const m of text.matchAll(/strokeWidth=\{?"?([^"}\s]+)"?\}?/g)) {
        const value = m[1] ?? "";
        if (!WEIGHT.test(value)) off.push(`${name}: strokeWidth ${value}`);
      }
    }
    expect(off).toEqual([]);
  });

  it("draws the canvases' lines in the three weights, times the device's pixel ratio", () => {
    const off: string[] = [];
    for (const { name, text } of scripts) {
      for (const m of text.matchAll(/lineWidth\s*=\s*([\d.]+)\s*(\*\s*dpr)?\s*;/g)) {
        const value = Number(m[1]);
        // A halo of the ground under a line (wider than the line it clears) is the paper, not a line.
        const halo = /paper|ground/.test(text.slice(Math.max(0, m.index - 120), m.index));
        if (![1, 1.5, 3].includes(value) && !halo) off.push(`${name}: lineWidth ${m[0]}`);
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

/** The geometry and the place of a mark: a change of one of these moves the mark through values it does not hold. */
const GEOMETRY =
  /(^|[\s,])(width|height|r|cx|cy|x|y|d|x1|x2|y1|y2|top|left|right|bottom|inset|all|transform|translate|scale|rotate)(?=[\s,]|$)/;

/** What may change its size by a transition because it is layout, not a value: a row or a caption that opens and
 *  folds (its grid rows); the bar under the chosen tab and the pill of a segmented control, which follow the choice
 *  (a control, not a mark of a value). */
const LAYOUT = "grid-template-rows";
const LAYOUT_SELECTOR = /^\.(tabs__bar|segmented__pill)\b/;

/** The controls whose own place or turn may move (none is a mark of a value): a chevron that turns, a button's press
 *  of 1 px, the switch's knob, the masthead that slides away and back and its round buttons, the load monitor's
 *  pill, an arrow that nudges, and a journeys row that unfolds into its lanes (the unfold the direction keeps, a
 *  disclosure, as an opened row's height is). */
const CONTROL_SELECTOR =
  /chevron|__mark\b|::before|::after|^\.button\b|switch__thumb|^\.mast\b|^\.mast__palette|theme-button|hero2__primary|anatomy__go|^\.jr-lane$/;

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
        const control = rule.selector.split(",").every((part) => CONTROL_SELECTOR.test(part.trim()));
        const geometry = transitioned(rule.body)
          .filter((p) => GEOMETRY.test(` ${p} `))
          .filter((p) => !(control && /^(transform|translate|scale|rotate)$/.test(p)));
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

  it("says of a mark only what its own figure draws: the reading's score line is not said to be the path figure's", () => {
    const reading = components.find(({ name }) => name.endsWith("ResultReading.tsx"));
    expect(reading).toBeDefined();
    expect(reading?.text).not.toMatch(/as in the figure/);
  });

  it("arrives once: an answer's block fades in by the one arrival, over its one duration", () => {
    const answerSheets = sheets.filter(({ name }) => /(answer|answer-head|result|evidence)\.css$/.test(name));
    expect(answerSheets.length).toBeGreaterThan(2);
    for (const { name, text } of answerSheets) {
      // No fade of its own: a keyframe that only brings opacity up from 0 is the site's `arrive`.
      for (const m of text.matchAll(/@keyframes\s+([\w-]+)\s*\{\s*from\s*\{\s*opacity:\s*0;?\s*\}\s*\}/g))
        expect(m[1], name).toBe("arrive");
      for (const m of text.matchAll(/animation:\s*arrive\s+([^\s;]+)/g)) expect(m[1], name).toBe("var(--dur-2)");
    }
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

/** A step's hue, as a token (`--hue-history` …) or as the hue a glyph's family sets (`--hue`, `--step`). */
const HUE = /var\(--(hue(-history|-event|-external|-handoff)?|step)\b/;

/** What may carry a step's hue in its stroke: a knot (a glyph, its swatch in a key), a mark of a step's value at its
 *  knot (the In words table's mark), and the interface's confirmation tick (no drawing). */
const KNOT = /glyph|swatch|steps__mark|copied-check/;

describe("hue at the knots alone", () => {
  it("strokes no line, arch, fork or column in a step's hue: those are ink", () => {
    const hued: string[] = [];
    for (const { name, text } of sheets) {
      for (const rule of rules(text)) {
        if (KNOT.test(rule.selector)) continue;
        for (const value of values(rule.body, "stroke")) if (HUE.test(value)) hued.push(`${name}: ${rule.selector}`);
      }
    }
    expect(hued).toEqual([]);
  });
});

describe("lighting never borrows the link's underline", () => {
  it("sets no text decoration on anything lit, in any stylesheet (a lit word darkens; a lit row takes a hairline)", () => {
    const underlined: string[] = [];
    for (const { name, text } of sheets) {
      for (const rule of rules(text)) {
        if (!/\[data-lit\b/.test(rule.selector)) continue;
        if (values(rule.body, "text-decoration(-line)?").some((v) => !/^none\b/.test(v)))
          underlined.push(`${name}: ${rule.selector}`);
      }
    }
    expect(underlined).toEqual([]);
  });
});

describe("two underlines and no other", () => {
  it("draws every underline 1 px thick; the link's solid one in the quiet ink (full ink when pointed at), never the pale rule's colour of the hint's dotted one", () => {
    const faults: string[] = [];
    for (const { name, text } of sheets) {
      for (const rule of rules(text)) {
        const shorthand = values(rule.body, "text-decoration").filter((v) => v.includes("underline"));
        if (!shorthand.length) continue;
        if (
          !values(rule.body, "text-decoration-thickness").every((v) => v === "1px") ||
          !values(rule.body, "text-decoration-thickness").length
        )
          faults.push(`${name}: ${rule.selector}: thickness`);
        if (shorthand.some((v) => v.includes("dotted"))) continue;
        const colours = [
          ...values(rule.body, "text-decoration-color"),
          ...shorthand.map((v) => v.replace(/underline|solid/g, "").trim()),
        ].filter(Boolean);
        if (colours.some((c) => !/^var\(--ink-[13]\)$/.test(c)))
          faults.push(`${name}: ${rule.selector}: ${colours.join(", ")}`);
      }
    }
    expect(faults).toEqual([]);
  });
});

describe("a plate's claim", () => {
  it("is at most 14 words with no closing full stop, in every claim written as a string", () => {
    const faults: string[] = [];
    let read = 0;
    for (const { name, text } of [...components, ...pages]) {
      for (const m of text.matchAll(/\bclaim=(?:"([^"]*)"|\{`([^`]*)`\})/g)) {
        const claim = (m[1] ?? m[2] ?? "").replace(/\$\{[^}]*\}/g, "x").trim();
        read += 1;
        if (claim.endsWith(".")) faults.push(`${name}: "${claim}" ends in a full stop`);
        if (claim.split(/\s+/).length > 14) faults.push(`${name}: "${claim}" is over 14 words`);
      }
    }
    expect(read).toBeGreaterThanOrEqual(5);
    expect(faults).toEqual([]);
  });
});

describe("hairlines in place of shadows", () => {
  it("gives no button, menu box, segmented pill, switch or Key a shadow: a box-shadow there is none or a hairline ring", () => {
    const shadowed: string[] = [];
    for (const { name, text } of sheets) {
      for (const rule of rules(text)) {
        if (!/\.(button|menu__trigger|segmented__|switch__|plate__key)/.test(rule.selector)) continue;
        for (const v of values(rule.body, "box-shadow"))
          if (!/^(none|(inset )?0 0 0 [\d.]+px [^,]+)$/.test(v)) shadowed.push(`${name}: ${rule.selector}: ${v}`);
      }
    }
    expect(shadowed).toEqual([]);
  });
});

describe("a figure's width", () => {
  it("is never flushed synchronously: flushSync is named by the router's page turn alone", () => {
    const named = scripts.filter(({ text }) => /\bflushSync\b/.test(text)).map(({ name }) => name);
    expect(named).toEqual(["router.ts"]);
  });
});
