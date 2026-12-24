import { describe, expect, it } from "vitest";
import { assemblyBands } from "../src/lib/assemblyBands";
import { releaseScale } from "../src/components/figure/releases";
import { widthOf } from "../src/components/figure/rule";
import { ID_REACH, layoutLife, type LifeLayout } from "../src/lib/life/layout";
import { isId, STYLE, type LifeMark } from "../src/lib/life/marks";
import { lifeOfAnswer, lifeOfGene, lifeOfName, namesOf } from "../src/lib/life/model";
import { textWidth } from "../src/components/figure/labels";
import { COLUMN_GAP } from "../src/components/figure/ReleaseRule";
import { answerColumn } from "../src/components/answer/column";
import { endMarks, endsOf, lifeOfPage } from "../src/components/answer/ends";
import { answers, genePage } from "./lives";
import { SHEET } from "../src/lib/printing";
import type { GenesNamedResponse } from "../src/api/types";
import { description as describeOf } from "./fixtures";

const WIDTHS = [1376, 1232, 912, 736, 640, 358, 288];

type TextMark = Extract<LifeMark, { type: "text" }>;

interface Box {
  text: string;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

function boxOf(mark: TextMark): Box {
  const { size = 12, mono = false, weight = 400 } = STYLE[mark.role];
  const width = mono ? mark.text.length * size * 0.6 : textWidth(mark.text, size, "sans", weight);
  return { text: mark.text, x0: mark.x, x1: mark.x + width, y0: mark.y - size * 0.74, y1: mark.y + size * 0.22 };
}

const texts = (layout: LifeLayout) =>
  layout.marks.filter((m): m is TextMark => m.type === "text").map((mark) => boxOf(mark));

/** The graphs whose description is recorded beside their answers. */
const DESCRIBED = ["homo_sapiens", "mus_musculus", "sus_scrofa"];

const drawings = answers.flatMap(([name, result]) => {
  const organism = name.split("/")[0] ?? "";
  const life = lifeOfAnswer(result);
  if (!life || !DESCRIBED.includes(organism)) return [];
  const description = describeOf(organism);
  const { releases } = description;
  const bands = assemblyBands(description);
  // Under a rule of its own, which says its question, and as a row among rows, which says it itself.
  return WIDTHS.flatMap((width) =>
    [false, true].map((words) => ({
      name: `${name} at ${String(width)}${words ? ", with its words" : ""}`,
      width,
      life,
      layout: layoutLife(life, { width, releases, bands, words }),
    })),
  );
});

/** The press that copies an ID, after it (styles/answer-plate.css). */
const COPY = 18;
/** The type of a sheet of paper against the page's (`--text-sm` in styles/print.css and in tokens.css). */
const SHEET_TYPE = 10.5 / 13.5;

/** The same answers as the plates of their pages: the names as large as the height lets them be, and what is returned at
 *  the ends of the lines, which the page sets over the drawing as text and buttons of its own. */
const plates = answers.flatMap(([name, result]) => {
  const organism = name.split("/")[0] ?? "";
  const life = lifeOfPage(result);
  if (!life || !DESCRIBED.includes(organism)) return [];
  const description = describeOf(organism);
  const { releases } = description;
  const bands = assemblyBands(description);
  const database = result.no_target ? null : result.final_database;
  const { ends, room, only, rows } = endsOf(life, result, database);
  return [
    WIDTHS.map((width) => ({ width, paper: false })),
    Object.values(SHEET).map((width) => ({ width, paper: true })),
  ]
    .flat()
    .map(({ width, paper }) => {
      const column = answerColumn(width, rows);
      const layout = layoutLife(life, { width, releases, bands, answer: { column, room, paper } });
      const marks = endMarks(layout, ends, { result, database, only, column });
      const given = marks
        .filter((m): m is TextMark => m.type === "text")
        .map((mark) => {
          const box = boxOf(mark);
          // Words are mostly small letters, which take less than the estimate for any text, and an ID is set a little
          // closer; a sheet's type is smaller; and on the page what is copied has its press after it.
          const face = mark.role === "words" ? 0.9 : STYLE[mark.role].mono ? 0.58 / 0.6 : 1;
          const size = paper ? SHEET_TYPE : 1;
          const start = width - column + COLUMN_GAP;
          const copied = !paper && mark.role !== "words" && !mark.text.startsWith("of ");
          const x0 = start + (box.x0 - start) * size;
          return { ...box, x0, x1: x0 + (box.x1 - box.x0) * face * size + (copied ? COPY : 0) };
        });
      // Without a column they stand under their lines, each row at the drawing's right edge.
      const rowOf = ({ y0, y1 }: Box) => Math.floor((y0 + y1) / 2);
      const rights = new Map<number, number>();
      for (const box of given) rights.set(rowOf(box), Math.max(rights.get(rowOf(box)) ?? 0, box.x1));
      const placed = given.map((box) => {
        const by = column ? 0 : width - (rights.get(rowOf(box)) ?? 0);
        return { ...box, x0: box.x0 + by, x1: box.x1 + by };
      });
      return {
        name: `${name} at ${String(width)}, as its plate${paper ? " on paper" : ""}`,
        width,
        life,
        layout,
        placed,
      };
    });
});

/** Every text of every drawing, with what stands at the ends of a plate's lines. */
const sheets = [
  ...drawings.map((drawing) => ({ ...drawing, all: texts(drawing.layout), placed: [] as Box[] })),
  ...plates.map((plate) => ({ ...plate, all: [...texts(plate.layout), ...plate.placed] })),
];

/** The upright parts of what was followed. */
const followedUprights = (layout: LifeLayout) =>
  layout.marks.flatMap((m) =>
    m.type === "path" && m.role !== "record"
      ? [...m.d.matchAll(/(-?[\d.]+),(-?[\d.]+)V(-?[\d.]+)/g)].map(([, x, a, b]) => ({
          x: Number(x),
          y0: Math.min(Number(a), Number(b)),
          y1: Math.max(Number(a), Number(b)),
        }))
      : [],
  );

describe("the layout of a life", () => {
  it("lets no two texts touch, at any width", () => {
    const met: string[] = [];
    for (const { name, all } of sheets) {
      all.forEach((a, i) => {
        for (const b of all.slice(i + 1))
          if (a.x0 < b.x1 - 0.5 && b.x0 < a.x1 - 0.5 && a.y0 < b.y1 && b.y0 < a.y1)
            met.push(`${name}: ${a.text} | ${b.text}`);
      });
    }
    expect(met).toEqual([]);
  });

  it("sets no name of an answer larger than the page's title, which is smaller in a narrow window", () => {
    const largest = (narrow: boolean) =>
      Math.max(
        ...plates
          .filter(({ width }) => width < 700 === narrow)
          .flatMap(({ layout }) => layout.marks.map((m) => (m.type === "text" ? (STYLE[m.role].size ?? 0) : 0))),
      );
    expect([largest(false), largest(true)]).toEqual([40, 28]);
  });

  it("writes nothing in a gutter that other words have taken, in every frame that has one", () => {
    const own: string[] = [];
    for (const [name, result] of answers) {
      const organism = name.split("/")[0] ?? "";
      const life = lifeOfAnswer(result);
      if (!life || !DESCRIBED.includes(organism)) continue;
      const description = describeOf(organism);
      const given = { releases: description.releases, bands: assemblyBands(description), words: true };
      for (let width = 704; width <= 1240; width += 67) {
        const taken = layoutLife(life, { ...given, width, gutterTaken: true });
        expect(taken.gutter, String(width)).toBeGreaterThan(0);
        for (const box of texts(taken))
          expect(box.x0, `${name} at ${String(width)}: ${box.text}`).toBeGreaterThan(taken.gutter - 1);
        own.push(...texts(layoutLife(life, { ...given, width })).flatMap(({ x0, text }) => (x0 ? [] : [text])));
      }
    }
    // Without other words a gene's ID stands there.
    expect(own.some((text) => text.startsWith("ENS"))).toBe(true);
  });

  it("keeps every text inside the frame", () => {
    const out: string[] = [];
    for (const { name, width, layout, all } of sheets)
      for (const { text, x0, x1, y1 } of all)
        if (x0 < -0.5 || x1 > width + 1 || y1 > layout.height + 1) out.push(`${name}: ${text}`);
    expect(out).toEqual([]);
  });

  it("lets no upright line and no link pass through a text", () => {
    const struck: string[] = [];
    // What stands at the ends of a plate's lines has a ground of its own (styles/answer-plate.css).
    for (const { name, layout } of sheets) {
      const all = texts(layout);
      for (const mark of layout.marks) {
        if (mark.type !== "line" || mark.x1 !== mark.x2) continue;
        const [top, foot] = [Math.min(mark.y1, mark.y2), Math.max(mark.y1, mark.y2)];
        for (const b of all)
          if (mark.x1 > b.x0 + 0.5 && mark.x1 < b.x1 - 0.5 && top < b.y1 - 1 && foot > b.y0 + 1)
            struck.push(`${name}: ${mark.role} through ${b.text}`);
      }
      // A text over a link stands on a ground of its own, behind which the link passes.
      const grounds = layout.marks.filter((m) => m.type === "rect").filter((m) => m.role === "ground");
      for (const mark of layout.marks) {
        if (mark.type !== "path") continue;
        const xs = [...mark.d.matchAll(/(-?[\d.]+),(-?[\d.]+)V(-?[\d.]+)/g)].map((m) => m.slice(1, 4).map(Number));
        for (const [x = 0, y0 = 0, y1 = 0] of xs)
          for (const b of all)
            if (
              !grounds.some((g) => g.x < b.x0 && g.x + g.width > b.x1 && g.y < b.y1 && g.y + g.height > b.y0) &&
              x > b.x0 &&
              x < b.x1 &&
              Math.min(y0, y1) < b.y1 - 1 &&
              Math.max(y0, y1) > b.y0 + 1
            )
              struck.push(`${name}: a link through ${b.text}`);
      }
    }
    expect(struck).toEqual([]);
  });

  it("keeps the end of a name clear of the mark at which the next one begins", () => {
    const met: string[] = [];
    for (const { name, layout } of sheets)
      for (const mark of layout.marks) {
        if (mark.type !== "line" || mark.x1 !== mark.x2 || !/^(asked|name|beside)/.test(mark.role)) continue;
        const [top, foot] = [Math.min(mark.y1, mark.y2), Math.max(mark.y1, mark.y2)];
        for (const b of texts(layout))
          if (b.x0 < mark.x1 && b.x1 > mark.x1 - 2 && top < b.y1 - 1 && foot > b.y0 + 1)
            met.push(`${name}: ${b.text} | ${mark.role}`);
      }
    expect(met).toEqual([]);
  });

  it("holds every gene of the model, and every answer, at every width", () => {
    for (const { name, width, life, layout } of drawings) {
      const said = texts(layout).map((b) => b.text);
      life.lanes.forEach((lane, i) => {
        // On a phone an ID may have no room beside the paths that pass it: its lane's note says it.
        const passed = life.links.some(({ from, to }) => Math.min(from, to) <= i && i < Math.max(from, to));
        if (width < 400 && passed) return;
        expect(said, name).toContain(lane.gene);
        const [end] = lane.ends;
        if (end) expect(said, `${name} ${end.target}`).toContain(end.target);
      });
      expect(layout.points.filter((p) => p.of.type === "end").length, name).toBe(
        life.lanes.filter((l) => l.ends.length || l.aside).length,
      );
      expect(new Set(layout.points.map((p) => p.key)).size, name).toBe(layout.points.length);
    }
  });

  it("stands an answer's ID at its mark, or beside the path that passes there", () => {
    let beside = 0;
    for (const { name, life, layout } of drawings) {
      if (life.asked === null) continue;
      const x = layout.scale.x(life.asked);
      const paths = followedUprights(layout).map((p) => p.x);
      for (const mark of layout.marks) {
        if (mark.type !== "text" || (mark.role !== "end-name" && mark.role !== "aside-name")) continue;
        const { x0, x1, text } = boxOf(mark);
        if (Math.max(x0 - x, x - x1) <= 6) continue;
        beside += 1;
        expect(
          paths.some(
            (path) => (path > x1 && path - x1 < 14 && path <= x) || (path < x0 && x0 - path < 14 && path >= x),
          ),
          `${name}: ${text}`,
        ).toBe(true);
      }
    }
    expect(beside).toBeGreaterThan(0);
  });

  it("covers no path that was followed, by the ground of a text or by an answer in the column", () => {
    const cut: string[] = [];
    for (const { name, layout, placed: ends } of sheets) {
      // Under its line an answer stands before a path that goes on past it (answer-plate.css).
      const placed = ends.filter(({ x0 }) => x0 >= layout.scale.x1);
      const grounds = layout.marks.flatMap((m) =>
        m.type === "rect" && m.role === "ground"
          ? [{ text: "a ground", x0: m.x, x1: m.x + m.width, y0: m.y, y1: m.y + m.height }]
          : [],
      );
      for (const { x, y0, y1 } of followedUprights(layout))
        for (const b of [...grounds, ...placed])
          if (x > b.x0 && x < b.x1 && y0 < b.y1 && y1 > b.y0) cut.push(`${name}: ${b.text}`);
    }
    expect(cut).toEqual([]);
  });

  it("stands every answer at its own line, before the line of the next gene", () => {
    const strayed = plates.flatMap(({ name, life, layout }) =>
      life.lanes.flatMap(({ gene, ends }, i) => {
        const [y = 0, line = 0, next = Infinity] = [layout.ends[i], layout.lines[i], layout.lines[i + 1]];
        return !ends.length || (y >= line && y < next) ? [] : [`${name}: ${gene}`];
      }),
    );
    expect(strayed).toEqual([]);
  });

  it("begins every large word at a release of its name, and ends it before another name of the gene", () => {
    const wrong: string[] = [];
    let seen = 0;
    for (const { name, life, layout } of plates)
      for (const mark of layout.marks) {
        if (mark.type !== "text" || !mark.role.startsWith("symbol-") || !mark.of) continue;
        const { x0, x1, text } = boxOf(mark);
        const lane = life.lanes[Number(mark.of.split(":")[1])];
        const half = layout.scale.step / 2;
        const at = (releases: readonly (readonly [number, number])[]) =>
          releases.map(([a, b]) => [layout.scale.x(a) - half, layout.scale.x(b) + half] as const);
        const own = lane?.names.filter((run) => run.name === text) ?? [];
        const held = at(own.flatMap((run) => (run.asked ? [[run.from, run.to] as const] : run.named)));
        // The names drawn in the row beside it, each by its band.
        const next = layout.marks.flatMap((m) =>
          m.type === "rect" &&
          m.role === "name-band" &&
          m.of !== mark.of &&
          m.of?.split(":")[1] === mark.of?.split(":")[1]
            ? m.of?.split(":")[2] === text
              ? []
              : [m]
            : [],
        );
        seen += 1;
        if (!held.some(([a, b]) => x0 >= a && x0 < b)) wrong.push(`${name}: ${text} begins outside its releases`);
        if (next.some((m) => m.x < x1 && m.x + m.width > x0)) wrong.push(`${name}: ${text} runs into another name`);
      }
    expect(wrong).toEqual([]);
    expect(seen).toBeGreaterThan(0);
  });

  it("writes a name of a smaller drawing over releases that had it", () => {
    const wrong: string[] = [];
    for (const { name, life, layout } of drawings)
      for (const mark of layout.marks) {
        const [kind, lane] = mark.of?.split(":") ?? [];
        if (mark.type !== "text" || kind !== "name") continue;
        const { x0, x1, text } = boxOf(mark);
        const half = layout.scale.step / 2;
        const runs = life.lanes[Number(lane)]?.names.filter((run) => mark.of?.includes(`:${run.name}:`)) ?? [];
        if (!runs.some(({ from, to }) => x0 < layout.scale.x(to) + half && x1 > layout.scale.x(from) - half))
          wrong.push(`${name}: ${text}`);
      }
    expect(wrong).toEqual([]);
  });

  it("writes the identifier asked in the band of every gene whose symbol it was, where any size has the room", () => {
    const without: string[] = [];
    for (const { name, life, layout } of plates) {
      if (layout.words === null) continue;
      life.lanes.forEach((lane, i) => {
        const runs = lane.names.filter((run) => run.asked && run.named.length);
        const [run] = runs;
        if (!run) return;
        const said = layout.marks.filter(
          (m): m is TextMark => m.type === "text" && Boolean(m.of?.startsWith(`name:${String(i)}:${run.name}:`)),
        );
        const most = Math.max(...runs.flatMap((r) => r.named.map(([a, b]) => b - a + 1))) * layout.scale.step;
        const least = textWidth(run.name, 13.5, "sans", 400) + 40;
        const large = said.some((m) => m.role.startsWith("symbol-"));
        if (!large && most > least) without.push(`${name}: ${lane.gene} ${run.name}`);
      });
    }
    expect(without).toEqual([]);
  });

  it("stands two answers a finger's press apart where no column holds them", () => {
    const close = plates.flatMap(({ name, life, layout, placed }) => {
      if (name.endsWith("on paper") || placed.some(({ x0 }) => x0 > layout.scale.x1)) return [];
      const ends = life.lanes
        .flatMap((lane, i) => (lane.ends.length ? [layout.ends[i] ?? 0] : []))
        .sort((a, b) => a - b);
      return ends.some((y, i) => i > 0 && y - (ends[i - 1] ?? 0) < 40) ? [name] : [];
    });
    expect(close).toEqual([]);
  });

  it("stands the mark of an event below what a finger reaches of the gene ID over it", () => {
    let under = 0;
    const close = plates.flatMap(({ name, layout }) => {
      // Genes too many for words stand closer, and there the ID gives way (GeneLink.tsx).
      const worded = layout.marks.some(({ role }) => role === "node-words" || role === "words");
      if (name.endsWith("on paper") || layout.gutter || !worded) return [];
      const ids = layout.marks.filter((mark) => isId(mark));
      return layout.points
        .filter(({ of }) => of.type === "node")
        .filter(({ area }) =>
          ids.some((id) => {
            // The mark with its words, without the room about them.
            if (!("width" in area) || area.x + area.width - 6 < id.x) return false;
            if (area.x + 6 > id.x + widthOf(id.text, id.role)) return false;
            const past = area.y - id.y;
            under += Number(past > 0 && past < 40);
            return past > 0 && past < ID_REACH;
          }),
        )
        .map(({ key }) => `${name}: ${key}`);
    });
    expect(close).toEqual([]);
    expect(under).toBeGreaterThan(0);
  });

  it("writes its words in the sizes of its page: the title's, a section's, an ID's and a figure's text", () => {
    const sizes = (title: number) => [11, 13.5, 17, 22, title];
    const wrong = plates.flatMap(({ name, layout }) => {
      const title = layout.gutter ? 40 : 28;
      return layout.marks
        .flatMap((mark) => (mark.type === "text" ? [STYLE[mark.role].size ?? 0] : []))
        .filter((size) => !sizes(title).includes(size))
        .map((size) => `${name}: ${String(size)}`);
    });
    expect([...new Set(wrong)]).toEqual([]);
  });

  it("stands no name past a link from the band it names", () => {
    const past: string[] = [];
    for (const { name, layout } of drawings) {
      const uprights = layout.marks.flatMap((m) =>
        m.type === "path" ? [...m.d.matchAll(/([\d.]+),([\d.]+)V([\d.]+)/g)].map((v) => v.slice(1).map(Number)) : [],
      );
      for (const mark of layout.marks) {
        if (mark.type !== "text" || !mark.of?.startsWith("name:")) continue;
        const band = layout.points.find((p) => p.key === mark.of)?.area;
        if (!band || "d" in band) continue;
        const [box, left, right] = [boxOf(mark), band.x + 3, band.x + band.width - 3];
        for (const [x = 0, a = 0, b = 0] of uprights)
          if (
            Math.min(a, b) < mark.y &&
            Math.max(a, b) > mark.y - 9 &&
            ((box.x1 <= x && x <= left) || (box.x0 >= x && x >= right))
          )
            past.push(`${name}: ${mark.text}`);
      }
    }
    expect(past).toEqual([]);
  });

  it("ends a gene's line where a recorded link turns out of it or into it", () => {
    const nubs: string[] = [];
    for (const { name, life, layout } of drawings)
      for (const link of life.links) {
        if (link.kind !== "recorded" || link.entered <= link.left) continue;
        const lane = life.lanes[link.from];
        if (lane?.active.every(([, to]) => to !== link.left)) continue;
        const end = layout.scale.x(link.left);
        for (const m of layout.marks)
          if (
            m.type === "line" &&
            m.role === "gene" &&
            m.of === `lane:${String(link.from)}` &&
            m.x1 < end + 1 &&
            m.x2 > end + 0.5
          )
            nubs.push(name);
      }
    expect(nubs).toEqual([]);
  });

  it("says what joins two genes beside its line, but on the narrowest rules", () => {
    for (const { name, width, life, layout } of drawings) {
      if (width < 900) continue;
      const said = texts(layout).map((b) => b.text);
      for (const link of life.links)
        if (link.through)
          expect(
            said.some((t) => t.includes(link.through ?? "")),
            `${name} ${link.through}`,
          ).toBe(true);
    }
  });

  it("says a tie of genes beside them, but on the narrowest rule, and none of several entries of one gene", () => {
    for (const { name, width, life, layout } of drawings)
      if (life.entries > 1 && width > 300)
        expect(
          texts(layout).some((b) => b.text.startsWith("a tie")),
          name,
        ).toBe(life.returned > 1);
  });

  it("keeps the name asked in one row for as long as it names the gene, whatever it is of it", () => {
    let seen = 0;
    // Its band and its strip share the head of the row, or its foot where it stands over the bands.
    for (const { name, layout } of plates) {
      const rows = new Map<string, { head: Set<number>; foot: Set<number> }>();
      for (const m of layout.marks) {
        if (m.type !== "rect" || !["asked-band", "asked-strip"].includes(m.role) || !m.of) continue;
        const lane = m.of.split(":").slice(0, 2).join(":");
        const row = rows.get(lane) ?? { head: new Set(), foot: new Set() };
        row.head.add(m.y);
        row.foot.add(m.y + m.height);
        rows.set(lane, row);
      }
      for (const [lane, { head, foot }] of rows) expect(Math.min(head.size, foot.size), `${name}: ${lane}`).toBe(1);
      seen += rows.size;
    }
    expect(seen).toBeGreaterThan(0);
  });

  it("stands a release at one place, whatever is drawn on it", () => {
    const at = new Map<string, number>();
    for (const { name, width, layout } of drawings) {
      const organism = `${name.split("/")[0] ?? ""}|${String(width)}`;
      const x = layout.scale.x(100);
      expect(x, name).toBe(at.get(organism) ?? x);
      at.set(organism, x);
    }
  });

  it("draws a name's beginning whole, or not at all where the name is written over it", () => {
    const stumps: string[] = [];
    for (const { name, layout } of drawings)
      for (const m of layout.marks)
        if (m.type === "line" && (m.role === "name-post" || m.role === "asked-post") && m.y2 - m.y1 < 16)
          stumps.push(`${name}: ${String(m.y2 - m.y1)}`);
    expect(stumps).toEqual([]);
  });

  it("stands the circle in the square where an identifier is read and answered at one release", () => {
    let seen = 0;
    for (const { name, layout } of drawings) {
      const ends = layout.marks.flatMap((m) => (m.type === "rect" && m.role === "end" ? [m] : []));
      for (const m of layout.marks) {
        if (m.type !== "circle" || m.role !== "read") continue;
        const end = ends.find(
          (e) => Math.abs(e.x + e.width / 2 - m.cx) < 0.5 && Math.abs(e.y + e.height / 2 - m.cy) < 0.5,
        );
        if (end) seen += 1;
        expect(m.r * 2 < 10, name).toBe(Boolean(end));
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it("draws a gene's page on the same rule", () => {
    const life = lifeOfGene(genePage);
    const description = describeOf("homo_sapiens");
    if (!life) throw new Error("no life of the recorded page");
    const layout = layoutLife(life, { width: 1232, releases: description.releases, bands: assemblyBands(description) });
    expect(texts(layout).map((b) => b.text)).toContain(genePage.gene);
    expect(layout.marks.some((m) => m.role === "path" || m.role === "end")).toBe(false);
  });

  it("stands on the rule of the plate it is opened in", () => {
    const life = lifeOfGene(genePage);
    const { releases, ...graph } = describeOf("homo_sapiens");
    if (!life) throw new Error("no life of the recorded page");
    const bands = assemblyBands({ ...graph, releases });
    for (const gutter of [0, 160, 263]) {
      const on = { gutter, scale: releaseScale(releases, gutter, 1240) };
      const layout = layoutLife(life, { width: 1240, on, releases, bands });
      expect(layout.scale).toBe(on.scale);
      expect(layout.gutter).toBe(gutter);
      const left = layout.marks.flatMap((m) => (m.type === "rect" ? [m.x] : m.type === "line" ? [m.x1, m.x2] : []));
      expect(Math.min(...left)).toBeGreaterThanOrEqual(gutter - 1);
    }
  });

  it("never leaves out a gene's own symbol, also where the name pressed has taken the rows of an opened part", () => {
    const description = describeOf("homo_sapiens");
    const gene = "ENSG00000244731";
    const given: Parameters<typeof namesOf>[0] = {
      gene,
      active: [[56, 116]],
      versions: [],
      names: [{ name: "C4A", database: "HGNC Symbol", releases: [[61, 116]] }],
      asked: [[61, 116]],
      synonym: [
        [61, 61],
        [79, 116],
      ],
    };
    const life = lifeOfName("C4B", {
      last_release: 116,
      matches: [{ name: "C4B", gene: `${gene}.1`, database: "HGNC Symbol", synonym: false, releases: [62] }],
      lives: [given],
    });
    if (!life) throw new Error("no life of the name");
    const lanes = life.lanes.map((lane) => ({ ...lane, names: namesOf(given, "C4B", null) }));
    for (const width of WIDTHS) {
      const layout = layoutLife(
        { ...life, lanes },
        { width, releases: description.releases, bands: assemblyBands(description), nameRows: 2 },
      );
      const said = texts(layout).map(({ text }) => text);
      expect(said, String(width)).toEqual(expect.arrayContaining(["C4A", "C4B, a synonym"]));
    }
  });

  it("gives every symbol of an opened gene its row, however many the name pressed has taken", () => {
    const description = describeOf("homo_sapiens");
    const gene = "ENSG00000224389";
    const given: Parameters<typeof namesOf>[0] = {
      gene,
      active: [[55, 116]],
      versions: [],
      names: [
        { name: "C4B", database: "HGNC Symbol", releases: [[55, 116]] },
        { name: "STK19P", database: "HGNC Symbol", releases: [[56, 57]] },
        { name: "C4B_2", database: "HGNC Symbol", releases: [[73, 73]] },
      ],
      asked: [
        [55, 55],
        [64, 70],
        [76, 78],
      ],
      synonym: [
        [63, 63],
        [71, 71],
      ],
    };
    const life = lifeOfName("C4A", {
      last_release: 116,
      matches: [{ name: "C4A", gene: `${gene}.1`, database: "UniProtKB Gene Name", synonym: false, releases: [64] }],
      lives: [given],
    });
    if (!life) throw new Error("no life of the name");
    const lanes = life.lanes.map((lane) => ({ ...lane, names: namesOf(given, "C4A", null) }));
    for (const width of WIDTHS) {
      const layout = layoutLife(
        { ...life, lanes },
        { width, releases: description.releases, bands: assemblyBands(description), nameRows: 2 },
      );
      const said = texts(layout).map(({ text }) => text);
      // On the narrowest drawing the word of a symbol of one release has no place that touches its release.
      const symbols = ["C4B", "STK19P", ...(width < 600 ? [] : ["C4B_2"])];
      expect(said, String(width)).toEqual(expect.arrayContaining(["C4A", ...symbols]));
    }
  });

  it("says once in a lane that a name is only a synonym of the gene, however often it is", () => {
    const description = describeOf("homo_sapiens");
    const runs: [number, number][] = [
      [52, 57],
      [59, 60],
      [63, 91],
      [98, 98],
      [101, 116],
    ];
    const life = lifeOfName("Y_RNA", {
      last_release: 116,
      matches: runs.map(([from, to]) => ({
        name: "Y_RNA",
        gene: "ENSG00000199200.1",
        database: "HGNC Symbol",
        synonym: true,
        releases: Array.from({ length: to - from + 1 }, (_, i) => from + i),
      })),
      lives: [{ gene: "ENSG00000199200", active: [[48, 116]], versions: [], names: [], asked: runs, synonym: runs }],
    } as unknown as GenesNamedResponse);
    if (!life) throw new Error("no life of the name");
    for (const width of WIDTHS) {
      const layout = layoutLife(life, {
        width,
        releases: description.releases,
        bands: assemblyBands(description),
      });
      expect(texts(layout).filter((b) => b.text === "Y_RNA, a synonym")).toHaveLength(1);
      expect(layout.marks.filter((m) => m.role === "asked-line")).toHaveLength(runs.length);
    }
  });
});
