// @vitest-environment jsdom
// The inner pages' lineage fields (an organism's strip and History field, Explore's fields of the graphs, the 404's
// ended thread) are read from the api's data exactly: each id one level row for its whole life, the rows a release
// holds its ids alive; the renderer draws whole device rows a pitch apart, curves in the context's ink, one knot of
// the event hue per fan drawn, ticks of the history hue; the reveal, the held drawing; the bands and strips.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LineagesResponse } from "../src/api/types";
import { fixture } from "./fixtures";
import { devicePixels, type Inks } from "../src/components/figure/canvas";
import {
  bandAt,
  bandLift,
  bandsPlace,
  createField,
  createStrip,
  fieldAt,
  fieldCounts,
  flatFrame,
  LINES_DRAWN,
  lineSampling,
  liftRows,
  rowPitch,
  ticksDrawn,
  pickAt,
  placeOf,
  fansWords,
  threadEnds,
  type FieldFrame,
} from "../src/components/explore/field";
import { DOT_FLOATS, EDGE_FLOATS, idAt, layoutLineages, type LineageLayout } from "../src/lib/explore/lineageLayout";

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const lineages: LineagesResponse = {
  organism: "sus_scrofa",
  content_digest: "0".repeat(64),
  releases: [10, 11, 12, 13],
  genes: 5,
  families: 3,
  focus_families: 1,
  ids: ["A", "B", "C", "D"],
  family_starts: [0, 2, 3],
  active: [[[10, 11]], [[12, 13]], [[10, 13]], [[11, 13]]],
  versions: [[11], [], [12, 13], []],
  edges: [[0, 1, 11, 12, 0.9]],
};

/** The rows a layout's ids hold are its data: each id's y the same at every release it is active at (its row's
 *  centre), never two ids alive at one release in one row, and as many rows as the most ids alive at one release on
 *  each side of the centre line. */
function expectLevelRows(layout: LineageLayout): void {
  const n = layout.releases.length;
  for (let i = 0; i < layout.shown; i++) {
    const ys = Array.from({ length: n }, (_, k) => layout.y[i * n + k] ?? Number.NaN).filter((v) => !Number.isNaN(v));
    if (!ys.length) continue;
    expect(new Set(ys).size).toBe(1);
    expect(ys[0]).toBeCloseTo(((layout.rows[i] ?? 0) + 0.5) / layout.widest - 0.5, 6);
  }
  let most = { up: 0, down: 0 };
  for (let k = 0; k < n; k++) {
    const rows = [...(layout.columns[k] ?? [])].map((i) => layout.rows[i] ?? -1);
    expect(new Set(rows).size).toBe(rows.length);
    expect(rows).toEqual([...rows].sort((a, b) => a - b));
    for (const r of rows) expect(r >= 0 && r < layout.widest).toBe(true);
    const up = rows.filter((r) => (r + 0.5) / layout.widest - 0.5 < 0).length;
    most = { up: Math.max(most.up, up), down: Math.max(most.down, rows.length - up) };
  }
  expect(layout.widest).toBeLessThanOrEqual(most.up + most.down + 1);
}

/** A graph of `ids` single-id families: ids born at 10 or 12, some retired at 11. */
const crowd = (ids: number) =>
  layoutLineages({
    ...lineages,
    genes: ids,
    focus_families: 0,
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
    focus_families: 0,
    active: Array.from({ length: n }, (_, i) => (i === 0 ? [[10, 11]] : [[12, 13]])),
    versions: Array.from({ length: n }, () => []),
    edges: Array.from({ length: n - 1 }, (_, i) => [0, i + 1, 11, 12, null]),
  });

describe("the lineages' layout", () => {
  it("stands each id on one row for its whole life, a release's rows its ids alive, and draws only what the api says", () => {
    const layout = layoutLineages(lineages);
    expectLevelRows(layout);
    // The column of each release holds exactly its active ids.
    expect(layout.columns.map((c) => [...c].sort())).toEqual([
      [0, 2],
      [0, 2, 3],
      [1, 2, 3],
      [1, 2, 3],
    ]);
    // A version mark per new version at a release the id is active at; the edge between the two ids of a family.
    expect(layout.counts.versions).toBe(3);
    expect(layout.dots.length).toBe(3 * DOT_FLOATS);
    expect(layout.counts.edges).toBe(1);
    expect(layout.counts.fans).toBe(0);
    expect(layout.focusIds).toBe(2);
    expect(layout.counts.families).toBe(3);
    expect(layout.counts.singles).toBe(2);
    // The id at a point is the id whose line is there.
    const k = 2;
    const id = layout.columns[k]?.[0] ?? -1;
    expect(idAt(layout, k / 3, layout.y[id * 4 + k] ?? Number.NaN)).toBe(id);
  });

  it("keeps an id continued by one other id on its row: one level line, the edge level", () => {
    const layout = layoutLineages(lineages);
    // A (10 to 11) is continued one to one by B (12 to 13): B takes A's row.
    expect(layout.rows[1]).toBe(layout.rows[0]);
    expect(layout.edges.length).toBe(EDGE_FLOATS);
    expect(layout.edges[1]).toBe(layout.edges[3]);
    expect(layout.edges[4]).toBe(0);
    expect([...layout.edgeRole]).toEqual([0]);
    expect([...layout.edgeIds]).toEqual([0, 1]);
  });

  it("sets the ids of a split on the free rows nearest their source's, and reuses the rows of ids retired", () => {
    const n = 12;
    const layout = split(n);
    expectLevelRows(layout);
    expect(layout.counts.fans).toBe(n - 1);
    expect([...layout.edgeRole].filter((r) => r === 1).length).toBe(2);
    // As many rows as ids alive at one release (G0 retires before its eleven ids are born): the eleven take G0's row
    // and the ten nearest it.
    expect(layout.widest).toBe(n - 1);
    const rows = Array.from({ length: n - 1 }, (_, i) => layout.rows[i + 1] ?? -1).sort((a, b) => a - b);
    expect(rows).toEqual(Array.from({ length: n - 1 }, (_, i) => i));
    expect(rows).toContain(layout.rows[0]);
    // Ids retired at 11 leave their rows to the ids born at 12: no more rows than the most alive.
    const many = crowd(300);
    expectLevelRows(many);
    expect(many.widest).toBeLessThanOrEqual(Math.max(...many.columns.map((c) => c.length)) + 1);
  });

  it("orders a cohort's families by a hash, never the api's order side by side", () => {
    // Twenty single-id families born at 10 (the showcase's the first four), and forty born together at 12.
    const ids = 60;
    const layout = layoutLineages({
      ...lineages,
      genes: ids,
      focus_families: 4,
      ids: Array.from({ length: ids }, (_, i) => `G${String(i)}`),
      family_starts: Array.from({ length: ids }, (_, i) => i),
      active: Array.from({ length: ids }, (_, i) => (i < 20 ? [[10, 13]] : [[12, 13]])),
      versions: Array.from({ length: ids }, () => []),
      edges: [],
    });
    expectLevelRows(layout);
    const n = layout.releases.length;
    const column = [...(layout.columns[3] ?? [])];
    const upper = column.filter((i) => (layout.y[i * n + 3] ?? 0) < 0);
    expect(upper.slice(-2).every((i) => i < 4)).toBe(false);
    // The ids of the first release stand nearest the centre line, those born later outside them.
    const reach = (from: number, to: number) =>
      Math.max(...column.filter((i) => i >= from && i < to).map((i) => Math.abs(layout.y[i * n + 3] ?? 0)));
    expect(reach(20, ids)).toBeGreaterThan(reach(0, 20));
  });
});

describe("a field's canvas", () => {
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

/** What a field writes on its canvases: each rectangle filled, each disc, each curve stroked, with the colour, the
 *  width and the alpha it is written in, and each copy of the drawing held onto the page's canvas. */
interface Mark {
  kind: "rect" | "disc" | "curve";
  colour: string;
  alpha: number;
  x: number;
  y: number;
  w: number;
  h: number;
}
function recorder() {
  const marks: Mark[] = [];
  const kinds: string[] = [];
  const context = (canvas: HTMLCanvasElement, copied?: (to: number) => void) => {
    let path: { x: number; y: number; r: number }[] = [];
    const state = { fillStyle: "", strokeStyle: "", lineWidth: 1, globalAlpha: 1 };
    return Object.assign(state, {
      canvas,
      setTransform: () => undefined,
      clearRect: () => undefined,
      fillRect: (x: number, y: number, w: number, h: number) =>
        marks.push({ kind: "rect", colour: state.fillStyle, alpha: state.globalAlpha, x, y, w, h }),
      beginPath: () => {
        path = [];
      },
      arc: (x: number, y: number, r: number) => path.push({ x, y, r }),
      fill: () => {
        for (const p of path)
          marks.push({
            kind: "disc",
            colour: state.fillStyle,
            alpha: state.globalAlpha,
            x: p.x,
            y: p.y,
            w: p.r,
            h: p.r,
          });
      },
      stroke: () =>
        marks.push({
          kind: "curve",
          colour: state.strokeStyle,
          alpha: state.globalAlpha,
          x: 0,
          y: 0,
          w: state.lineWidth,
          h: 0,
        }),
      drawImage: (...args: unknown[]) => copied?.(Number(args[3])),
    });
  };
  vi.stubGlobal(
    "Path2D",
    class {
      moveTo() {
        curvesBegun.count++;
      }
      bezierCurveTo() {
        return undefined;
      }
    },
  );
  return {
    marks,
    asked: () => kinds,
    context: (canvas: HTMLCanvasElement, copied?: (to: number) => void) => {
      kinds.push("2d");
      return context(canvas, copied);
    },
  };
}

/** The curves begun on the renderer's paths since the last reset (each curve a `moveTo`). */
const curvesBegun = { count: 0 };

const frames = () => {
  let raf = 0;
  let clock = 0;
  vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => {
    raf++;
    return setTimeout(() => {
      clock += 16;
      f(clock);
    }, 16) as unknown as number;
  });
  vi.stubGlobal("cancelAnimationFrame", (h: number) => clearTimeout(h));
  return () => raf;
};

/** The marks a field of `layout` writes in `frame` at a device ratio, drawn at once. */
function drawn(
  layout: LineageLayout,
  frame: FieldFrame,
  dpr: number,
  w = 800,
  h = 200,
  how: { knot?: number; ticks?: boolean } = {},
): Mark[] {
  vi.stubGlobal("devicePixelRatio", dpr);
  const record = recorder();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (
    this: HTMLCanvasElement,
    kind: string,
  ) {
    return kind === "2d" ? record.context(this) : null;
  } as never);
  const field = createField(document.createElement("canvas"), layout, {
    reduced: true,
    ...how,
  });
  field.setColours(lightInks);
  field.resize(w, h, frame);
  field.destroy();
  vi.restoreAllMocks();
  return record.marks;
}

describe("the lineages' field", () => {
  const frame: FieldFrame = { far: { x: 40, top: 600, bottom: 760 }, near: { x: 1400, top: 600, bottom: 760 } };

  it("lies square on: the releases evenly from the frame's left to its right, the ids between its edges", () => {
    expect(placeOf(frame, 0, -0.5)).toEqual({ x: 40, y: 600 });
    expect(placeOf(frame, 0, 0.5).y).toBeCloseTo(760);
    expect(placeOf(frame, 1, -0.5).x).toBeCloseTo(1400);
    const gap = (u: number) => placeOf(frame, u + 0.1, 0).x - placeOf(frame, u, 0).x;
    expect(gap(0)).toBeCloseTo(gap(0.8));
    for (const [x, y] of [
      [0.25, -0.3],
      [0.8, 0.45],
    ] as const) {
      const p = placeOf(frame, x, y);
      const back = fieldAt(frame, p.x, p.y);
      expect(back.x).toBeCloseTo(x);
      expect(back.y).toBeCloseTo(y);
    }
  });

  it("draws each id drawn as one level hairline on a whole device row, the same rows 4 CSS px apart at every ratio", () => {
    const layout = crowd(3000);
    const low = flatFrame(0, 800, 0, 72);
    const k = lineSampling(layout, low);
    expect(k).toBe(Math.ceil((layout.widest * 4) / 72));
    const rowsAt: number[][] = [];
    for (const dpr of [1, 2, 3]) {
      const lines = drawn(layout, low, dpr, 800, 72).filter(
        (m) => m.kind === "rect" && m.colour === cssOf(lightInks.context),
      );
      // One device pixel high, on whole device rows, in the context's ink at full alpha.
      for (const m of lines) {
        expect(m.h).toBe(1);
        expect(Number.isInteger(m.y)).toBe(true);
        expect(m.alpha).toBe(1);
      }
      const rows = [...new Set(lines.map((m) => m.y))].sort((a, b) => a - b);
      for (let j = 1; j < rows.length; j++)
        expect((rows[j] ?? 0) - (rows[j - 1] ?? 0)).toBeGreaterThanOrEqual(4 * dpr - 1);
      // The same rows at every ratio: their CSS rows, rounded, are the same.
      rowsAt.push(rows.map((y) => Math.round(y / dpr)));
    }
    expect(rowsAt[1]?.length).toBe(rowsAt[0]?.length);
    expect(rowsAt[2]?.length).toBe(rowsAt[0]?.length);
    // Every row drawn holds each id of that row: the ids drawn are the counts said.
    const counts = fieldCounts(layout, low);
    expect(counts.every).toBe(k);
    expect(counts.drawn).toBe([...layout.rows].filter((r) => r >= 0 && r % k === 0).length);
    expect(counts.drawn).toBeLessThan(layout.shown);
    // A field with room for every id draws every id.
    const few = layoutLineages(lineages);
    expect(lineSampling(few, low)).toBe(1);
    expect(fieldCounts(few, low).drawn).toBe(few.shown);
    expect(LINES_DRAWN).toContain("4 pixels");
  });

  it("puts hue only at a fan's knot and the ticks of history; curves in the context's ink, opaque, one px wide", () => {
    const layout = split(12);
    const tall = flatFrame(0, 800, 0, 200);
    for (const dpr of [1, 2, 3]) {
      const marks = drawn(layout, tall, dpr);
      const colours = new Set(marks.map((m) => m.colour));
      for (const c of colours)
        expect([lightInks.context, lightInks.paper, lightInks.event, lightInks.history].map(cssOf)).toContain(c);
      expect(marks.every((m) => m.alpha === 1)).toBe(true);
      const curves = marks.filter((m) => m.kind === "curve");
      expect(curves.length).toBe(1);
      expect(curves[0]?.colour).toBe(cssOf(lightInks.context));
      expect(curves[0]?.w).toBe(1);
      // One knot: a disc of the event hue, 2 CSS px, on a disc of the ground one device px larger, drawn under it.
      const discs = marks.filter((m) => m.kind === "disc");
      expect(discs.map((d) => d.colour)).toEqual([cssOf(lightInks.paper), cssOf(lightInks.event)]);
      expect(discs[1]?.w).toBe(2 * dpr);
      expect(discs[0]?.w).toBe(3 * dpr);
      expect(fieldCounts(layout, tall)).toMatchObject({ fans: 1, fansDrawn: 1 });
    }
    // A continuation is a tick of the history hue on its line, at the boundary of its releases.
    const one = drawn(layoutLineages(lineages), flatFrame(0, 300, 0, 300), 1, 300, 300);
    const ticks = one.filter((m) => m.kind === "rect" && m.colour === cssOf(lightInks.history));
    expect(ticks.some((t) => Math.abs(t.x + t.w / 2 - 150) <= 1)).toBe(true);
    for (const t of ticks) expect(t.h).toBeLessThanOrEqual(5);
  });

  it("marks new versions only where the lines drawn are 6 CSS px apart or more, at every ratio alike", () => {
    const layout = layoutLineages(lineages);
    const versions = (frame: FieldFrame, dpr: number, h: number) =>
      drawn(layout, frame, dpr, 300, h).filter(
        (m) =>
          m.kind === "rect" &&
          m.colour === cssOf(lightInks.history) &&
          m.h === Math.round(5 * dpr) &&
          Math.abs(m.x / dpr + m.w / dpr / 2 - 150) > 2,
      );
    for (const dpr of [1, 2, 3]) {
      // Three ids a row each: 3 rows of 6 px or more, the versions ticked, 5 CSS px high, at least one device px wide.
      const tall = versions(flatFrame(0, 300, 0, 60), dpr, 60);
      expect(tall.length).toBeGreaterThan(0);
      for (const t of tall) expect(t.w).toBeGreaterThanOrEqual(1);
      expect(ticksDrawn(layout, flatFrame(0, 300, 0, 60))).toBeGreaterThan(0);
      // 3 rows in 12 px: 4 px apart, no version ticked at any ratio.
      expect(versions(flatFrame(0, 300, 0, 12), dpr, 12)).toEqual([]);
      // A figure whose Key names no tick (the 404's) draws none.
      const none = drawn(layout, flatFrame(0, 300, 0, 60), dpr, 300, 60, { ticks: false });
      expect(none.filter((m) => m.colour === cssOf(lightInks.history))).toEqual([]);
    }
  });

  it("draws, of the fans of a gap, those whose knots stand clear of one another, and says how many", () => {
    // Forty families, each one id split into three, in one gap.
    const fans = 40;
    const sheaves = layoutLineages({
      ...lineages,
      genes: fans * 4,
      focus_families: 0,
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
    const tall = flatFrame(0, 800, 0, 1200);
    const low = flatFrame(0, 800, 0, 120);
    expect(fieldCounts(sheaves, tall)).toMatchObject({ fans, fansDrawn: fans });
    const counts = fieldCounts(sheaves, low);
    expect(counts.fansDrawn).toBeLessThan(fans);
    expect(counts.fansDrawn).toBeGreaterThan(0);
    const knots = drawn(sheaves, low, 1, 800, 120).filter(
      (m) => m.kind === "disc" && m.colour === cssOf(lightInks.event),
    );
    expect(knots.length).toBe(counts.fansDrawn);
    // No two knots touch: their discs and rings apart.
    const ys = knots.map((k) => k.y).sort((a, b) => a - b);
    for (let j = 1; j < ys.length; j++) expect((ys[j] ?? 0) - (ys[j - 1] ?? 0)).toBeGreaterThanOrEqual(2 * (2 + 1));
    // Said in one sentence with the sums, never once a gap.
    expect(fansWords(counts)).toBe(
      `${String(counts.fansDrawn)} of the ${String(fans)} fans are drawn: at each release gap the largest whose knots stand clear of one another on the rows drawn`,
    );
  });

  it("lifts a family as hairlines a row pitch apart at most one device row each, the id lifted the strongest", () => {
    // One id split into 80: a family whose rows stand closer than the pitch in a low field.
    const family = split(81);
    const low = flatFrame(0, 800, 0, 72);
    const rows = liftRows(family, low, 0);
    expect(rows[0]).toBe(0);
    expect(rows.length).toBeLessThan(81);
    const ys = rows.map((i) => placeOf(low, 0, ((family.rows[i] ?? 0) + 0.5) / family.widest - 0.5).y);
    // Rows kept are a pitch apart (an id on a kept row follows its id in time, so a row may come twice).
    const sorted = [...new Set(ys)].sort((a, b) => a - b);
    for (let j = 1; j < sorted.length; j++)
      expect((sorted[j] ?? 0) - (sorted[j - 1] ?? 0)).toBeGreaterThanOrEqual(rowPitch(family, low) - 1e-9);
    // In a tall field every relative is kept.
    expect(liftRows(family, flatFrame(0, 800, 0, 81 * 6), 0)).toHaveLength(81);
  });

  it("draws no curve in a release gap narrower than 8 CSS px, and never two curves within the row pitch", () => {
    const layout = split(12);
    // Four releases in 18 px: 6 px a gap; a fan is drawn whole or not at all, so neither its curves nor its knot.
    curvesBegun.count = 0;
    const narrow = drawn(layout, flatFrame(0, 18, 0, 200), 1, 18, 200);
    expect(curvesBegun.count).toBe(0);
    const knots = narrow.filter((m) => m.kind === "disc" && m.colour === cssOf(lightInks.event));
    expect(knots).toHaveLength(0);
    // Wide enough, the fan's knot stands where its curves meet.
    const wide = drawn(layout, flatFrame(0, 800, 0, 200), 1, 800, 200);
    expect(wide.filter((m) => m.kind === "disc" && m.colour === cssOf(lightInks.event))).toHaveLength(1);
    // The ten curves between rows (the eleventh id continues G0 on its row) a row apart, all drawn.
    curvesBegun.count = 0;
    drawn(layout, flatFrame(0, 800, 0, 200), 1, 800, 200);
    expect(curvesBegun.count).toBe(10);
    // In a field of 30 px the rows are 4 px or more apart and the curves of the gap no closer.
    curvesBegun.count = 0;
    drawn(layout, flatFrame(0, 800, 0, 30), 1, 800, 30);
    expect(curvesBegun.count).toBeLessThan(10);
  });

  it("ends a thread at the edge of its last release's place, for the cap a page sets there", () => {
    const layout = layoutLineages(lineages);
    const frame = flatFrame(0, 300, 0, 60);
    // Releases 10 to 13 at 0, 100, 200, 300: release 11 spans 50 to 150; the last ends at the field's edge.
    expect(threadEnds(layout, frame, 11)).toEqual({ left: 50, right: 150 });
    expect(threadEnds(layout, frame, 13)).toEqual({ left: 250, right: 300 });
  });
});

describe("the lineages' drawing on its canvas", () => {
  it("is drawn once it is inked and has a size, shown along time once, then held", () => {
    vi.useFakeTimers();
    frames();
    const shown: number[] = [];
    const record = recorder();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (
      this: HTMLCanvasElement,
      kind: string,
    ) {
      return kind === "2d" ? record.context(this, (to) => shown.push(to)) : null;
    } as never);
    vi.stubGlobal("devicePixelRatio", 1);
    const painted = vi.fn();
    // A split, so that a knot's ring of the ground is drawn.
    const field = createField(document.createElement("canvas"), split(4), { reduced: false, painted });
    expect(field.mode).toBe("canvas2d");
    field.setColours(lightInks);
    vi.advanceTimersByTime(500);
    expect(shown).toEqual([]);
    field.resize(800, 400, flatFrame(10, 790, 10, 390));
    vi.advanceTimersByTime(5000);
    expect(painted).toHaveBeenCalledTimes(1);
    expect(shown.at(-1)).toBe(800);
    expect(shown).toEqual([...shown].sort((a, b) => a - b));
    // Held once drawn: no size (its tab hidden), the same size and place, or a change smaller than half a device pixel
    // draws nothing again.
    const before = shown.length;
    field.resize(0, 0, flatFrame(0, 0, 0, 0));
    field.resize(800, 400, flatFrame(10, 790, 10, 390));
    field.resize(800.2, 400, flatFrame(10.2, 790.2, 10, 390));
    field.resize(800, 400, flatFrame(10, 790, 10, 390));
    vi.advanceTimersByTime(5000);
    expect(shown.length).toBe(before);
    // Once shown, a new size is drawn again at once, whole.
    field.resize(600, 400, flatFrame(10, 590, 10, 390));
    expect(shown.at(-1)).toBe(600);
    expect(shown.length).toBe(before + 1);
    // For print it is drawn again at once, whole, on white.
    record.marks.length = 0;
    window.dispatchEvent(new Event("beforeprint"));
    expect(shown.at(-1)).toBe(600);
    expect(record.marks.some((m) => m.colour === "rgb(255 255 255)")).toBe(true);
    expect(record.marks.some((m) => m.kind === "rect" && m.colour === "rgb(77 82 89)")).toBe(true);
    window.dispatchEvent(new Event("afterprint"));
    field.destroy();
  });
});

describe("the field on other pages (bands and strips)", () => {
  const pig = layoutLineages(lineages);
  // A second graph that begins a release later, on the same release axis.
  const later = layoutLineages({
    ...lineages,
    releases: [11, 12, 13],
    active: [[[11, 11]], [[12, 13]], [[11, 13]], [[11, 13]]],
    versions: [[11], [], [12, 13], []],
    edges: [[0, 1, 11, 12, 0.9]],
  });
  const axis = { left: 200, right: 1200, first: 10, last: 13 };
  const place = bandsPlace(axis, [
    { releases: pig.releases, top: 0, bottom: 72 },
    { releases: later.releases, top: 88, bottom: 160 },
  ]);

  const bandFrame = (band: number): FieldFrame => {
    const frame = place.frames[band];
    if (!frame) throw new Error("No such band.");
    return frame;
  };

  it("sets each band on the one release axis from its graph's first release, seen square on", () => {
    const [a, b] = place.frames;
    expect(a?.far.x).toBe(200);
    expect(a?.near.x).toBe(1200);
    // The later graph begins at release 11: a third of the way along an axis of 10 to 13.
    expect(b?.far.x).toBeCloseTo(200 + 1000 / 3);
    expect(b?.near.x).toBe(1200);
    for (const f of place.frames) {
      expect(f.far.top).toBe(f.near.top);
      expect(f.far.bottom).toBe(f.near.bottom);
    }
    // Every release of a band lies where the shared axis puts it.
    later.releases.forEach((r, k) => {
      const x = placeOf(bandFrame(1), k / (later.releases.length - 1), 0).x;
      expect(x).toBeCloseTo(200 + (1000 * (r - 10)) / 3, 6);
    });
    expect(() => bandsPlace(axis, [{ releases: [10, 12], top: 0, bottom: 10 }])).toThrow();
  });

  it("picks in each band exactly the ids of its graph's layout, each where its line is, and nothing between bands", () => {
    [pig, later].forEach((layout, band) => {
      const frame = bandFrame(band);
      const picked = new Set<string>();
      const n = layout.releases.length;
      layout.ids.forEach((name, id) => {
        for (let k = 0; k < n; k++) {
          const y = layout.y[id * n + k] ?? Number.NaN;
          if (Number.isNaN(y)) continue;
          const at = placeOf(frame, n > 1 ? k / (n - 1) : 0.5, y);
          const hit = bandAt(place, [pig, later], at);
          expect(hit).toEqual({ band, id });
          expect(pickAt(layout, frame, at)).toBe(id);
          picked.add(name);
        }
      });
      expect([...picked].sort()).toEqual([...layout.ids].sort());
    });
    expect(bandAt(place, [pig, later], { x: 600, y: 80 })).toBeNull();
    expect(bandLift(1, 3)).not.toBe(bandLift(0, 3));
  });

  it("draws a strip on a 2D canvas only, from the left along time, never asking for a WebGL context", () => {
    vi.useFakeTimers();
    frames();
    const shown: number[] = [];
    const record = recorder();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (
      this: HTMLCanvasElement,
      kind: string,
    ) {
      return kind === "2d" ? record.context(this, (to) => shown.push(to)) : null;
    } as never);
    const painted = vi.fn();
    vi.stubGlobal("devicePixelRatio", 2);
    const canvas = document.createElement("canvas");
    const strip = createStrip(canvas, pig, { reduced: false, strong: [2], painted });
    strip.resize(400, 160, flatFrame(10, 390, 10, 150));
    // Its box is its CSS size whatever the page's style, its backing store the box times the device's ratio.
    expect([canvas.style.width, canvas.style.height, canvas.width, canvas.height]).toEqual([
      "400px",
      "160px",
      800,
      320,
    ]);
    vi.advanceTimersByTime(3000);
    expect(record.asked().every((kind) => kind === "2d")).toBe(true);
    expect(painted).toHaveBeenCalledTimes(1);
    // Shown from the left in several steps, to the strip's whole width.
    expect(shown.length).toBeGreaterThan(3);
    expect(shown).toEqual([...shown].sort((a, b) => a - b));
    expect(shown.at(-1)).toBe(800);
    strip.destroy();
  });
});

describe("the outline of a recorded lineage", () => {
  it("begins at full spread (the rows in use at the first release are the ids alive) and never holds fewer rows than ids", () => {
    const families = [
      ["homo_sapiens", "lineage_of_showcase_merge"],
      ["homo_sapiens", "lineage_of_split_id"],
      ["homo_sapiens", "lineage_of_tp53"],
      ["sus_scrofa", "lineage_of_split_and_merge_back"],
    ] as const;
    for (const [organism, name] of families) {
      const layout = layoutLineages(JSON.parse(fixture(organism, name).raw) as LineagesResponse);
      const n = layout.releases.length;
      for (let k = 0; k < n; k++) {
        const alive: number[] = [];
        for (let id = 0; id < layout.ids.length; id++)
          if (!Number.isNaN(layout.y[id * n + k] ?? Number.NaN)) alive.push(layout.rows[id] ?? 0);
        const extent = alive.length ? Math.max(...alive) - Math.min(...alive) + 1 : 0;
        // Each id alive holds a row of its own; the rows between are held free by ids retired or not yet made.
        expect(new Set(alive).size, `${name} at ${String(layout.releases[k])}`).toBe(alive.length);
        expect(extent, `${name} at ${String(layout.releases[k])}`).toBeGreaterThanOrEqual(alive.length);
        if (k === 0) expect(extent, `${name}: no cone at the first release`).toBe(alive.length);
      }
    }
  });
});
