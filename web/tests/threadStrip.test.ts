// @vitest-environment jsdom
// The 404's strip of threads is read from the api's data exactly: each id one level row for its whole life, the rows a
// release holds its ids alive; the strip draws whole device rows a pitch apart, curves in the context's ink, one knot of
// the event hue per fan drawn, the thread that ends the strongest; drawn again for print and at a new size alone.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LineagesResponse } from "../src/api/types";
import { createStrip, lineSampling, rowY, threadEnds, type StripFrame } from "../src/components/threadStrip";
import { devicePixels, type Inks } from "../src/components/figure/canvas";
import { layoutLineages, type LineageLayout } from "../src/lib/site/lineageLayout";
import { fixture } from "./fixtures";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const lineages: LineagesResponse = {
  organism: "sus_scrofa",
  content_digest: "0".repeat(64),
  releases: [10, 11, 12, 13],
  genes: 5,
  families: 3,
  ids: ["A", "B", "C", "D"],
  family_starts: [0, 2, 3],
  active: [[[10, 11]], [[12, 13]], [[10, 13]], [[11, 13]]],
  versions: [[11], [], [12, 13], []],
  edges: [[0, 1, 11, 12, 0.9]],
};

/** The ids alive at a release (by index), in the order of their rows. */
const alive = (layout: LineageLayout, k: number) =>
  layout.runs
    .flatMap((runs, id) => (runs.some(([a, b]) => a <= k && k <= b) ? [id] : []))
    .sort((p, q) => (layout.rows[p] ?? 0) - (layout.rows[q] ?? 0));

/** No two ids alive at one release stand on one row, and there are no more rows than the most ids alive at one release
 *  on each side of the centre line ask for. */
function expectLevelRows(layout: LineageLayout): void {
  let most = { up: 0, down: 0 };
  for (let k = 0; k < layout.releases.length; k++) {
    const rows = alive(layout, k).map((id) => layout.rows[id] ?? -1);
    expect(new Set(rows).size).toBe(rows.length);
    for (const row of rows) expect(row >= 0 && row < layout.widest).toBe(true);
    const up = rows.filter((row) => row + 0.5 < layout.widest / 2).length;
    most = { up: Math.max(most.up, up), down: Math.max(most.down, rows.length - up) };
  }
  expect(layout.widest).toBeLessThanOrEqual(most.up + most.down + 1);
}

/** A graph of `ids` single-id families: ids born at 10 or 12, some retired at 11. */
const crowd = (ids: number) =>
  layoutLineages({
    ...lineages,
    genes: ids,
    ids: Array.from({ length: ids }, (_, i) => `G${String(i)}`),
    family_starts: Array.from({ length: ids }, (_, i) => i),
    active: Array.from({ length: ids }, (_, i) => (i % 3 === 0 ? [[10, 11]] : i % 3 === 1 ? [[10, 13]] : [[12, 13]])),
    versions: Array.from({ length: ids }, (_, i) => (i % 7 === 0 ? [13] : [])),
    edges: [],
  });

/** A graph of one id `G0` (10 to 11) that Ensembl's mapping splits into `n - 1` ids (12 to 13). */
const split = (n: number) =>
  layoutLineages({
    ...lineages,
    genes: n,
    ids: Array.from({ length: n }, (_, i) => `G${String(i)}`),
    family_starts: [0],
    active: Array.from({ length: n }, (_, i) => (i === 0 ? [[10, 11]] : [[12, 13]])),
    versions: Array.from({ length: n }, () => []),
    edges: Array.from({ length: n - 1 }, (_, i) => [0, i + 1, 11, 12, null]),
  });

describe("the lineages' layout", () => {
  it("stands each id on one row for its whole life and holds only what the api says", () => {
    const layout = layoutLineages(lineages);
    expectLevelRows(layout);
    expect([0, 1, 2, 3].map((k) => alive(layout, k).sort((a, b) => a - b))).toEqual([
      [0, 2],
      [0, 2, 3],
      [1, 2, 3],
      [1, 2, 3],
    ]);
  });

  it("keeps an id continued by one other id on its row: one level line", () => {
    const layout = layoutLineages(lineages);
    // A (10 to 11) is continued one to one by B (12 to 13): B takes A's row.
    expect(layout.rows[1]).toBe(layout.rows[0]);
    expect(layout.edges).toEqual([{ source: 0, target: 1, from: 1, to: 2, fan: false }]);
  });

  it("sets the ids of a split on the free rows nearest their source's, and reuses the rows of ids retired", () => {
    const n = 12;
    const layout = split(n);
    expectLevelRows(layout);
    expect(layout.edges).toHaveLength(n - 1);
    expect(layout.edges.every((edge) => edge.fan)).toBe(true);
    // As many rows as ids alive at one release (G0 retires before its eleven ids are born): the eleven take G0's row
    // and the ten nearest it.
    expect(layout.widest).toBe(n - 1);
    const rows = Array.from({ length: n - 1 }, (_, i) => layout.rows[i + 1] ?? -1).sort((a, b) => a - b);
    expect(rows).toEqual(Array.from({ length: n - 1 }, (_, i) => i));
    expect(rows).toContain(layout.rows[0]);
    // Ids retired at 11 leave their rows to the ids born at 12: no more rows than the most alive.
    const many = crowd(300);
    expectLevelRows(many);
    expect(many.widest).toBeLessThanOrEqual(Math.max(...[0, 1, 2, 3].map((k) => alive(many, k).length)) + 1);
  });

  it("orders a cohort's families by a hash, never the api's order side by side", () => {
    // Twenty single-id families born at 10 and forty born together at 12, given in that order.
    const ids = 60;
    const layout = layoutLineages({
      ...lineages,
      genes: ids,
      ids: Array.from({ length: ids }, (_, i) => `G${String(i)}`),
      family_starts: Array.from({ length: ids }, (_, i) => i),
      active: Array.from({ length: ids }, (_, i) => (i < 20 ? [[10, 13]] : [[12, 13]])),
      versions: Array.from({ length: ids }, () => []),
      edges: [],
    });
    expectLevelRows(layout);
    const column = alive(layout, 3);
    const y = (i: number) => ((layout.rows[i] ?? 0) + 0.5) / layout.widest - 0.5;
    const upper = column.filter((i) => y(i) < 0);
    expect(upper.slice(-2).every((i) => i < 4)).toBe(false);
    // The ids of the first release stand nearest the centre line, those born later outside them.
    const reach = (from: number, to: number) =>
      Math.max(...column.filter((i) => i >= from && i < to).map((i) => Math.abs(y(i))));
    expect(reach(20, ids)).toBeGreaterThan(reach(0, 20));
  });

  it("holds the recorded families without a row too few, and none spare at the first release", () => {
    const families = [
      ["homo_sapiens", "lineage_of_merge"],
      ["homo_sapiens", "lineage_of_split_id"],
      ["homo_sapiens", "lineage_of_tp53"],
      ["sus_scrofa", "lineage_of_split_and_merge_back"],
    ] as const;
    for (const [organism, name] of families) {
      const layout = layoutLineages(JSON.parse(fixture(organism, name).raw) as LineagesResponse);
      layout.releases.forEach((release, k) => {
        const rows = alive(layout, k).map((id) => layout.rows[id] ?? 0);
        const extent = rows.length ? Math.max(...rows) - Math.min(...rows) + 1 : 0;
        // Each id alive holds a row of its own; the rows between are held free by ids retired or not yet made.
        expect(new Set(rows).size, `${name} at ${String(release)}`).toBe(rows.length);
        if (k === 0) expect(extent, name).toBe(rows.length);
      });
    }
  });
});

describe("a picture's canvas", () => {
  it("is backed by the device's own pixels, up to three to a CSS pixel, so that its hairlines are whole device pixels", () => {
    for (const ratio of [1, 2, 3]) {
      vi.stubGlobal("devicePixelRatio", ratio);
      expect(devicePixels(400, 160)).toEqual({ dpr: ratio, width: 400 * ratio, height: 160 * ratio });
    }
    vi.stubGlobal("devicePixelRatio", 4);
    expect(devicePixels(100, 10).dpr).toBe(3);
  });
});

/** The light theme's inks as the page's tokens give them. */
const lightInks = {
  ink: [14 / 255, 17 / 255, 22 / 255],
  context: [127 / 255, 133 / 255, 140 / 255],
  accent: [31 / 255, 79 / 255, 209 / 255],
  paper: [250 / 255, 250 / 255, 248 / 255],
  history: [47 / 255, 95 / 255, 208 / 255],
  event: [195 / 255, 74 / 255, 0],
  handoff: [0.75, 0.22, 0.6],
  external: [0, 0.5, 0.36],
  dark: false,
} as Inks;
const cssOf = (rgb: readonly number[]) => `rgb(${rgb.map((v) => Math.round(v * 255)).join(" ")})`;

/** What a strip writes on its canvas: each rectangle filled, each disc, each curve begun, with its colour. */
interface Mark {
  kind: "rect" | "disc" | "curve";
  colour: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A strip of `layout` whose canvas records its marks. */
function recorded(layout: LineageLayout, dpr: number, painted = vi.fn()) {
  vi.stubGlobal("devicePixelRatio", dpr);
  vi.stubGlobal(
    "Path2D",
    class {
      begun = 0;
      moveTo() {
        this.begun++;
      }
      bezierCurveTo() {
        return undefined;
      }
    },
  );
  const marks: Mark[] = [];
  let disc = { x: 0, y: 0, r: 0 };
  const state = { fillStyle: "", strokeStyle: "", lineWidth: 0 };
  const context = Object.assign(state, {
    fillRect: (x: number, y: number, w: number, h: number) =>
      marks.push({ kind: "rect", colour: state.fillStyle, x, y, w, h }),
    beginPath: () => undefined,
    arc: (x: number, y: number, r: number) => {
      disc = { x, y, r };
    },
    fill: () => marks.push({ kind: "disc", colour: state.fillStyle, x: disc.x, y: disc.y, w: disc.r, h: disc.r }),
    stroke: ({ begun }: { begun: number }) => {
      for (let i = 0; i < begun; i++)
        marks.push({ kind: "curve", colour: state.strokeStyle, x: 0, y: 0, w: state.lineWidth, h: 0 });
    },
  });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as never);
  const canvas = document.createElement("canvas");
  const strip = createStrip(canvas, layout, { strong: 0, painted });
  return { strip, marks, canvas };
}

/** The marks of a strip of `layout` in a frame `w` by `h` CSS px. */
function drawn(layout: LineageLayout, dpr: number, w: number, h: number): Mark[] {
  const { strip, marks } = recorded(layout, dpr);
  strip.resize(w, h, whole(w, h));
  marks.length = 0;
  strip.setColours(lightInks);
  strip.destroy();
  return marks;
}

const whole = (w: number, h: number): StripFrame => ({ left: 0, right: w, top: 0, bottom: h });

describe("the strip", () => {
  it("draws each id as one level hairline on a whole device row, the same rows 4 CSS px apart at every ratio", () => {
    const layout = crowd(3000);
    const every = lineSampling(layout, whole(800, 72));
    expect(every).toBe(Math.ceil((layout.widest * 4) / 72));
    const rowsAt = [1, 2, 3].map((dpr) => {
      const lines = drawn(layout, dpr, 800, 72).filter(
        (m) => m.kind === "rect" && m.colour === cssOf(lightInks.context),
      );
      for (const m of lines) {
        expect(m.h).toBe(1);
        expect(Number.isInteger(m.y)).toBe(true);
      }
      const rows = [...new Set(lines.map((m) => m.y))].sort((a, b) => a - b);
      for (let j = 1; j < rows.length; j++)
        expect((rows[j] ?? 0) - (rows[j - 1] ?? 0)).toBeGreaterThanOrEqual(4 * dpr - 1);
      return rows.length;
    });
    expect(new Set(rowsAt).size).toBe(1);
    // A strip with room for every id draws every id.
    expect(lineSampling(layoutLineages(lineages), whole(800, 72))).toBe(1);
  });

  it("draws the thread that ends the strongest: 3 px of ink, 1 px of the ground on each side", () => {
    for (const dpr of [1, 2, 3]) {
      const layout = layoutLineages(lineages);
      const marks = drawn(layout, dpr, 300, 60);
      const ink = marks.filter((m) => m.colour === cssOf(lightInks.ink));
      expect(ink.map((m) => [m.x, m.w, m.h])).toEqual([[0, 150 * dpr, 3 * dpr]]);
      const row = rowY(layout, whole(300, 60), 0) * dpr;
      expect(Math.abs((ink[0]?.y ?? 0) + 1.5 * dpr - row)).toBeLessThanOrEqual(dpr);
      expect(marks.find((m) => m.kind === "rect" && m.colour === cssOf(lightInks.paper))?.h).toBe(5 * dpr);
    }
  });

  it("puts hue only at a fan's knot, and draws the curves in the context's ink", () => {
    for (const dpr of [1, 2, 3]) {
      const marks = drawn(split(12), dpr, 800, 200);
      const colours = new Set(marks.map((m) => m.colour));
      expect(colours).toEqual(new Set([lightInks.context, lightInks.paper, lightInks.ink, lightInks.event].map(cssOf)));
      // The ten curves between rows: the eleventh id stands on G0's row.
      const curves = marks.filter((m) => m.kind === "curve");
      expect(curves).toHaveLength(10);
      expect(new Set(curves.map((m) => [m.colour, m.w].join()))).toEqual(new Set([`${cssOf(lightInks.context)},1`]));
      // One knot: a disc of the event hue, 2 CSS px, on a disc of the ground 1 px larger, drawn under it.
      const discs = marks.filter((m) => m.kind === "disc");
      expect(discs.map((d) => [d.colour, d.w])).toEqual([
        [cssOf(lightInks.paper), 3 * dpr],
        [cssOf(lightInks.event), 2 * dpr],
      ]);
    }
  });

  it("draws neither curve nor knot in a release gap narrower than 8 CSS px, nor two curves within the row pitch", () => {
    const kinds = (w: number, h: number) => drawn(split(12), 1, w, h).map((m) => m.kind);
    // Four releases in 18 px: 6 px a gap.
    expect(kinds(18, 200)).not.toContain("curve");
    expect(kinds(18, 200)).not.toContain("disc");
    // In 30 px the rows drawn are 4 px or more apart and the curves of the gap no closer.
    expect(kinds(800, 30).filter((kind) => kind === "curve").length).toBeLessThan(10);
  });

  it("draws, of the fans of a gap, those whose knots stand clear of one another", () => {
    // Forty families, each one id split into three, in one gap.
    const fans = 40;
    const sheaves = layoutLineages({
      ...lineages,
      genes: fans * 4,
      ids: Array.from({ length: fans * 4 }, (_, i) => `S${String(i)}`),
      family_starts: Array.from({ length: fans }, (_, f) => 4 * f),
      active: Array.from({ length: fans * 4 }, (_, i) => (i % 4 === 0 ? [[10, 11]] : [[12, 13]])),
      versions: Array.from({ length: fans * 4 }, () => []),
      edges: Array.from({ length: fans * 3 }, (_, e) => [
        4 * Math.floor(e / 3),
        4 * Math.floor(e / 3) + 1 + (e % 3),
        11,
        12,
        0.9,
      ]),
    });
    const knots = (h: number) =>
      drawn(sheaves, 1, 800, h)
        .filter((m) => m.kind === "disc" && m.colour === cssOf(lightInks.event))
        .map((m) => m.y)
        .sort((a, b) => a - b);
    expect(knots(1200)).toHaveLength(fans);
    const low = knots(120);
    expect(low.length).toBeGreaterThan(0);
    expect(low.length).toBeLessThan(fans);
    // Their discs and rings apart.
    for (let j = 1; j < low.length; j++) expect((low[j] ?? 0) - (low[j - 1] ?? 0)).toBeGreaterThanOrEqual(2 * (2 + 1));
  });

  it("ends a thread at the edge of its last release's place, for the cap a page sets there", () => {
    const layout = layoutLineages(lineages);
    // Releases 10 to 13 at 0, 100, 200, 300: release 11 spans 50 to 150; the last ends at the strip's edge.
    expect(threadEnds(layout, whole(300, 60), 11)).toEqual({ left: 50, right: 150 });
    expect(threadEnds(layout, whole(300, 60), 13)).toEqual({ left: 250, right: 300 });
  });

  it("is drawn once it has a size, again only where a new size could show, and in dark ink on white for print", () => {
    const painted = vi.fn();
    const { strip, marks, canvas } = recorded(split(4), 2, painted);
    strip.setColours(lightInks);
    strip.resize(0, 0, whole(0, 0));
    expect(marks).toEqual([]);
    expect(painted).not.toHaveBeenCalled();
    strip.resize(400, 160, whole(400, 160));
    // Its box is its CSS size whatever the page's style, its backing store the box times the device's ratio.
    expect([canvas.style.width, canvas.style.height, canvas.width, canvas.height]).toEqual([
      "400px",
      "160px",
      800,
      320,
    ]);
    const once = marks.length;
    strip.resize(400, 160, whole(400, 160));
    strip.resize(400.1, 160, whole(400.1, 160));
    expect(marks).toHaveLength(once);
    strip.resize(300, 160, whole(300, 160));
    expect(marks.length).toBeGreaterThan(once);
    marks.length = 0;
    window.dispatchEvent(new Event("beforeprint"));
    expect(marks.some((m) => m.colour === "rgb(255 255 255)")).toBe(true);
    expect(marks.some((m) => m.kind === "rect" && m.colour === "rgb(77 82 89)")).toBe(true);
    window.dispatchEvent(new Event("afterprint"));
    expect(marks.at(-1)?.colour).toBe(cssOf(lightInks.event));
    expect(painted).toHaveBeenCalledTimes(1);
    strip.destroy();
  });
});
