// @vitest-environment jsdom
// The home's three pictures are read from the api's data exactly and drawn only where the words leave room: the
// lineages' layout, their fans sampled per pixel, their field's map and the still's density; the rings' counts, their
// one pitch and their place; the words said beside the pointer, on the axis and in the caption; the caption's words
// of a failure; the journey each visit follows (drawn, never stored); and how a picture is drawn (no WebGL pass where WebGL draws in software, a lost
// context built again or the still drawn, and nothing told to a picture that has gone).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, TimeoutError, UnreachableError } from "../src/api/client";
import type { HistoryResponse, LineagesResponse } from "../src/api/types";
import {
  hostPicture,
  reachOf,
  type Inks,
  RESTORE_WAIT_MS,
  softwareRenderer,
  type Picture,
  type WebglPart,
} from "../src/components/figure/canvas";
import {
  AXIS_ROOM,
  bandAt,
  bandLift,
  bandsPlace,
  createStrip,
  edgeWeight,
  fanSampling,
  fieldAt,
  flatFrame,
  frameOf,
  LIGHT_RAMP,
  litCount,
  paletteOf,
  pickAt,
  placeOf,
  PULSE_PASSES,
  revealedAt,
  sampledGaps,
  type FieldFrame,
} from "../src/components/explore/field";
import { density, line, mapped } from "../src/lib/explore/density";
import {
  arcOf,
  createRings,
  pictureEnds,
  pitchOf,
  radiusOf,
  ringAt,
  ringLabels,
  ringsOf,
  ringsPlace,
  runsOf,
  ticksOf,
} from "../src/components/hero/rings";
import { failureWords } from "../src/lib/hero/failure";
import { journeyReleases } from "../src/lib/hero/journey";
import { planOf } from "../src/lib/useRequest";
import {
  DOT_FLOATS,
  EDGE_FLOATS,
  idAt,
  layoutLineages,
  litLines,
  type LineageLayout,
  SEGMENT_FLOATS,
  simplified,
} from "../src/lib/explore/lineageLayout";
import { grownWords, journeyKind, ringLifted, sampledWords, visitWords } from "../src/lib/hero/words";
import { journeyStepsText } from "../src/lib/path/steps";
import { groupedInteger } from "../src/lib/numbers";
import { conversions } from "./fixtures";

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  window.localStorage.clear();
});

/** A small graph's lineages as the api writes them: two families (one of two ids joined by an edge) and a third id. */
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
    const layout = layoutLineages(lineages, [12]);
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

  it("gives an edge the phase of the line it leaves, so that light on that line follows it to the other id", () => {
    const layout = layoutLineages(lineages);
    const edgeMeta = layout.edges[5] ?? -1;
    // A's segments carry the same era plus phase as the edge leaving A.
    const first = layout.segmentStart[0] ?? 0;
    expect(edgeMeta).toBeCloseTo(layout.segments[first * SEGMENT_FLOATS + 5] ?? -2);
    // A grain carries its id's phase too.
    expect(layout.dots[2]).toBeCloseTo(layout.segments[first * SEGMENT_FLOATS + 5] ?? -2);
    // The edges and grains the light reaches are those of the lines that carry it (here every line).
    const lit = litLines(layout, layout.shown);
    expect(lit.edges.length).toBe(EDGE_FLOATS);
    expect(lit.dots.length).toBe(layout.dots.length);
    // A line that carries no light brings none to its edges or grains.
    expect(litLines(layout, 0).edges.length).toBe(0);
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
    expect(drawn(layout.lines.focal)).toBeGreaterThan(0);
    expect(drawn(layout.lines.focal)).toBeLessThan(drawn(layout.lines.all));
    expect(drawn(litLines(layout, 2).lines)).toBeGreaterThan(0);
  });
});

describe("the lineages' field", () => {
  const frame: FieldFrame = { far: { x: 40, top: 600, bottom: 760 }, near: { x: 1400, top: 200, bottom: 760 } };

  it("lights as many lines as the field is tall, so that the share of its ink that moves is the same at any size", () => {
    // A graph of many lines: the lights grow with the field's mean height, a phone's field as a wide screen's.
    const many = layoutLineages({
      ...lineages,
      genes: 5000,
      ids: Array.from({ length: 5000 }, (_, i) => `G${String(i)}`),
      family_starts: Array.from({ length: 5000 }, (_, i) => i),
      active: Array.from({ length: 5000 }, () => [[10, 13]]),
      versions: Array.from({ length: 5000 }, () => []),
      edges: [],
    });
    const wide = flatFrame(0, 1300, 300, 700);
    const phone = flatFrame(0, 360, 500, 700);
    expect(litCount(many, wide) / 400).toBeCloseTo(litCount(many, phone) / 200, 1);
    expect(litCount(many, phone)).toBeLessThan(litCount(many, wide));
    // The mean height of a plane in perspective, not its near end's.
    expect(litCount(many, frame)).toBeLessThan(litCount(many, flatFrame(40, 1400, 200, 760)));
    expect(litCount(many, frame)).toBeGreaterThan(litCount(many, flatFrame(40, 1400, 600, 760)));
    // A sample whose ids are each active over half the axis fills its field half as much at once: twice the lights.
    const halves = layoutLineages({
      ...lineages,
      genes: 5000,
      ids: Array.from({ length: 5000 }, (_, i) => `G${String(i)}`),
      family_starts: Array.from({ length: 5000 }, (_, i) => i),
      active: Array.from({ length: 5000 }, (_, i) => (i % 4 < 2 ? [[10, 11]] : [[12, 13]])),
      versions: Array.from({ length: 5000 }, () => []),
      edges: [],
    });
    expect(halves.widest).toBe(many.widest / 2);
    expect(litCount(halves, phone)).toBe(2 * litCount(many, phone));
    // Never more lights than lines.
    expect(litCount(layoutLineages(lineages), wide)).toBe(4);
  });

  it("is a plane in perspective by default: the ends where the frame says, the foot level, the inverse its inverse", () => {
    expect(placeOf(frame, 0, -0.5)).toEqual({ x: 40, y: 600 });
    expect(placeOf(frame, 0, 0.5).y).toBeCloseTo(760);
    expect(placeOf(frame, 1, -0.5).x).toBeCloseTo(1400);
    expect(placeOf(frame, 1, -0.5).y).toBeCloseTo(200);
    expect(placeOf(frame, 0.3, 0.5).y).toBeCloseTo(760);
    expect(placeOf(frame, 0.4, -0.5).x).toBeCloseTo(placeOf(frame, 0.4, 0.5).x);
    const gap = (u: number) => placeOf(frame, u + 0.1, 0).x - placeOf(frame, u, 0).x;
    expect(gap(0)).toBeLessThan(gap(0.9));
    // A plane: its top edge is a straight line on the screen.
    const a = placeOf(frame, 0, -0.5);
    const b = placeOf(frame, 1, -0.5);
    const m = placeOf(frame, 0.37, -0.5);
    expect(m.y).toBeCloseTo(a.y + ((b.y - a.y) * (m.x - a.x)) / (b.x - a.x));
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

  it("opens toward the present with a flare: low longer, the same ends, the same releases, still invertible", () => {
    const flared: FieldFrame = { ...frame, depth: 2.2, flare: 2 };
    const plain: FieldFrame = { ...frame, depth: 2.2 };
    expect(placeOf(flared, 0, -0.5).y).toBeCloseTo(placeOf(plain, 0, -0.5).y);
    expect(placeOf(flared, 1, -0.5).y).toBeCloseTo(placeOf(plain, 1, -0.5).y);
    // The releases stand where they stood; the field is lower between the ends.
    expect(placeOf(flared, 0.5, 0).x).toBeCloseTo(placeOf(plain, 0.5, 0).x);
    expect(placeOf(flared, 0.5, -0.5).y).toBeGreaterThan(placeOf(plain, 0.5, -0.5).y);
    const p = placeOf(flared, 0.6, -0.2);
    const back = fieldAt(flared, p.x, p.y);
    expect(back.x).toBeCloseTo(0.6);
    expect(back.y).toBeCloseTo(-0.2);
  });

  // The outermost line of a field like human's: the ids alive grow from a third of the most to all of them.
  const top = Float32Array.from({ length: 68 }, (_, k) => -0.5 * (0.37 + (0.63 * k) / 67 + (k >= 65 ? 0.05 : 0)));
  const clearOf = (f: FieldFrame, words: { left: number; top?: number; right: number; bottom: number }) =>
    [...top].every((v, k) => {
      const p = placeOf(f, k / 67, v);
      return !(p.x < words.right + 40 && p.x > words.left - 40 && p.y < words.bottom + 40 - 0.5);
    });

  it("stands beside the words in a wide window, from the column's left edge, its near end in the hero's upper third", () => {
    for (const [width, height, words, caption] of [
      [1440, 836, { left: 104, top: 80, right: 690, bottom: 432 }, 790],
      [1366, 704, { left: 67, top: 40, right: 640, bottom: 400 }, 660],
    ] as const) {
      const room = {
        width,
        height,
        words: { ...words },
        captionTop: caption,
        left: words.left,
        right: width - words.left,
        reach: reachOf(width, width - words.left),
      };
      const f = frameOf(room, top);
      expect(f, String(width)).not.toBeNull();
      if (!f) continue;
      expect(f.far.x).toBe(room.left);
      // On a window wider than the column by more than 96 px (both: 1,440 and 1,366 px over a column of 1,232) the
      // field runs to 48 px short of its edge, as the rings and the cords do.
      expect(f.near.x).toBe(width - 48);
      expect(f.far.bottom).toBe(f.near.bottom);
      expect(f.near.bottom).toBeLessThanOrEqual(caption - AXIS_ROOM);
      expect(clearOf(f, words), String(width)).toBe(true);
      // The near end reaches 70 % of the hero's height.
      expect(f.near.top, String(width)).toBeLessThanOrEqual(height * 0.3 + 0.5);
      // The releases are spaced as on a plane of depth 2.2 (the early ones not pressed together further).
      expect(f.depth).toBeCloseTo(2.2);
    }
  });

  it("stands right of the words in a short window, under them on a small phone (flat where low), nowhere without room", () => {
    // A laptop at 200 % (720 × 450): two columns.
    const short = frameOf(
      {
        width: 720,
        height: 386,
        words: { left: 24, top: 20, right: 380, bottom: 300 },
        captionTop: 360,
        left: 24,
        right: 696,
      },
      top,
    );
    expect(short).not.toBeNull();
    if (short) {
      expect(clearOf(short, { left: 24, right: 380, bottom: 300 })).toBe(true);
      expect(short.far.x).toBeGreaterThanOrEqual(380 + 40);
    }
    // A small phone (320 × 568): a flat band in the room under the words.
    const phone = frameOf(
      {
        width: 320,
        height: 512,
        words: { left: 16, top: 16, right: 304, bottom: 300 },
        captionTop: 480,
        left: 16,
        right: 304,
      },
      top,
      24,
    );
    expect(phone).not.toBeNull();
    if (phone) {
      expect(phone.near.top).toBeGreaterThanOrEqual(300 + 20 - 0.5);
      expect(phone.near.bottom - phone.near.top).toBeCloseTo(phone.far.bottom - phone.far.top);
    }
    // No room: not drawn.
    expect(
      frameOf(
        {
          width: 320,
          height: 200,
          words: { left: 16, top: 16, right: 304, bottom: 190 },
          captionTop: 180,
          left: 16,
          right: 304,
        },
        top,
      ),
    ).toBeNull();
  });
});

/** A small graph's history as the api writes it. */
const history: HistoryResponse = {
  organism: "sus_scrofa",
  content_digest: null,
  compute_seconds: 0,
  releases: [
    { release: 10, genes_active: 100, versions_active: 100, created: 100 },
    { release: 11, genes_active: 110, versions_active: 112, created: 20 },
    { release: 12, genes_active: 150, versions_active: 150, created: 45 },
  ],
  transitions: [
    {
      from_release: 10,
      to_release: 11,
      version_changes: 5,
      id_changes: 2,
      same_version: 80,
      retired: 10,
      scored: 90,
      one_to_many: 3,
      many_to_one: 1,
    },
    {
      from_release: 11,
      to_release: 12,
      version_changes: 0,
      id_changes: 0,
      same_version: 110,
      retired: 5,
      scored: 110,
      one_to_many: 1,
      many_to_one: 0,
    },
  ],
};

describe("the rings", () => {
  const rings = ringsOf(history, [
    { name: "Sscrofa10.2", first: 10, last: 10 },
    { name: "Sscrofa11.1", first: 11, last: 12 },
  ]);

  it("count each release's ids, the ids created at it, those retired into it and the fans, as /history gives them", () => {
    expect(rings.active).toEqual([100, 110, 150]);
    // The first release's ids are not drawn as created (they are where the graph begins).
    expect(rings.created).toEqual([0, 20, 45]);
    expect(rings.retired).toEqual([0, 10, 5]);
    expect(rings.fans).toEqual([0, 4, 1]);
    expect(rings.changes).toEqual([1]);
    expect(rings.churn[1]).toBeCloseTo(17 / 110);
  });

  it("draw a count exactly, every ring's ticks at one pitch: equal counts equal angles, the busiest one turn", () => {
    expect(ticksOf(16_878, 100)).toEqual({ whole: 168, rest: 0.78 });
    expect(ticksOf(9, 100)).toEqual({ whole: 0, rest: 0.09 });
    // The busiest count (45 at one id a tick) makes one turn; every other count an arc of its own share.
    expect(rings.unit).toBe(1);
    expect(rings.turn).toBe(45);
    expect(arcOf(45, rings)).toBeCloseTo(Math.PI * 2);
    expect(arcOf(20, rings)).toBeCloseTo((Math.PI * 2 * 20) / 45);
    expect(arcOf(10, rings)).toBeCloseTo(arcOf(10, rings));
  });

  it("say '1 fan', '2 fans' beside the pointer", () => {
    expect(ringLifted(rings, 2, { x: 0, y: 0 }).line).toMatch(/· 1 fan$/);
    expect(ringLifted(rings, 1, { x: 0, y: 0 }).line).toMatch(/· 4 fans$/);
    expect(ringLifted(rings, 1, { x: 0, y: 0 }).title).toBe("Release 11 · Sscrofa11.1");
  });

  it("draw the fans at the ticks' own pitch and unit, and set the pitch by the busiest run of any of the three", () => {
    // Human ring 55: 1 169 fans at 100 a spoke are 12 spokes (11 whole and one of 0.69), as its 15 854 new ids are 159.
    expect(ticksOf(1_169, 100)).toEqual({ whole: 11, rest: 0.69 });
    expect(arcOf(1_169, { unit: 100, turn: 169 })).toBeCloseTo(((Math.PI * 2) / 169) * 12);
    // Where the fans are the busiest run, they set the unit and make the turn.
    const fanned = ringsOf(
      {
        ...history,
        transitions: history.transitions.map((t) => ({ ...t, one_to_many: 60, many_to_one: 0 })),
      },
      [{ name: "Sscrofa10.2", first: 10, last: 12 }],
    );
    expect(fanned.fans).toEqual([0, 60, 60]);
    expect(fanned.turn).toBe(60);
    expect(arcOf(60, fanned)).toBeCloseTo(Math.PI * 2);
  });

  it("run every count over the upper half on half a disc, at half the pitch, whatever their turn", () => {
    const model = {
      ...rings,
      created: [0, 45, 30],
      retired: [0, 45, 2],
      fans: [0, 7, 45],
      unit: 1,
      turn: 45,
    };
    expect(pitchOf(model, true)).toBeCloseTo(Math.PI / 45);
    for (const turned of [0, 0.3, 1, 2, Math.PI, 4.4, 6, 100])
      for (const k of [1, 2]) {
        const { start, back } = runsOf(model, k, true, turned);
        const pitch = pitchOf(model, true);
        const forth = (count: number) => Array.from({ length: Math.ceil(count) }, (_, i) => start + (i + 0.5) * pitch);
        const backward = (count: number) =>
          Array.from({ length: Math.ceil(count) }, (_, i) => back - (i + 0.5) * pitch);
        const angles = [
          ...forth(model.created[k] ?? 0),
          ...forth(model.fans[k] ?? 0),
          ...backward(model.retired[k] ?? 0),
        ];
        // Every tick of every run is drawn, and none below the horizon.
        expect(angles.length).toBe((model.created[k] ?? 0) + (model.fans[k] ?? 0) + (model.retired[k] ?? 0));
        for (const a of angles) {
          expect(a, `${String(k)} at ${String(turned)}`).toBeGreaterThan(-Math.PI);
          expect(a, `${String(k)} at ${String(turned)}`).toBeLessThan(0);
        }
      }
    // A whole disc: both runs from the ring's turn.
    expect(runsOf(model, 1, false, 2.5)).toEqual({ start: 2.5, back: 2.5 });
  });

  const words = { left: 104, top: 80, right: 650, bottom: 460 };
  const room = (width: number, height: number, box: typeof words, captionTop: number, right: number) => ({
    width,
    height,
    words: box,
    captionTop,
    left: box.left,
    right,
  });
  it("stand clear of the words, above the caption and inside the picture's ends, or not at all", () => {
    for (const [width, height, box, caption, right] of [
      [2560, 1376, { left: 640, top: 200, right: 1240, bottom: 700 }, 1330, 1920],
      [1920, 1016, { left: 320, top: 120, right: 900, bottom: 560 }, 970, 1600],
      [1440, 836, words, 790, 1336],
      [1366, 704, { ...words, right: 620 }, 660, 1299],
      [1024, 704, { left: 20, top: 60, right: 600, bottom: 520 }, 660, 1000],
      [768, 960, { left: 20, top: 60, right: 640, bottom: 560 }, 900, 744],
      [390, 788, { left: 16, top: 40, right: 374, bottom: 460 }, 690, 374],
      [390, 788, { left: 16, top: 40, right: 374, bottom: 416 }, 790, 374],
      [360, 684, { left: 16, top: 40, right: 344, bottom: 420 }, 690, 344],
      [720, 386, { left: 24, top: 20, right: 380, bottom: 300 }, 360, 696],
    ] as const) {
      const r = room(width, height, box, caption, right);
      const place = ringsPlace(r, 68);
      expect(place, String(width)).not.toBeNull();
      if (!place) continue;
      const nearestX = Math.max(box.left, Math.min(place.cx, box.right));
      const nearestY = Math.max(box.top, Math.min(place.cy, box.bottom));
      const shown = place.horizon === null || nearestY <= place.horizon;
      if (shown)
        expect(Math.hypot(place.cx - nearestX, place.cy - nearestY), String(width)).toBeGreaterThan(place.outer + 10);
      // How far its ticks reach beyond the outermost ring: the longest, every tenth, 1.75 ticks.
      const reach = 1.75 * Math.max(3.5, Math.min(9, (1.45 * (place.outer - place.inner)) / 67));
      const lowest = place.horizon ?? place.cy + place.outer + reach;
      expect(lowest, String(width)).toBeLessThan(caption);
      // The disc and its ticks within the picture's ends: the column's left edge, and its right edge or 48 px short
      // of the window's.
      const ends = pictureEnds(r);
      expect(ends.right, String(width)).toBe(width > right - box.left + 96 ? width - 48 : right);
      // One rule for every picture's width: the rings' ends are the reach the lineages and the cords are given.
      expect(ends.right, String(width)).toBe(reachOf(width, right));
      expect(place.cx + place.outer + reach, String(width)).toBeLessThanOrEqual(ends.right + 1e-6);
      expect(place.cx - place.outer - reach, String(width)).toBeGreaterThanOrEqual(ends.left - 1e-6);
    }
    // A phone of 390 by 844: a whole disc under the words (preferred to half a disc of about the same radius), its
    // ticks starting at most 64 px under the actions (whose box, 16 px about them, is the words' foot).
    const phone = ringsPlace(room(390, 788, { left: 16, top: 40, right: 374, bottom: 416 }, 790, 374), 68);
    expect(phone?.form).toBe("disc");
    expect(phone?.outer).toBeGreaterThanOrEqual(155);
    if (phone) expect(phone.cy - phone.outer - 16 - (416 - 16)).toBeLessThanOrEqual(64);
    // A short phone: half a disc across the column's width.
    const short = ringsPlace(room(360, 684, { left: 16, top: 40, right: 344, bottom: 420 }, 690, 344), 68);
    expect(short?.form).toBe("rise");
    // Its ticks (at most 1.75 of 3.5 px at this size) reach the column's edges.
    expect(short?.outer).toBeCloseTo((344 - 16) / 2 - 1.75 * 3.5);
    // A wide window: the whole disc beside the words, centred between them and the edge 48 px short of the window's.
    const wide = ringsPlace(room(2560, 1376, { left: 640, top: 200, right: 1240, bottom: 700 }, 1330, 1920), 68);
    expect(wide?.form).toBe("disc");
    expect(wide?.cx).toBeCloseTo((1240 + 56 + 2512) / 2);
    // Where neither a disc nor half a disc has room: none.
    expect(ringsPlace(room(320, 300, { left: 16, top: 16, right: 304, bottom: 260 }, 280, 304), 68)).toBeNull();
  });

  /** Human's and pig's releases and assemblies, as their graphs give them. */
  const graphs = [
    {
      first: 48,
      last: 115,
      bands: [
        ["NCBI36", 48],
        ["GRCh37", 55],
        ["GRCh38", 76],
      ],
      busiest: 113,
    },
    {
      first: 56,
      last: 115,
      bands: [
        ["Sscrofa9", 56],
        ["Sscrofa10.2", 67],
        ["Sscrofa11.1", 90],
      ],
      busiest: 107,
    },
  ] as const;
  const modelOf = (g: (typeof graphs)[number]) => {
    const releases = Array.from({ length: g.last - g.first + 1 }, (_, i) => g.first + i);
    const bandOf = (r: number) => [...g.bands].reverse().find(([, first]) => r >= first)?.[0] ?? "";
    return {
      releases,
      assemblies: releases.map(bandOf),
      active: releases.map(() => 1),
      created: releases.map((r) => (r === g.busiest ? 16_878 : r === g.first ? 0 : 100)),
      retired: releases.map(() => 0),
      fans: releases.map(() => 0),
      churn: releases.map(() => 0),
      unit: 100,
      turn: 169,
      changes: g.bands.slice(1).map(([, first]) => first - g.first),
    };
  };
  const overlap = (a: DOMRectLike, b: DOMRectLike) =>
    a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  interface DOMRectLike {
    left: number;
    top: number;
    right: number;
    bottom: number;
  }
  const boxOf = (l: ReturnType<typeof ringLabels>[number]) => {
    const w = (l.release.length + l.name.length + (l.release && l.name ? 1 : 0)) * 7 + 8;
    const left = l.align === "under" ? l.x - w / 2 : l.x + 3;
    return { left, top: l.y - 8, right: left + w, bottom: l.y + 8 };
  };

  it("name every assembly once from 1024 px, the first ring with its own, on alternating rays, never overlapping", () => {
    for (const g of graphs) {
      const model = modelOf(g);
      for (const [width, height, box, caption, right] of [
        [1024, 704, { left: 20, top: 60, right: 600, bottom: 520 }, 660, 1000],
        [1280, 736, { left: 64, top: 60, right: 600, bottom: 460 }, 690, 1216],
        [1366, 704, { ...words, right: 620 }, 660, 1299],
        [1440, 836, words, 790, 1336],
        [1920, 1016, { left: 320, top: 120, right: 900, bottom: 560 }, 970, 1600],
        [2560, 1376, { left: 640, top: 200, right: 1240, bottom: 700 }, 1330, 1920],
      ] as const) {
        const r = room(width, height, box, caption, right);
        const place = ringsPlace(r, 68);
        expect(place).not.toBeNull();
        if (!place) continue;
        const labels = ringLabels(model, place, r);
        const said = `${g.bands[0][0]} at ${String(width)}: ${labels.map((l) => `${l.release} ${l.name}`).join(" | ")}`;
        // Every assembly named once, the first ring with its own; the first and the last release given.
        const names = labels.map((l) => l.name).filter((n) => !n.startsWith("·") && n);
        expect(names, said).toEqual(g.bands.map(([name]) => name));
        expect(labels[0], said).toMatchObject({ k: 0, release: String(g.first), name: g.bands[0][0] });
        expect(labels.at(-1)?.release, said).toBe(String(g.last));
        // The busiest ring named with its count of new ids where it has room (from 1280 px on these windows).
        if (width >= 1280)
          expect(labels.find((l) => l.release === String(g.busiest))?.name, said).toBe(
            `· ${groupedInteger(16_878)} new`,
          );
        // Each on its ring, no two within each other's box, none under the words, all inside the picture's ends.
        const ends = pictureEnds(r);
        for (const [i, l] of labels.entries()) {
          const d = Math.hypot(l.x - place.cx, l.y - place.cy);
          expect(d, said).toBeCloseTo(radiusOf(place, l.k, model.releases.length));
          const b = boxOf(l);
          expect(overlap(b, box), said).toBe(false);
          expect(b.left >= ends.left && b.right <= ends.right && b.bottom < caption, said).toBe(true);
          for (const o of labels.slice(i + 1)) expect(overlap(b, boxOf(o)), said).toBe(false);
        }
        // Consecutive labels on alternate rays: not all on one line.
        expect(new Set(labels.map((l) => Math.round(l.y))).size, said).toBeGreaterThan(1);
      }
    }
  });

  it("keep the first ring, the assembly in force and the last on a phone, and the assembly in force on half a disc", () => {
    for (const g of graphs) {
      const model = modelOf(g);
      for (const r of [
        room(390, 788, { left: 16, top: 40, right: 374, bottom: 416 }, 790, 374),
        room(360, 684, { left: 16, top: 40, right: 344, bottom: 420 }, 690, 344),
        room(320, 512, { left: 16, top: 30, right: 304, bottom: 300 }, 500, 304),
      ]) {
        const place = ringsPlace(r, 68);
        expect(place).not.toBeNull();
        if (!place) continue;
        const labels = ringLabels(model, place, r);
        const inForce = g.bands[2];
        expect(
          labels.map((l) => [l.release, l.name]),
          `${String(r.width)}x${String(r.height)} ${place.form}`,
        ).toEqual([
          [String(g.first), g.bands[0][0]],
          labels[1]?.release ? [String(inForce[1]), inForce[0]] : ["", inForce[0]],
          [String(g.last), ""],
        ]);
      }
    }
  });

  it("find the ring under a point", () => {
    const model = modelOf(graphs[0]);
    const place = ringsPlace(room(1440, 836, words, 790, 1336), 68);
    if (!place) throw new Error("no place");
    expect(ringAt(place, 68, { x: place.cx + radiusOf(place, 28, 68) + 0.4, y: place.cy })).toBe(28);
    expect(ringAt(place, 68, { x: place.cx, y: place.cy })).toBe(-1);
    expect(model.releases.length).toBe(68);
  });
});

describe("the caption's words of a failure", () => {
  const busy = new ApiError(
    503,
    { code: "server_busy", message: "Busy.", argument: null, allowed: null, details: null, request_id: "x" },
    3,
  );
  it("name the endpoint, what answered and what happens next, as the read's plan says", () => {
    const endpoint = "GET /api/v1/organisms/homo_sapiens/lineages";
    expect(failureWords(endpoint, busy, planOf(busy, 1))).toBe(
      `${endpoint} answered 503 server_busy; it is asked again in 3 s.`,
    );
    expect(failureWords(endpoint, busy, null)).toBe(
      `${endpoint} answered 503 server_busy; reload the page to ask again.`,
    );
    const down = new UnreachableError("down");
    expect(failureWords(endpoint, down, planOf(down, 2))).toBe(`${endpoint}: no answer; it is asked again in 10 s.`);
    const gateway = new UnreachableError("gateway", 503, false, 60);
    expect(failureWords(endpoint, gateway, planOf(gateway, 1))).toBe(
      `${endpoint}: a gateway answered 503; it is asked again in 60 s.`,
    );
    const offline = new UnreachableError("offline", null, true);
    expect(failureWords(endpoint, offline, planOf(offline, 1))).toBe(
      `the browser is offline; ${endpoint} is asked again when the connection returns.`,
    );
    expect(failureWords(endpoint, new TimeoutError(), null)).toMatch(/did not answer in time/);
  });
});

describe("the journey each visit follows", () => {
  it("is marked at the releases of the steps its words count: the best path's, not every candidate's", () => {
    const bridge = conversions().find((c) => c.entry.name === "convert_showcase_bridge")?.result;
    if (!bridge) throw new Error("no bridge");
    expect(bridge.query_id).toBe("ENSG00000255833");
    expect(journeyStepsText(bridge)).toBe("10 steps");
    // Every candidate's steps also step at 49; the best path's do not.
    expect(journeyReleases(bridge)).toEqual([55, 56, 60, 61, 62, 96, 115]);
  });

  it("is drawn at random once a page load, the next each time the home is drawn again, and nothing is stored", async () => {
    vi.resetModules();
    const draws = vi.spyOn(crypto, "getRandomValues").mockImplementation((a: ArrayBufferView) => {
      if (a instanceof Uint32Array) a[0] = 4_294_967_290;
      return a;
    });
    const visit = await import("../src/lib/hero/visit");
    const first = visit.nextVisit();
    expect(first).toBe(4_294_967_290);
    expect(visit.nextVisit()).toBe(first + 1);
    expect(visit.nextVisit()).toBe(first + 2);
    expect(draws).toHaveBeenCalledTimes(1);
    expect(visit.visitIndex(first, 18)).toBe(4_294_967_290 % 18);
    expect(visit.visitIndex(first + 1, 18)).toBe((4_294_967_290 + 1) % 18);
    expect(window.localStorage.length).toBe(0);
    // A new page load draws again.
    vi.resetModules();
    const again = await import("../src/lib/hero/visit");
    again.nextVisit();
    expect(draws).toHaveBeenCalledTimes(2);
  });

  it("is named in the caption: the id asked for, its answer, its kind and its steps", () => {
    const all = conversions().map((c) => c.result);
    const merge = all.find((r) => journeyKind(r) === "a merge") ?? all[0];
    if (!merge) throw new Error("no fixture");
    const words = visitWords(merge);
    expect(words.id).toBe(merge.query_id);
    expect(words.steps).toBe(journeyStepsText(merge));
    expect(visitWords(merge, "merge").kind).toBe("a merge");
    expect(visitWords(merge, "split").kind).toBe("a split");
    expect(words.answer).toBe(
      merge.candidates
        .filter((c) => c.best)
        .map((c) => c.target)
        .join(", ") || "no answer",
    );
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

  it("maps density as the composite does: in the dark never past the lines' own light, in the light at most the cap", () => {
    const dark = { dark: true, gain: 0.85, cap: 1, deep: [0.1, 0.1, 0.3], glow: [0.3, 0.4, 0.8], bloom: 0 } as const;
    const [r, g, b, a] = mapped(dark, [70, 79, 96, 100], 0, 0);
    expect(a).toBeCloseTo(1);
    expect([r, g, b].map((v) => Math.round(v * 100) / 100)).toEqual([0.7, 0.79, 0.96]);
    const light = { ...dark, dark: false, cap: 0.7 };
    expect(mapped(light, [5, 5, 5, 100], 0, 0)[3]).toBeCloseTo(0.7);
  });

  it("shows each word of the axis as the reveal along time passes its release, never before", () => {
    expect(revealedAt(0)).toBeGreaterThan(0);
    expect(revealedAt(0)).toBeLessThan(100);
    expect(revealedAt(1)).toBeLessThanOrEqual(2400);
    for (let u = 0; u < 1; u += 0.1) expect(revealedAt(u + 0.1)).toBeGreaterThan(revealedAt(u));
  });
});

/** A WebGL2 context good enough for the host: its renderer's name, its extensions, its canvas. */
function fakeGl(canvas: HTMLCanvasElement, renderer: string, lost = { now: false }) {
  return {
    canvas,
    RENDERER: 1,
    isContextLost: () => lost.now,
    getExtension: (name: string) => (name === "WEBGL_debug_renderer_info" ? { UNMASKED_RENDERER_WEBGL: 2 } : null),
    getParameter: () => renderer,
  } as unknown as WebGL2RenderingContext;
}

/** A picture that records what it was told. */
function recorder(mode: "webgl2" | "canvas2d", canvas: HTMLCanvasElement) {
  const told: string[] = [];
  const picture: Picture<number> = {
    mode,
    element: canvas,
    moving: mode === "webgl2",
    resize: (_w, _h, p) => told.push(`resize ${String(p)}`),
    setColours: () => told.push("colours"),
    setPointer: () => -1,
    setRunning: (on) => told.push(`running ${String(on)}`),
    stats: () => ({ frames: 0, meanFrameMs: 0, meanDrawMs: 0 }),
    work: () => null,
    drawAt: () => undefined,
    destroy: () => told.push("destroyed"),
  };
  return { picture, told };
}

describe("how a picture is drawn", () => {
  it("never draws a WebGL pass where WebGL draws in software: the still, on a canvas never asked for WebGL", async () => {
    vi.resetModules();
    const asked: string[] = [];
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (
      this: HTMLCanvasElement,
      kind: string,
    ) {
      asked.push(`${kind}:${String(this.width)}`);
      return kind === "webgl2" ? fakeGl(this, "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))") : null;
    } as never);
    const canvasModule = await import("../src/components/figure/canvas");
    const canvas = document.createElement("canvas");
    canvas.width = 800;
    const start = vi.fn();
    document.body.append(canvas);
    const picture = canvasModule.hostPicture<number>(
      canvas,
      { attributes: {}, start },
      (c) => recorder("canvas2d", c).picture,
      false,
    );
    expect(picture.mode).toBe("canvas2d");
    expect(start).not.toHaveBeenCalled();
    // The decision is read on the picture's own canvas, once for the page: no second canvas holds a context to decide
    // by, and the canvas asked is let go (the still draws on another in its place).
    expect(asked).toEqual(["webgl2:800"]);
    expect(canvas.isConnected).toBe(false);
    expect(picture.element).not.toBe(canvas);
    const other = document.createElement("canvas");
    canvasModule.hostPicture<number>(
      other,
      { attributes: {}, start },
      () => recorder("canvas2d", other).picture,
      false,
    );
    expect(asked).toEqual(["webgl2:800"]);
    picture.element.remove();
    expect(softwareRenderer("llvmpipe (LLVM 15.0.7, 256 bits)")).toBe(true);
    expect(softwareRenderer("ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)")).toBe(false);
  });

  it("holds one live WebGL2 context on a page that draws by a GPU: the picture's own", async () => {
    vi.resetModules();
    const contexts: string[] = [];
    vi.stubGlobal("requestAnimationFrame", () => 0);
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (
      this: HTMLCanvasElement,
      kind: string,
    ) {
      if (kind === "webgl2") contexts.push(String(this.width));
      return kind === "webgl2" ? fakeGl(this, "ANGLE (NVIDIA GeForce)") : null;
    } as never);
    const canvasModule = await import("../src/components/figure/canvas");
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    const start = vi.fn(() => ({ done: () => false, build: () => recorder("webgl2", canvas).picture }));
    const picture = canvasModule.hostPicture<number>(
      canvas,
      { attributes: {}, start },
      () => recorder("canvas2d", canvas).picture,
      false,
    );
    expect(contexts).toEqual(["640"]);
    expect(start).toHaveBeenCalledTimes(1);
    expect(picture.element).toBe(canvas);
    picture.destroy();
  });

  it("builds itself again on a context given back, and draws its still where none comes back within 2 s", () => {
    vi.useFakeTimers();
    vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => setTimeout(() => f(0), 0) as unknown as number);
    vi.stubGlobal("cancelAnimationFrame", (h: number) => clearTimeout(h));
    const canvas = document.createElement("canvas");
    document.body.append(canvas);
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (
      this: HTMLCanvasElement,
      kind: string,
    ) {
      return kind === "webgl2" ? fakeGl(this, "ANGLE (NVIDIA GeForce)") : null;
    } as never);
    const built: ReturnType<typeof recorder>[] = [];
    const part: WebglPart<number> = {
      attributes: {},
      start: () => ({
        done: () => true,
        build: () => {
          const r = recorder("webgl2", canvas);
          built.push(r);
          return r.picture;
        },
      }),
    };
    const stills: ReturnType<typeof recorder>[] = [];
    const picture = hostPicture<number>(
      canvas,
      part,
      (c) => {
        const r = recorder("canvas2d", c);
        stills.push(r);
        return r.picture;
      },
      false,
    );
    picture.resize(10, 10, 7);
    picture.setRunning(true);
    vi.advanceTimersByTime(5);
    expect(built.length).toBe(1);
    expect(built[0]?.told).toEqual(["resize 7", "running true"]);
    // Lost, then given back: built again with what it was told.
    canvas.dispatchEvent(new Event("webglcontextlost", { cancelable: true }));
    expect(built[0]?.told).toContain("destroyed");
    canvas.dispatchEvent(new Event("webglcontextrestored"));
    vi.advanceTimersByTime(5);
    expect(built.length).toBe(2);
    expect(built[1]?.told).toEqual(["resize 7", "running true"]);
    // Lost for good: the still, on a fresh canvas, after the wait.
    const lost = new Event("webglcontextlost", { cancelable: true });
    canvas.dispatchEvent(lost);
    expect(lost.defaultPrevented).toBe(true);
    vi.advanceTimersByTime(RESTORE_WAIT_MS + 5);
    expect(stills.length).toBe(1);
    expect(picture.mode).toBe("canvas2d");
    expect(picture.element).not.toBe(canvas);
    expect(stills[0]?.told).toEqual(["resize 7", "running true"]);
    picture.destroy();
    vi.unstubAllGlobals();
  });

  it("waits for a context lost while its programs compile instead of drawing its still at once", () => {
    vi.useFakeTimers();
    vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => setTimeout(() => f(0), 0) as unknown as number);
    vi.stubGlobal("cancelAnimationFrame", (h: number) => clearTimeout(h));
    const canvas = document.createElement("canvas");
    document.body.append(canvas);
    const lost = { now: false };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (
      this: HTMLCanvasElement,
      kind: string,
    ) {
      return kind === "webgl2" ? fakeGl(this, "ANGLE (NVIDIA GeForce)", lost) : null;
    } as never);
    let built = 0;
    // A lost context answers every question with nothing: the programs "fail" while it is lost.
    const part: WebglPart<number> = {
      attributes: {},
      start: () => ({
        done: () => {
          if (lost.now) throw new Error("A program failed.");
          return true;
        },
        build: () => {
          built++;
          return recorder("webgl2", canvas).picture;
        },
      }),
    };
    const stills: unknown[] = [];
    const picture = hostPicture<number>(
      canvas,
      part,
      (c) => {
        stills.push(c);
        return recorder("canvas2d", c).picture;
      },
      false,
    );
    lost.now = true;
    canvas.dispatchEvent(new Event("webglcontextlost", { cancelable: true }));
    vi.advanceTimersByTime(5);
    expect(stills.length).toBe(0);
    lost.now = false;
    canvas.dispatchEvent(new Event("webglcontextrestored"));
    vi.advanceTimersByTime(5);
    expect(built).toBe(1);
    expect(picture.mode).toBe("webgl2");
    expect(picture.element).toBe(canvas);
    picture.destroy();
    vi.unstubAllGlobals();
  });

  it("tells a picture that has gone nothing more (a resize or a repaint asked for after it reaches no renderer)", () => {
    const canvas = document.createElement("canvas");
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    const still = recorder("canvas2d", canvas);
    const picture = hostPicture<number>(canvas, { attributes: {}, start: vi.fn() }, () => still.picture, false);
    picture.destroy();
    picture.resize(100, 100, 1);
    picture.setColours({
      ink: [0, 0, 0],
      context: [0.5, 0.5, 0.5],
      accent: [0, 0, 1],
      paper: [1, 1, 1],
      history: [0, 0, 1],
      event: [1, 0, 0],
      handoff: [0, 1, 0],
      external: [0, 1, 1],
      dark: false,
    });
    picture.setRunning(true);
    expect(still.told).toEqual(["destroyed"]);
  });

  it("gives no WebGL context up on purpose anywhere (a canvas is let go instead)", () => {
    const root = join(import.meta.dirname, "..", "src");
    const files = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
        d.isDirectory() ? files(join(dir, d.name)) : /\.(ts|tsx)$/.test(d.name) ? [join(dir, d.name)] : [],
      );
    const found = files(root).filter((f) => readFileSync(f, "utf8").includes("loseContext"));
    expect(found).toEqual([]);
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
    const strip = createStrip(document.createElement("canvas"), pig, { reduced: false, strong: [2], painted });
    strip.resize(400, 160, flatFrame(10, 390, 10, 150));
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

describe("the lineages in the light theme: an engraving in black ink whose light is ink", () => {
  it("maps the field's density to neutral ink only, from 6 % for the faintest line to 88 % at the densest", () => {
    const palette = paletteOf(lightInks);
    for (const colour of [palette.line, palette.young, palette.deep, palette.tint, palette.thread])
      expect(chroma(colour)).toBeLessThan(0.02);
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

  it("draws the light as a drop of the accent (a head of 1.5 px, a tail of 28 px), its line a step darker for 1.6 s", () => {
    const { drop, trail } = PULSE_PASSES.light;
    const offsets = drop.map(([o]) => o);
    // The hairlines of one device pixel side by side: the head is as wide as their span plus one pixel.
    expect(Math.max(...offsets) - Math.min(...offsets) + 1).toBeCloseTo(1.5);
    expect(Math.max(...drop.map(([, , tail]) => tail))).toBe(28);
    expect(trail.seconds).toBe(1.6);
    expect(trail.alpha).toBeGreaterThan(0);
  });

  it("draws the rings' ticks in true ink in the light (the new ids in the ink, the retirements in the context's)", () => {
    vi.useFakeTimers();
    vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => setTimeout(() => f(0), 0) as unknown as number);
    vi.stubGlobal("cancelAnimationFrame", (h: number) => clearTimeout(h));
    const styles = new Set<string>();
    const context = new Proxy(
      {},
      {
        get: (_t, key) => (key === "canvas" ? undefined : () => undefined),
        set: (_t, key, value) => {
          if (key === "strokeStyle") styles.add(String(value));
          return true;
        },
      },
    );
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (kind: string) {
      return kind === "2d" ? context : null;
    } as never);
    const model = ringsOf(history, [{ name: "A", first: 10, last: 12 }]);
    const layer = document.createElement("div");
    const rings = createRings(document.createElement("canvas"), layer, model, {
      reduced: true,
      journey: [],
      stepped: false,
    });
    rings.setColours(lightInks);
    rings.resize(800, 600, {
      place: { form: "disc", cx: 400, cy: 300, inner: 20, outer: 200, horizon: null },
      labels: [],
    });
    vi.advanceTimersByTime(200);
    const css = (rgb: readonly number[]) => `rgb(${rgb.map((v) => Math.round(v * 255)).join(" ")}`;
    const used = [...styles];
    expect(used.some((s) => s.startsWith(css(lightInks.ink)))).toBe(true);
    expect(used.some((s) => s.startsWith(css(lightInks.context)))).toBe(true);
    expect(used.some((s) => s.startsWith(css(lightInks.history)))).toBe(false);
    rings.destroy();
  });
});

describe("what makes a visitor return", () => {
  it("says once what is new since the graph was last seen, from /history, and nothing on a first visit", async () => {
    vi.resetModules();
    const seen = await import("../src/lib/hero/seen");
    window.localStorage.setItem("idtrack-seen", JSON.stringify({ sus_scrofa: 11 }));
    expect(seen.seenBefore("sus_scrofa", 12)).toBe(11);
    // Noted for the next visit; the same answer for the rest of this page load.
    expect(JSON.parse(window.localStorage.getItem("idtrack-seen") ?? "{}")).toEqual({ sus_scrofa: 12 });
    expect(seen.seenBefore("sus_scrofa", 12)).toBe(11);
    expect(seen.grownSince(11, [10, 11, 12])).toEqual([12]);
    expect(seen.grownSince(null, [10, 11, 12])).toEqual([]);
    expect(seen.grownSince(12, [10, 11, 12])).toEqual([]);
    expect(grownWords([12], history)).toBe("new since your last visit: Ensembl 12, 45 new gene ids");
    expect(grownWords([11, 12], history)).toBe("new since your last visit: Ensembl 11 to 12, 65 new gene ids");
    // A first visit keeps the release and says nothing.
    expect(seen.seenBefore("homo_sapiens", 115)).toBeNull();
    vi.resetModules();
    const next = await import("../src/lib/hero/seen");
    expect(next.grownSince(next.seenBefore("sus_scrofa", 12), [10, 11, 12])).toEqual([]);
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

  it("is inked before its room is measured without drawing, then drawn coarse and whole, its words with the first pixels", async () => {
    vi.resetModules();
    vi.useFakeTimers();
    frames();
    const puts = recorded();
    const { createField: make } = await import("../src/components/explore/field");
    const layer = document.createElement("div");
    const word = document.createElement("span");
    word.dataset["reveal"] = "0.5";
    word.style.opacity = "0";
    layer.append(word);
    const painted = vi.fn();
    const field = make(document.createElement("canvas"), layoutLineages(lineages), { reduced: true, layer, painted });
    expect(field.mode).toBe("canvas2d");
    expect(() => {
      field.setColours(lightInks);
    }).not.toThrow();
    vi.advanceTimersByTime(500);
    expect(puts).toEqual([]);
    field.resize(800, 400, flatFrame(10, 790, 10, 390));
    vi.advanceTimersByTime(5000);
    // The coarse whole picture first (its bands put on a canvas of its own and drawn scaled), then the field at its
    // own resolution, in place, by bands of at most 32 rows.
    const scaled = puts.indexOf("scaled");
    expect(scaled).toBeGreaterThan(0);
    expect(puts.slice(0, scaled).every((p) => p.startsWith("put "))).toBe(true);
    const fine = puts.slice(scaled + 1);
    expect(fine.length).toBeGreaterThan(1);
    expect(fine.every((p) => /^put \d+$/.test(p) && Number(p.slice(4)) <= 32)).toBe(true);
    expect(painted).toHaveBeenCalledTimes(1);
    expect(word.style.opacity).toBe("1");
    expect(field.stats().frames).toBe(1);
    // Held once drawn: no size (its tab hidden), or the same size and place, draws nothing again.
    const before = puts.length;
    field.resize(0, 0, flatFrame(0, 0, 0, 0));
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

  it("bounds each slice of its work by the clock inside its units, the coarse drawing as the fine", async () => {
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
    // The coarse drawing too is drawn over several frames.
    expect(painted).not.toHaveBeenCalled();
    vi.advanceTimersByTime(60_000);
    expect(painted).toHaveBeenCalledTimes(1);
    expect(field.stats().frames).toBe(1);
    expect(rafs()).toBeGreaterThan(20);
    field.destroy();
  });

});
