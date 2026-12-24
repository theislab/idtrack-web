// The hand of the piece, read from every stylesheet, every component and page, and every canvas (DESIGN.md, "Colour"
// and "How the page behaves"): three weights of line and no other; a line is ink but for what the life line follows,
// asks and crosses, each in its one hue; no mark moves through a false value (no transition or animation of a mark's
// geometry or place, no number that counts).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { PEN_PACE } from "../src/lib/motion";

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
  const plain = text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/@import[^;]*;/g, "");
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
      // IDTrack's mark is drawn to its own design (Logo.tsx, logoPaths.ts).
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
 *  folds (its grid rows); the bar under the chosen tab and the ground of a segmented control, which follow the choice
 *  (a control, not a mark of a value). */
const LAYOUT = "grid-template-rows";
const LAYOUT_SELECTOR = /^\.(tabs__bar|segmented__chosen)\b/;

/** The controls whose own place or turn may move (none is a mark of a value): a chevron that turns, a button's press
 *  of 1 px, a key of the ways that goes down, the switch's knob, the masthead that slides away and back, and an arrow that nudges. */
const CONTROL_SELECTOR =
  /chevron|__mark\b|::before|::after|^\.button\b|switch__thumb|^\.mast\b|anatomy__go|^\.way-key\b/;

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

  it("calls no animation that has no keyframes", () => {
    const made = new Set(sheets.flatMap(({ text }) => [...text.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1])));
    const KEYWORD =
      /^(none|both|forwards|backwards|infinite|alternate|normal|reverse|paused|running|inherit|initial|unset|linear|ease|ease-in|ease-out|ease-in-out|!important|-?[\d.]+m?s?)$/;
    /** The names in a value of `animation`: its functions out first, since their arguments hold words and commas. */
    const called = (value: string) =>
      value
        .replace(/\b[\w-]+\([^()]*(\([^()]*\)[^()]*)*\)/g, "")
        .split(/[\s,]+/)
        .filter((word) => word && !KEYWORD.test(word));
    const missing = sheets.flatMap(({ name, text }) =>
      rules(text).flatMap(({ selector, body }) =>
        [...values(body, "animation"), ...values(body, "animation-name")]
          .flatMap(called)
          .filter((word) => !made.has(word))
          .map((word) => `${name}: ${selector} { ${word} }`),
      ),
    );
    expect(called("arrive var(--dur-1) var(--ease-out) both, 0.2s cubic-bezier(0, 0, 1, 1) leave")).toEqual([
      "arrive",
      "leave",
    ]);
    expect(missing).toEqual([]);
  });

  it("arrives once: an answer's block fades in by the one arrival, over its one duration", () => {
    const answerSheets = sheets.filter(({ name }) => /(answer|answer-head|evidence)\.css$/.test(name));
    expect(answerSheets).toHaveLength(3);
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

  it("loops nothing but the masthead's wait", () => {
    const looping = sheets
      .filter(({ name }) => name !== "masthead.css")
      .filter(({ text }) => /\binfinite\b/.test(text.replace(/\/\*[\s\S]*?\*\//g, "")))
      .map(({ name }) => name);
    expect(looping).toEqual([]);
  });
});

describe("the pen's pace", () => {
  it("is the tokens' (the script and the stylesheet agree)", () => {
    const tokens = readFileSync(join(STYLES, "tokens.css"), "utf8");
    expect(tokens).toContain(`--pen-pace: ${String(PEN_PACE)};`);
  });
});

/** A step's hue, as a token (`--hue-history` …) or as the hue a glyph's family sets (`--hue`, `--step`). */
const HUE = /var\(--(hue(-history|-event|-external|-handoff)?|step)\b/;

/** What may carry a hue in its stroke: a glyph and its swatch in a key, a mark of a step's value (the In words table's
 *  mark), the interface's confirmation tick (no drawing), in the life line the path IDTrack followed, the post of the
 *  name asked and the change of assembly, in the home's rings the one gene they follow, the point of its path in hand
 *  and their count of splits and merges, and that count again where the rings are a plate or laid flat: one hue for one thing.
 *  The drawings of the ways have the life line's marks at the size of a sign, and the dial the rule's assemblies. */
const HUED =
  /glyph|swatch|steps__mark|copied-check|^\.life-stroke--(history|asked|assembly|event)$|^\.rings__(run--fans|line|start|renamed path|bead \.rings__bead-line)$|^\.flat__fans$|^\.wd-(edge-asked|path|path-by|on|on-thin|read)$|^\.dial__assembly line$/;

describe("a line's hue", () => {
  it("is none, but for what the life line follows, asks and crosses", () => {
    const hued: string[] = [];
    for (const { name, text } of sheets) {
      for (const rule of rules(text)) {
        if (HUED.test(rule.selector)) continue;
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

describe("one underline and no other", () => {
  it("is the link's: solid, 1 px thick, in the quiet ink (full ink when pointed at); nothing is dotted, dashed or firmer under a word", () => {
    const faults: string[] = [];
    const firmer: string[] = [];
    for (const { name, text } of sheets) {
      for (const rule of rules(text)) {
        const shorthand = values(rule.body, "text-decoration").filter((v) => v.includes("underline"));
        if (!shorthand.length) {
          if (values(rule.body, "text-decoration-thickness").some((v) => v !== "1px")) firmer.push(rule.selector);
          continue;
        }
        if (
          !values(rule.body, "text-decoration-thickness").every((v) => v === "1px") ||
          !values(rule.body, "text-decoration-thickness").length
        )
          faults.push(`${name}: ${rule.selector}: thickness`);
        if (shorthand.some((v) => /dotted|dashed|wavy|double/.test(v))) faults.push(`${name}: ${rule.selector}: style`);
        const colours = [
          ...values(rule.body, "text-decoration-color"),
          ...shorthand.map((v) => v.replace(/underline|solid/g, "").trim()),
        ].filter(Boolean);
        if (colours.some((c) => !/^var\(--ink-[13]\)$/.test(c)))
          faults.push(`${name}: ${rule.selector}: ${colours.join(", ")}`);
      }
    }
    expect(faults).toEqual([]);
    expect(firmer).toEqual([]);
  });
});

describe("a plate's claim", () => {
  it("is at most 14 words with no closing full stop, in every claim written as a string", () => {
    const faults: string[] = [];
    let read = 0;
    for (const { name, text } of [...scripts, ...pages]) {
      for (const m of text.matchAll(/\b(?:claim=|const (?:[A-Z]+_)*CLAIM = )(?:"([^"]*)"|\{`([^`]*)`\})/g)) {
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

describe("the smallest letters", () => {
  it("stand in a drawing and on paper, never in a text, a table or a control", () => {
    const small = sheets.flatMap(({ name, text }) =>
      rules(text).flatMap(({ selector, body }) =>
        values(body, "font-size").includes("var(--text-2xs)") && name !== "print.css" ? [selector] : [],
      ),
    );
    const DRAWN =
      /^(\.rings__|\.dial__svg text$|\.way-drawing |\.rrow__sub$|\.notfound__lane-id$|\.docs-text .*::after$)/;
    expect(small.filter((selector) => !DRAWN.test(selector))).toEqual([]);
  });
});

describe("a figure's width", () => {
  it("is never flushed synchronously: flushSync is named by the router's page turn alone", () => {
    const named = scripts.filter(({ text }) => /\bflushSync\b/.test(text)).map(({ name }) => name);
    expect(named).toEqual(["router.ts"]);
  });
});

describe("what pointing darkens", () => {
  it("stands under the media query of a pointer that hovers, so that a tapped control returns to its look at rest", () => {
    const faults: string[] = [];
    for (const { name, text } of sheets) {
      // The rules and at-rules that hold the place being read, outermost first.
      const open: string[] = [];
      let head = "";
      for (const sign of text.replace(/\/\*[\s\S]*?\*\//g, "")) {
        if (sign === "{") {
          const selector = head.trim();
          if (selector.includes(":hover") && !open.some((h) => /hover:\s*hover/.test(h)))
            faults.push(`${name}: ${selector}`);
          open.push(selector);
        } else if (sign === "}") open.pop();
        head = /[{};]/.test(sign) ? "" : head + sign;
      }
    }
    expect(faults).toEqual([]);
  });
});

/** The texts of a module: its strings, the parts of its templates and what stands between its tags. */
function textsOf({ name, text }: { name: string; text: string }): string[] {
  const kind = name.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const found: string[] = [];
  const read = (node: ts.Node) => {
    if (ts.isJsxText(node) || ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node))
      found.push(ts.isJsxText(node) ? node.text.replaceAll("&apos;", "'") : node.text);
    ts.forEachChild(node, read);
  };
  read(ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true, kind));
  return found;
}

describe("the marks of print", () => {
  /** Where a straight mark is code or a name: the examples of code, the names of the fonts, and the plain text that a
   *  downloaded file says of itself. */
  const CODE = /(?:api\/code|ways\/requests|life\/inks|list\/export)\.ts$/;

  it("writes every apostrophe of the pages' own words as one of print", () => {
    const app = files(SRC, (f) => /\.tsx?$/.test(f) && !/generated|schema\.ts$/.test(f) && !CODE.test(f));
    expect(app.length).toBeGreaterThan(200);
    // What the page says before its code is there stands in the scripts of its own document.
    const html = readFileSync(join(SRC, "..", "index.html"), "utf8");
    const own = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(([, text = ""]) => ({
      name: "index.html",
      text,
    }));
    expect(own.length).toBeGreaterThan(0);
    const typed = [...app, ...own].flatMap((file) =>
      textsOf(file)
        .filter((text) => /(?<=[\p{L}\p{N}`)])'(?=[\p{L}\s.,;:!?)]|$)|^'(?=s\b)/u.test(text))
        .map((text) => `${file.name}: ${text.trim()}`),
    );
    expect(typed).toEqual([]);
  });
});
