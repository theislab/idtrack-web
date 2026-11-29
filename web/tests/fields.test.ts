// @vitest-environment jsdom
// The inner pages' lineage fields (an organism's strip and History field, Explore's fields of the graphs, the 404's
// ended thread) are read from the api's data exactly: the layout's outline is the count of ids alive at every release;
// fans are resolved per pixel; where a field has fewer pixels than ids its lines keep a pitch apart; the still's
// density, its slices and its held bitmap; the bands and strips of the pages.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LineagesResponse } from "../src/api/types";
import { devicePixels, type Inks } from "../src/components/figure/canvas";
import {
  bandAt,
  bandLift,
  bandsPlace,
  createStrip,
  edgeWeight,
  fanSampling,
  fieldAt,
  flatFrame,
  LIGHT_RAMP,
  LINES_DRAWN,
  lineSampling,
  linesDrawn,
  paletteOf,
  pickAt,
  placeOf,
  sampledGaps,
  sampledWords,
  type FieldFrame,
} from "../src/components/explore/field";
import { density, line, mapped } from "../src/lib/explore/density";
import {
  DOT_FLOATS,
  EDGE_FLOATS,
  idAt,
  layoutLineages,
  type LineageLayout,
  SEGMENT_FLOATS,
  simplified,
} from "../src/lib/explore/lineageLayout";
import { groupedInteger } from "../src/lib/numbers";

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

/** The outline of a layout is its data: at every release the drawn height of the field (from its top edge to its
 *  bottom edge) over the widest equals the count of ids alive there over the widest, within one line; and the top
 *  half's height over the widest is that side's count alive over the widest, within one line. */
function expectOutlineIsCounts(layout: LineageLayout): void {
  const n = layout.releases.length;
  for (let k = 0; k < n; k++) {
    const ys = [...(layout.columns[k] ?? [])].map((i) => layout.y[i * n + k] ?? 0);
    const alive = ys.length;
    const above = ys.filter((v) => v < 0).length;
    const top = alive ? Math.min(...ys) - 0.5 / layout.widest : 0;
    const bottom = alive ? Math.max(...ys) + 0.5 / layout.widest : 0;
    expect(Math.abs((bottom - top) * layout.widest - alive)).toBeLessThanOrEqual(1);
    expect(Math.abs(-Math.min(0, layout.top[k] ?? 0) * layout.widest - above)).toBeLessThanOrEqual(1);
  }
}

describe("the lineages' layout", () => {
  it("stands each release's active ids on one side of the centre, oldest nearest it, and draws only what the api says", () => {
    const layout = layoutLineages(lineages);
    expectOutlineIsCounts(layout);
    // The column of each release holds exactly its active ids.
    expect(layout.columns.map((c) => [...c].sort())).toEqual([
      [0, 2],
      [0, 2, 3],
      [1, 2, 3],
      [1, 2, 3],
    ]);
    // Every y within the field; no two ids at one height at one release.
    for (let k = 0; k < 4; k++) {
      const ys = [...(layout.columns[k] ?? [])].map((i) => layout.y[i * 4 + k] ?? Number.NaN);
      expect(new Set(ys).size).toBe(ys.length);
      for (const y of ys) expect(Math.abs(y)).toBeLessThanOrEqual(0.5);
    }
    // A grain per new version at a release the id is active at; the edge between the two ids of a family.
    expect(layout.counts.versions).toBe(3);
    expect(layout.dots.length).toBe(3 * DOT_FLOATS);
    expect(layout.counts.edges).toBe(1);
    expect(layout.counts.fans).toBe(0);
    expect(layout.focusIds).toBe(2);
    // Of the three families, two are a single id.
    expect(layout.counts.families).toBe(3);
    expect(layout.counts.singles).toBe(2);
    // The id at a point is the id whose line is there.
    const k = 2;
    const id = layout.columns[k]?.[0] ?? -1;
    expect(idAt(layout, k / 3, layout.y[id * 4 + k] ?? Number.NaN)).toBe(id);
  });

  it("holds each segment, edge and grain as its own floats: a segment's fade, an edge's kind, a grain's place", () => {
    const layout = layoutLineages(lineages);
    expect(layout.segments.length % SEGMENT_FLOATS).toBe(0);
    expect(layout.edges.length).toBe(EDGE_FLOATS);
    expect(layout.edges[4]).toBe(0);
    expect(layout.dots.length).toBe(DOT_FLOATS * 3);
    // The one edge is no fan: drawn at its full weight at any size.
    expect([...layout.edgeRole]).toEqual([0]);
    expect([...layout.fanGaps]).toEqual([0, 0, 0, 0]);
  });

  it("resolves a gap's fans per device pixel: each fan's outer curves always, one in k of the inner by their source", () => {
    const n = 40;
    const crowded: LineagesResponse = {
      ...lineages,
      ids: Array.from({ length: n }, (_, i) => `G${String(i)}`),
      family_starts: [0],
      focus_families: 0,
      active: Array.from({ length: n }, (_, i) => (i === 0 ? [[10, 11]] : [[12, 13]])),
      versions: Array.from({ length: n }, () => []),
      edges: Array.from({ length: n - 1 }, (_, i) => [0, i + 1, 11, 12, null]),
    };
    const layout = layoutLineages(crowded);
    expectOutlineIsCounts(layout);
    expect(layout.counts.fans).toBe(n - 1);
    expect(layout.fanGaps[1]).toBe(n - 1);
    // The fan out of G0: its two outermost curves are its outer ones, the rest inner.
    expect([...layout.edgeRole].filter((r) => r === 1).length).toBe(2);
    expect([...layout.edgeRole].filter((r) => r === 2).length).toBe(n - 3);
    // A field tall enough: every curve drawn at full weight; one of 10 device px: one in four of the inner ones.
    const tall: FieldFrame = { far: { x: 0, top: 0, bottom: 400 }, near: { x: 800, top: 0, bottom: 400 } };
    const low: FieldFrame = { far: { x: 0, top: 395, bottom: 400 }, near: { x: 800, top: 395, bottom: 400 } };
    expect([...fanSampling(layout, tall, 1)]).toEqual([1, 1, 1, 1]);
    const every = fanSampling(layout, low, 2);
    expect(every[1]).toBe(Math.ceil((n - 1) / 10));
    const weights = Array.from({ length: n - 1 }, (_, e) => edgeWeight(layout, every, e));
    expect(weights.filter((w, e) => layout.edgeRole[e] === 1 && w > 0).length).toBe(2);
    // All the inner curves share one source, so they are drawn or left together: the choice is the source's.
    expect(new Set(weights.filter((_, e) => layout.edgeRole[e] === 2)).size).toBe(1);
    expect(sampledGaps(layout, every)).toEqual([{ from: 11, to: 12, fans: n - 1, every: 4 }]);
    // Many small fans in one low gap: their outer curves, two a fan, together weigh no more than its inner curves drawn
    // (each at a fifth of an inner curve's weight), so that the gap stays a hatch of curves, never a block of hue.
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
    expect(sheaves.fanOuter[1]).toBe(2 * fans);
    const sampled = fanSampling(sheaves, low, 1);
    const k = sampled[1] ?? 1;
    expect(k).toBeGreaterThan(1);
    const all = Array.from({ length: fans * 3 }, (_, e) => edgeWeight(sheaves, sampled, e));
    const outer = all.filter((_, e) => sheaves.edgeRole[e] === 1).reduce((sum, w) => sum + w, 0);
    expect(outer).toBeLessThanOrEqual(0.2 * 0.6 * Math.ceil(fans / k) + 1e-9);
    expect(all.filter((w, e) => sheaves.edgeRole[e] === 1 && w > 0).length).toBe(2 * fans);
    expect(sampledWords({ from: 11, to: 12, fans: 2705, every: 10 })).toBe(
      `${groupedInteger(2705)} fan curves at 11 to 12, each fan's outer two and one in 10 of the others drawn`,
    );
  });

  it("orders a cohort's families by a hash, and stands every id in its own row from its first release (no cone)", () => {
    // Twenty single-id families born at 10 (the showcase's the first four), and forty born together at 12.
    const ids = 60;
    const body: LineagesResponse = {
      ...lineages,
      genes: ids,
      focus_families: 4,
      ids: Array.from({ length: ids }, (_, i) => `G${String(i)}`),
      family_starts: Array.from({ length: ids }, (_, i) => i),
      active: Array.from({ length: ids }, (_, i) => (i < 20 ? [[10, 13]] : [[12, 13]])),
      versions: Array.from({ length: ids }, () => []),
      edges: [],
    };
    const layout = layoutLineages(body);
    const n = layout.releases.length;
    // The showcase's families are not side by side at the cohort's inner edge: the order is a hash, not the api's.
    const column = [...(layout.columns[3] ?? [])];
    const upper = column.filter((i) => (layout.y[i * n + 3] ?? 0) < 0);
    const inner = upper.slice(-2);
    expect(inner.every((i) => i < 4)).toBe(false);
    // No two lines cross: every release keeps one order.
    const orderAt = (k: number) =>
      [...(layout.columns[k] ?? [])].filter((i) => i < 20).map((i) => layout.y[i * n + k] ?? 0);
    for (let k = 1; k < n; k++) {
      const before = orderAt(k - 1);
      const after = orderAt(k);
      for (let a = 1; a < after.length; a++)
        expect(Math.sign((after[a] ?? 0) - (after[a - 1] ?? 0))).toBe(
          Math.sign((before[a] ?? 0) - (before[a - 1] ?? 0)),
        );
    }
    // The cohort of 12 stands at its own rows from 12, and the first release's ids at theirs from the first release:
    // the outline is the count alive at every release, never a cone that opens over the releases after.
    expectOutlineIsCounts(layout);
    const reach = (k: number, from: number, to: number) =>
      Math.max(
        0,
        ...[...(layout.columns[k] ?? [])]
          .filter((i) => i >= from && i < to)
          .map((i) => Math.abs(layout.y[i * n + k] ?? 0)),
      );
    expect(reach(0, 0, 20)).toBeCloseTo(reach(1, 0, 20));
    expect(reach(2, 20, ids)).toBeCloseTo(reach(3, 20, ids));
    expect(reach(2, 20, ids)).toBeGreaterThan(reach(2, 0, 20));
    // The outermost line's edge is `top`, half a line out.
    for (let k = 0; k < n; k++) {
      const ys = [...(layout.columns[k] ?? [])].map((i) => layout.y[i * n + k] ?? 0);
      expect(layout.top[k]).toBeCloseTo(Math.min(0, ...ys) - 0.5 / layout.widest);
    }
  });

  it("simplifies runs of a line that do not change height into one straight segment, and keeps every release", () => {
    const layout = layoutLineages(lineages);
    const { straight, curved } = simplified(layout, [2], 0.01);
    const total = straight.length / SEGMENT_FLOATS + curved.length / SEGMENT_FLOATS;
    expect(total).toBeGreaterThan(0);
    const xs = [...straight, ...curved].filter((_, i) => i % SEGMENT_FLOATS === 0 || i % SEGMENT_FLOATS === 2);
    expect(Math.min(...xs)).toBe(0);
    expect(Math.max(...xs)).toBe(1);
    const drawn = (lines: { straight: Float32Array; curved: Float32Array }) =>
      (lines.straight.length + lines.curved.length) / SEGMENT_FLOATS;
    expect(drawn(layout.lines.all)).toBeGreaterThan(0);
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

  /** A graph of `ids` single-id families: ids born at 10 or 12, some retired at 11, so that rows move. */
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

  it("draws lines a pitch apart where it has fewer pixels than ids: real ids, never two within a pitch, never a mass", () => {
    const layout = crowd(3000);
    const low = flatFrame(0, 800, 0, 72);
    for (const dpr of [1, 2, 3]) {
      const k = lineSampling(layout, low, dpr);
      // A pitch of 3 device px spans k rows of the widest release.
      expect(k).toBe(Math.ceil((layout.widest * 3) / (72 * dpr)));
      const drawn = linesDrawn(layout, k);
      const n = layout.releases.length;
      for (let r = 0; r < n; r++) {
        const rows = [...(layout.columns[r] ?? [])]
          .filter((i) => drawn.ids[i])
          .map((i) => Math.round((layout.y[i * n + r] ?? 0) * layout.widest - 0.5))
          .sort((a, b) => a - b);
        // Never two within a pitch, and here no gap wider than two pitches between two of them: an even hatch.
        for (let j = 1; j < rows.length; j++) {
          expect((rows[j] ?? 0) - (rows[j - 1] ?? 0)).toBeGreaterThanOrEqual(k);
          expect((rows[j] ?? 0) - (rows[j - 1] ?? 0)).toBeLessThanOrEqual(2 * k);
        }
      }
      // Each line drawn is one id over all its releases; a grain is drawn only on a line drawn.
      expect(drawn.count).toBe([...drawn.ids].filter(Boolean).length);
      expect(drawn.count).toBeLessThan(layout.shown);
      expect(drawn.dots.length / DOT_FLOATS).toBe([...layout.dotOwners].filter((i) => drawn.ids[i]).length);
    }
    // A field with room for every id draws every id.
    const few = layoutLineages(lineages);
    expect(lineSampling(few, low, 1)).toBe(1);
    expect(linesDrawn(few, 1).count).toBe(few.shown);
    expect(LINES_DRAWN).toContain("3 device pixels");
  });
});

describe("the lineages' still and reveal", () => {
  it("adds a hairline's density along its length, slanted or level, and erases under a halo", () => {
    const d = density(0, 0, 64, 64);
    line(d, { x: 2, y: 10.5 }, { x: 52, y: 10.5 }, [1, 0, 0], 0.5);
    line(d, { x: 2, y: 20 }, { x: 32, y: 50 }, [1, 0, 0], 0.5);
    const sum = (y0: number, y1: number) =>
      [...d.a].reduce((s, v, k) => (Math.floor(k / 64) >= y0 && Math.floor(k / 64) < y1 ? s + v : s), 0);
    expect(sum(0, 15)).toBeCloseTo(50 * 0.5, 0);
    expect(sum(15, 64)).toBeCloseTo(Math.hypot(30, 30) * 0.5, 0);
    line(d, { x: 2, y: 10.5 }, { x: 52, y: 10.5 }, [0, 0, 0], 1, true);
    expect(sum(0, 15)).toBeLessThan(1);
  });

  it("adds as much ink to each pixel column of a polyline, its joints included, as along a single line", () => {
    const d = density(0, 0, 64, 16);
    // Two segments meeting at a release a fraction of a pixel into a column, as a field's segments meet.
    line(d, { x: 2, y: 5.5 }, { x: 17.04, y: 5.5 }, [1, 0, 0], 0.5);
    line(d, { x: 17.04, y: 5.5 }, { x: 32.08, y: 5.5 }, [1, 0, 0], 0.5);
    const columns = Array.from({ length: 30 }, (_, k) => d.a[5 * 64 + 2 + k] ?? 0);
    for (const v of columns) expect(v).toBeCloseTo(0.5, 6);
  });

  it("maps density as the composite does: in the dark never past the lines' own light, in the light at most the cap", () => {
    const dark = { dark: true, gain: 0.85, cap: 1, deep: [0.1, 0.1, 0.3], glow: [0.3, 0.4, 0.8], bloom: 0 } as const;
    const [r, g, b, a] = mapped(dark, [70, 79, 96, 100], 0, 0);
    expect(a).toBeCloseTo(1);
    expect([r, g, b].map((v) => Math.round(v * 100) / 100)).toEqual([0.7, 0.79, 0.96]);
    const light = { ...dark, dark: false, cap: 0.7 };
    expect(mapped(light, [5, 5, 5, 100], 0, 0)[3]).toBeCloseTo(0.7);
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
    let clock = 0;
    vi.stubGlobal(
      "requestAnimationFrame",
      (f: FrameRequestCallback) =>
        setTimeout(() => {
          clock += 16;
          f(clock);
        }, 16) as unknown as number,
    );
    vi.stubGlobal("cancelAnimationFrame", (h: number) => clearTimeout(h));
    vi.stubGlobal(
      "ImageData",
      class {
        data: Uint8ClampedArray;
        constructor(
          public width: number,
          public height: number,
        ) {
          this.data = new Uint8ClampedArray(width * height * 4);
        }
      },
    );
    const asked: string[] = [];
    const puts: number[] = [];
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (kind: string) {
      asked.push(kind);
      return kind === "2d"
        ? {
            setTransform: () => undefined,
            clearRect: () => undefined,
            putImageData: (...args: number[]) => puts.push((args[3] ?? 0) + (args[5] ?? 0)),
            drawImage: () => undefined,
          }
        : null;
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
    expect(asked.every((kind) => kind === "2d")).toBe(true);
    expect(painted).toHaveBeenCalledTimes(1);
    // Shown from the left in several steps, to the strip's whole width.
    expect(puts.length).toBeGreaterThan(3);
    expect(puts).toEqual([...puts].sort((a, b) => a - b));
    strip.destroy();
  });
});

/** A colour's chroma in OKLab (0 for a neutral grey). */
function chroma([r, g, b]: readonly number[]): number {
  const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const [R, G, B] = [lin(r ?? 0), lin(g ?? 0), lin(b ?? 0)];
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return Math.hypot(
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  );
}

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

describe("the lineages in the light theme: an engraving in black ink", () => {
  it("maps the field's density to neutral ink only, from 6 % for the faintest line to 88 % at the densest", () => {
    const palette = paletteOf(lightInks);
    for (const colour of [palette.line, palette.deep, palette.tint]) expect(chroma(colour)).toBeLessThan(0.02);
    expect(palette.bloom).toBe(0);
    expect(palette.cap).toBe(0.88);
    const map = {
      dark: false,
      gain: palette.gain,
      cap: palette.cap,
      deep: palette.deep,
      glow: palette.glow,
      bloom: 0,
      ramp: palette.ramp,
    } as const;
    const ink = palette.line;
    const at = (d: number) => mapped(map, [ink[0] * d, ink[1] * d, ink[2] * d, d], 0, 0);
    // The faintest line reaches 6 % of the ink; the densest core never passes 88 %.
    expect(at(LIGHT_RAMP.faint)[3]).toBeGreaterThanOrEqual(0.06);
    expect(at(1e3)[3]).toBeCloseTo(0.88, 3);
    for (let d = 0.001; d < 50; d *= 1.7) {
      const [r, g, b, a] = at(d);
      expect(a).toBeLessThanOrEqual(0.88 + 1e-9);
      expect(chroma([r / a, g / a, b / a])).toBeLessThan(0.02);
    }
  });
});

describe("the lineages' still on a 2D canvas", () => {
  /** A 2D context that records what is written: each band of rows put, each scaled drawing, each move of the bitmap. */
  function recorded() {
    const puts: string[] = [];
    const stub = {
      setTransform: () => undefined,
      clearRect: () => undefined,
      putImageData: (...args: unknown[]) => puts.push(`put ${typeof args[6] === "number" ? String(args[6]) : "all"}`),
      drawImage: (...args: unknown[]) => puts.push(args.length === 3 ? `moved ${String(args[1])}` : "scaled"),
      getImageData: () => ({ data: new Uint8ClampedArray(4) }),
      save: () => undefined,
      restore: () => undefined,
      stroke: () => undefined,
      globalCompositeOperation: "source-over",
    };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (kind: string) {
      return kind === "2d" ? stub : null;
    } as never);
    return puts;
  }
  const frames = () => {
    let raf = 0;
    vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => {
      raf++;
      return setTimeout(() => f(0), 16) as unknown as number;
    });
    vi.stubGlobal("cancelAnimationFrame", (h: number) => clearTimeout(h));
    vi.stubGlobal(
      "ImageData",
      class {
        data: Uint8ClampedArray;
        constructor(
          public width: number,
          public height: number,
        ) {
          this.data = new Uint8ClampedArray(width * height * 4);
        }
      },
    );
    return () => raf;
  };

  it("is inked before its room is measured without drawing, then drawn whole and shown at once", async () => {
    vi.resetModules();
    vi.useFakeTimers();
    frames();
    const puts = recorded();
    const { createField: make } = await import("../src/components/explore/field");
    const painted = vi.fn();
    const field = make(document.createElement("canvas"), layoutLineages(lineages), { reduced: true, painted });
    expect(field.mode).toBe("canvas2d");
    expect(() => {
      field.setColours(lightInks);
    }).not.toThrow();
    vi.advanceTimersByTime(500);
    expect(puts).toEqual([]);
    field.resize(800, 400, flatFrame(10, 790, 10, 390));
    vi.advanceTimersByTime(5000);
    // Its rows written by bands of at most 32 to a canvas of its own, then drawn on the page's canvas at once, once:
    // never a half-written drawing.
    const shown = puts.indexOf("scaled");
    expect(shown).toBe(puts.length - 1);
    expect(puts.slice(0, shown).every((p) => /^put \d+$/.test(p) && Number(p.slice(4)) <= 32)).toBe(true);
    expect(painted).toHaveBeenCalledTimes(1);
    expect(field.stats().frames).toBe(1);
    // Held once drawn: no size (its tab hidden), or the same size and place, draws nothing again.
    const before = puts.length;
    field.resize(0, 0, flatFrame(0, 0, 0, 0));
    field.resize(800, 400, flatFrame(10, 790, 10, 390));
    // Nor does a change smaller than half a device pixel (a box measured a fraction of a pixel otherwise).
    field.resize(800.2, 400, flatFrame(10.2, 790.2, 10, 390));
    field.resize(800, 400, flatFrame(10, 790, 10, 390));
    vi.advanceTimersByTime(5000);
    expect(puts.length).toBe(before);
    // A pan along time moves the bitmap held at once, and the still is drawn again once the pan rests.
    field.resize(800, 400, flatFrame(-30, 750, 10, 390));
    expect(puts.at(-1)).toBe("moved -40");
    vi.advanceTimersByTime(100);
    field.resize(800, 400, flatFrame(-50, 730, 10, 390));
    expect(puts.at(-1)).toBe("moved -20");
    vi.advanceTimersByTime(5000);
    expect(puts.length).toBeGreaterThan(before + 4);
    expect(field.stats().frames).toBe(2);
    field.destroy();
  });

  it("bounds each slice of its work by the clock inside its units", async () => {
    vi.resetModules();
    vi.useFakeTimers();
    const rafs = frames();
    recorded();
    // A clock that runs 2 ms at each reading: every slice ends after a few units of work.
    let now = 0;
    vi.spyOn(performance, "now").mockImplementation(() => (now += 2));
    const { createField: make } = await import("../src/components/explore/field");
    const painted = vi.fn();
    const field = make(document.createElement("canvas"), layoutLineages(lineages), { reduced: true, painted });
    field.setColours(lightInks);
    field.resize(800, 400, flatFrame(10, 790, 10, 390));
    vi.advanceTimersByTime(16 * 8);
    // Drawn over several frames.
    expect(painted).not.toHaveBeenCalled();
    vi.advanceTimersByTime(60_000);
    expect(painted).toHaveBeenCalledTimes(1);
    expect(field.stats().frames).toBe(1);
    expect(rafs()).toBeGreaterThan(20);
    field.destroy();
  });
});
