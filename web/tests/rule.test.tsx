// @vitest-environment jsdom
// The rule of releases (DESIGN.md, "The rule"): its marks for every graph recorded, at every width and for every kind
// of question, and the component a plate stands under: where it begins and ends, what it draws through the plate, and
// that it stays in view over a plate taller than the window.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { assemblyNames } from "../src/components/figure/assemblyNames";
import { gutterOf, ruleSpan } from "../src/components/figure/gutter";
import { textWidth } from "../src/components/figure/labels";
import { ReleaseRule, type ReleaseRuleProps, type RuleFrame } from "../src/components/figure/ReleaseRule";
import { releaseScale } from "../src/components/figure/releases";
import { assemblyLines, layoutRule, ruleHeight, widthOf, type RuleOptions } from "../src/components/figure/rule";
import { assemblyBands, type Band } from "../src/lib/assemblyBands";
import { crisp, STYLE, type LifeMark } from "../src/lib/life/marks";
import { datesOf, NO_DATES } from "../src/lib/releaseDates";
import { ORGANISMS, description, releasesResponse } from "./fixtures";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const dates = datesOf(releasesResponse());
const human = description("homo_sapiens");
const [FIRST, LAST] = [human.releases[0] ?? 0, human.releases[human.releases.length - 1] ?? 0];
const WIDTHS = [1552, 1232, 912, 736, 640, 358, 288];

type Text = Extract<LifeMark, { type: "text" }>;
type Upright = Extract<LifeMark, { type: "line" }>;
const textsOf = (marks: readonly LifeMark[]) => marks.filter((m): m is Text => m.type === "text");
const uprights = (marks: readonly LifeMark[]) =>
  marks.filter((m): m is Upright => m.type === "line" && m.x1 === m.x2 && m.role !== "axis");

function boxOf(mark: Text) {
  const width = widthOf(mark.text, mark.role);
  const x0 = mark.anchor === "middle" ? mark.x - width / 2 : mark.x;
  const rise = (STYLE[mark.role].size ?? 11) * 0.72;
  return { text: mark.text, role: mark.role, x0, x1: x0 + width, y0: mark.y - rise, y1: mark.y + rise * 0.3 };
}

/** A rule at a width of its plate, for a question. */
function ruleAt(graph: typeof human, width: number, question: Partial<RuleOptions> = {}) {
  const { x0, x1 } = ruleSpan(width, graph.releases.length);
  const scale = releaseScale(graph.releases, x0, x1);
  return { scale, ...layoutRule({ scale, bands: assemblyBands(graph), dates, ...question }) };
}

/** Every rule tried: each graph, each width, no question, each two releases of a few with their words, and a span. */
const tried = ORGANISMS.flatMap((organism) => {
  const graph = description(organism);
  const { releases } = graph;
  const some = [
    0,
    1,
    3,
    Math.floor(releases.length / 2),
    releases.length - 3,
    releases.length - 2,
    releases.length - 1,
  ];
  const at = [...new Set(some)].map((i) => releases[i] ?? 0);
  const last = releases[releases.length - 1] ?? 0;
  const questions: Partial<RuleOptions>[] = [
    {},
    { posts: [{ release: last, words: `read and asked at ${String(last)}` }] },
    ...at.flatMap((read) =>
      at
        .filter((asked) => asked !== read)
        .map((asked) => ({
          posts: [
            { release: read, words: `read at ${String(read)}` },
            { release: asked, words: `asked at ${String(asked)}: no gene` },
          ],
        })),
    ),
    ...at.map((first) => ({ band: { first, last: first, words: "July 2014, or up to a year later" } })),
  ];
  return WIDTHS.flatMap((width) =>
    questions.map((question) => ({
      name: `${organism} at ${String(width)} px, ${JSON.stringify(question)}`,
      graph,
      width,
      question,
      ...ruleAt(graph, width, question),
    })),
  );
});

describe("the rule's marks", () => {
  it("let no two texts touch, and keep each within the rule, for every graph, width and question", () => {
    const met: string[] = [];
    for (const { name, width, marks, scale } of tried) {
      const all = textsOf(marks).map(boxOf);
      all.forEach((a, i) => {
        // A release and its year stand under their tick at the rule's two ends too, and there within the figure.
        const [from, to] = a.role.startsWith("axis-") ? [0, width] : [scale.x0 - 0.5, scale.x1 + 0.5];
        if (a.x0 < from || a.x1 > to) met.push(`${name}: ${a.text} leaves the rule`);
        for (const b of all.slice(i + 1))
          if (a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1) met.push(`${name}: ${a.text} | ${b.text}`);
      });
    }
    expect(met).toEqual([]);
  });

  it("let no line of an assembly or of a post pass through a text, and none among the numbers", () => {
    const struck: string[] = [];
    for (const { name, marks, over, question } of tried) {
      const all = textsOf(marks).map(boxOf);
      for (const line of uprights(marks)) {
        expect(line.y2, name).toBeLessThanOrEqual(over.bottom);
        for (const b of all)
          if (line.x1 > b.x0 + 0.5 && line.x1 < b.x1 - 0.5 && line.y1 < b.y1 && line.y2 > b.y0)
            struck.push(`${name}: ${line.role} through ${b.text}`);
      }
      // Every post reaches the axis.
      for (const { release } of question.posts ?? []) {
        const x = ruleAtX(marks, release, question);
        expect(x, `${name}: the post of ${String(release)}`).toBe(true);
      }
    }
    expect(struck).toEqual([]);
  });

  /** Whether a post of the question ends on the axis (a post for each release asked). */
  function ruleAtX(marks: readonly LifeMark[], _release: number, question: Partial<RuleOptions>): boolean {
    const axis = marks.find((m): m is Upright => m.type === "line" && m.role === "axis" && m.y1 === m.y2);
    const ends = new Set(uprights(marks).flatMap((m) => (m.role === "post" && m.y2 === axis?.y1 ? [m.x1] : [])));
    return ends.size === question.posts?.length;
  }

  it("write the first and the last release always, a release of the question where it has room, each over its year", () => {
    for (const { name, graph, marks, scale } of tried) {
      const numbers = textsOf(marks).filter((m) => m.role === "axis-label" || m.role === "axis-asked");
      const years = textsOf(marks).filter((m) => m.role === "axis-year");
      const written = numbers.map((m) => Number(m.text));
      expect(written, name).toContain(graph.releases[0]);
      expect(written, name).toContain(graph.releases[graph.releases.length - 1]);
      expect(years, name).toHaveLength(numbers.length);
      numbers.forEach((number, i) => {
        expect(years[i]?.text, name).toBe(String(dates.get(Number(number.text))?.year));
        // One column, in the middle under its tick.
        expect(number.x, name).toBeCloseTo(scale.x(Number(number.text)));
        expect(years[i]?.x, name).toBe(number.x);
      });
    }
    const asked = textsOf(ruleAt(human, 1232, { posts: [{ release: 84, words: "read at 84" }] }).marks);
    expect(asked.find((m) => m.text === "84")?.role).toBe("axis-asked");
  });

  it("write a release Ensembl has not dated without a year", () => {
    const { marks } = ruleAt(human, 1232, { dates: NO_DATES });
    expect(textsOf(marks).some((m) => m.role === "axis-year")).toBe(false);
    expect(textsOf(marks).some((m) => m.text === String(FIRST))).toBe(true);
  });

  it("say two releases on one row where they have room, else on a row each", () => {
    const rows = (read: number) => {
      const posts = [
        { release: read, words: `read at ${String(read)}` },
        { release: LAST, words: `asked at ${String(LAST)}` },
      ];
      const { marks } = ruleAt(human, 1232, { posts });
      return new Set(textsOf(marks).flatMap((m) => (m.role === "post-words" ? [m.y] : []))).size;
    };
    expect(rows(84)).toBe(1);
    expect(rows(LAST - 4)).toBe(2);
  });

  it("wash a span from the first release's left edge to the last one's right, its words over it", () => {
    const { scale, marks, height } = ruleAt(human, 1232, { band: { first: 80, last: 84, words: "July 2015" } });
    const wash = marks.find((m) => m.type === "rect" && m.role === "range");
    if (wash?.type !== "rect") throw new Error("no span");
    expect(wash.x).toBeCloseTo(scale.x(80) - scale.step / 2);
    expect(wash.x + wash.width).toBeCloseTo(scale.x(84) + scale.step / 2);
    expect(wash.y + wash.height).toBe(height);
    const words = textsOf(marks).find((m) => m.role === "band-words");
    // Clear of the upright line it begins at.
    expect(words?.x).toBeCloseTo(wash.x + 4);
    expect(words?.y).toBeLessThan(wash.y);
  });

  it("say a span in its shorter words where the others are longer than the rule", () => {
    const band = {
      first: 71,
      last: 89,
      words: "from the month of April 2013 to the month of May 2017",
      brief: "2013 to 2017",
    };
    const said = (width: number) =>
      textsOf(ruleAt(human, width, { band }).marks).flatMap((m) => (m.role === "band-words" ? [m.text] : []));
    expect(said(1232)).toEqual([band.words]);
    expect(said(288)).toEqual([band.brief]);
  });

  it("begin the words over a span right of an assembly's line that would run through their first letters", () => {
    const bands = assemblyBands(human);
    const first = (bands[bands.length - 1]?.first ?? 0) - 1;
    for (const at of [first, first + 1]) {
      const { scale, marks } = ruleAt(human, 1232, { band: { first: at, last: at + 4, words: "July 2014" } });
      const line = assemblyLines(scale, bands).pop() ?? 0;
      const words = textsOf(marks).find((m) => m.role === "band-words");
      expect(words?.x).toBeGreaterThan(line);
      expect(words?.x).toBeLessThan(line + 10);
    }
  });

  it("leave the room asked for on the axis, and give their height before the plate is measured", () => {
    for (const question of [{}, { over: 60 }, { posts: [{ release: 84, words: "read at 84" }] }]) {
      const { over, height } = ruleAt(human, 1232, question);
      expect(over.bottom - over.top).toBe("over" in question ? 60 : 0);
      expect(ruleHeight(question)).toBe(height);
    }
  });

  it("stand on whole device pixels at ratios 1, 2 and 3", () => {
    const { marks } = ruleAt(human, 1232.6, { posts: [{ release: 84, words: "read at 84" }] });
    for (const dpr of [1, 2, 3]) {
      const edge = (v: number) => Math.abs((v - 0.5) * dpr - Math.round((v - 0.5) * dpr)) < 1e-6;
      for (const mark of marks.map((m) => crisp(m, dpr)))
        if (mark.type === "line")
          expect(edge(mark.x1 === mark.x2 ? mark.x1 : mark.y1), `${mark.role} at ${String(dpr)}`).toBe(true);
    }
  });
});

describe("the assemblies of a rule", () => {
  it("are the runs of serving_assembly, covering every release once", () => {
    for (const organism of ORGANISMS) {
      const graph = description(organism);
      const bands = assemblyBands(graph);
      const releases = [...graph.releases].sort((a, b) => a - b);
      expect(bands.flatMap((b) => releases.filter((r) => r >= b.first && r <= b.last))).toEqual(releases);
      for (const band of bands) {
        for (const r of releases.filter((x) => x >= band.first && x <= band.last))
          expect(graph.serving_assembly[String(r)]).toBe(band.assembly);
        expect(band.name).toBe(graph.assemblies.find((a) => a.assembly === band.assembly)?.name);
      }
    }
  });

  it("are named by one rule at every width: each whole and before the next line; the current always stands", () => {
    const bands: Band[] = [
      { assembly: 36, name: "NCBI36", first: 48, last: 54 },
      { assembly: 37, name: "GRCh37", first: 55, last: 75 },
      { assembly: 38, name: "GRCh38", first: 76, last: 115 },
    ];
    const releases = Array.from({ length: 68 }, (_, i) => 48 + i);
    for (const width of WIDTHS) {
      const { x0, x1 } = ruleSpan(width, releases.length);
      const scale = releaseScale(releases, x0, x1);
      const named = assemblyNames(bands, scale);
      expect(named.has("38-76"), String(width)).toBe(true);
      for (const band of bands) {
        const name = named.get(`${band.assembly}-${band.first}`);
        if (!name) continue;
        // Whole, from its own line to before the next.
        expect(name.text).toBe(band.name);
        expect(name.x).toBeGreaterThanOrEqual(scale.x(band.first - 0.5) - 1e-6);
        const end = band === bands[2] ? x1 : scale.x(band.last + 0.5) - 4;
        expect(name.x + textWidth(name.text), `${String(width)} ${band.name}`).toBeLessThanOrEqual(end);
      }
      // The first has no line of its own: it is named where its name fits before the next, as on a wide rule.
      expect(named.has("36-48"), String(width)).toBe(textWidth("NCBI36") + 4 <= scale.x(54.5) - x0);
    }
  });
});

describe("the scale of the rule", () => {
  it("draws the releases as equal columns, each release at the middle of its own", () => {
    const releases = Array.from({ length: 68 }, (_, i) => 48 + i);
    const scale = releaseScale(releases, 0, 680);
    expect(scale.step).toBe(10);
    expect(scale.x(47.5)).toBe(0);
    expect(scale.x(115.5)).toBe(680);
  });
});

describe("a plate under the rule", () => {
  let frame: RuleFrame | null = null;
  const ruled = (props: Partial<ReleaseRuleProps> = {}) =>
    render(
      <ReleaseRule graph={human} {...props}>
        {(given) => {
          frame = given;
          return <p>What is drawn</p>;
        }}
      </ReleaseRule>,
    ).container;
  /** The frame the plate's subject was given (a frame of 1,200 px: setup.ts). */
  const given = () => {
    if (!frame) throw new Error("nothing was drawn");
    return frame;
  };

  it("begins at the grid's third column, edge to edge under 768 px", () => {
    // The plate's frame is the column: 1232 px at 1440 (x 104 to 1336 on the page), 358 px on a phone of 390.
    const releases = human.releases.length;
    expect(104 + ruleSpan(1232, releases).x0).toBeCloseTo(313.3, 1);
    expect(gutterOf(358)).toBe(0);
    // An open end stands in from the edge by what half a year needs past the last tick, and by less than a pixel more.
    for (const [width, ends] of [
      [1232, 1],
      [358, 2],
    ] as const) {
      const { x0, x1 } = ruleSpan(width, releases);
      const scale = releaseScale(human.releases, x0, x1);
      const half = Math.ceil(widthOf("2026", "axis-year") / 2);
      const over = [width - scale.x(scale.last) - half, scale.x(scale.first) - half].slice(0, ends);
      for (const free of over) {
        expect(free, String(width)).toBeGreaterThanOrEqual(0);
        expect(free, String(width)).toBeLessThan(1.1);
      }
    }
    // Columns after the rule hold it: there it ends where they begin.
    expect(ruleSpan(1232, releases, { beside: 200 }).x1).toBe(1032);
    // The gutter is two of the twelve columns and their gaps, but never narrower than its labels need.
    expect(gutterOf(1552)).toBeCloseTo(2 * ((1552 - 11 * 24) / 12 + 24), 5);
    expect(gutterOf(720)).toBe(200);
    // The stylesheets' third axis is the same place (tokens.css).
    const tokens = readFileSync(join(import.meta.dirname, "..", "src", "styles", "tokens.css"), "utf8");
    expect(tokens).toContain("--axis-3: max(200px, (100% + var(--grid-gap)) / 6);");
    expect(tokens).toContain("--grid-gap: 24px;");
    ruled();
    expect(given()).toMatchObject({ width: 1200, gutter: gutterOf(1200) });
    expect(given().scale.releases).toEqual(human.releases);
  });

  it("keeps room for columns after it, and runs over the releases it is given", () => {
    ruled({ right: () => 240 });
    expect(given().scale.x1).toBe(960);
    expect(given().scale.x0).toBe(gutterOf(1200));
    const between = human.releases.filter((r) => r >= 75 && r <= 100);
    const { textContent } = ruled({ releases: between, left: () => 300 });
    expect(given().scale).toMatchObject({ first: 75, last: 100, x0: 300 });
    expect(textContent).not.toContain("NCBI36");
  });

  it("draws the lines of the assemblies and of the posts through the plate, but where the plate draws them itself", () => {
    const posts = [{ release: 84, words: "read at 84" }];
    const container = ruled({ posts });
    const lines = [...container.querySelectorAll(".rule__through line")];
    const changes = assemblyLines(given().scale, assemblyBands(human)).length;
    expect(changes).toBeGreaterThan(0);
    expect(lines).toHaveLength(changes + 1);
    expect(ruled({ posts, through: false }).querySelector(".rule__through")).toBeNull();
    const washed = ruled({ band: { first: 75, last: 79 } });
    expect(washed.querySelectorAll(".rule__through rect")).toHaveLength(1);
    expect(washed.querySelectorAll(".rule__through line")).toHaveLength(changes + 2);
  });

  it("draws what stands on the axis with its foot on it", () => {
    const over = { height: 40, draw: (at: RuleFrame) => <path d={`M${String(at.scale.x0)},40`} className="curve" /> };
    const container = ruled({ over });
    const { over: room } = ruleAt(human, 1200, { over: 40 });
    expect(container.querySelector(".curve")?.parentElement?.getAttribute("transform")).toBe(
      `translate(0 ${String(room.top)})`,
    );
  });

  it("stays in view over a plate taller than the window, and nowhere else", () => {
    const head = (container: HTMLElement) => container.querySelector(".rule__head")?.className;
    expect(head(ruled())).toBe("rule__head");
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(window.innerHeight);
    expect(head(ruled())).toBe("rule__head rule__head--stays");
    // A head that would take the window from its rows does not.
    expect(head(ruled({ over: { height: window.innerHeight / 2, draw: () => null } }))).toBe("rule__head");
  });
});
