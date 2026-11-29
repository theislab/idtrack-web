// @vitest-environment jsdom
// The home's three pictures are read from the api's data exactly and drawn only where the words leave room: the
// lineages' layout, their fans sampled per pixel, their field's map and the still's density; the rings' counts, their
// one pitch and their place; the cords' journeys, their plies, knots and threads, their room and their card; the words
// said beside the pointer, on the axis and in the caption; the caption's words of a failure; the journey each visit
// follows (drawn, never stored); and how a picture is drawn (no WebGL pass where WebGL draws in software, a lost
// context built again or the still drawn, and nothing told to a picture that has gone).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, TimeoutError, UnreachableError } from "../src/api/client";
import type { ConversionResult, HistoryResponse, LineagesResponse, ShowcaseResponse } from "../src/api/types";
import {
  hostPicture,
  reachOf,
  RESTORE_WAIT_MS,
  softwareRenderer,
  type Picture,
  type WebglPart,
} from "../src/components/hero/canvas";
import {
  AXIS_ROOM,
  edgeWeight,
  fanSampling,
  fieldAt,
  frameOf,
  placeOf,
  revealedAt,
  sampledGaps,
  type FieldFrame,
} from "../src/components/hero/field";
import { density, line, mapped } from "../src/lib/hero/density";
import {
  arcOf,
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
import { cordsGeometry, geometryBox, PASS, SHAPE } from "../src/lib/hero/cordsGeometry";
import {
  cardPlace,
  convolutedAnswers,
  cordCounts,
  cordOf,
  cordsLayout,
  cordsOf,
  cordsRoom,
  cordsSentence,
  cordWords,
  KNOT,
  MOST_THREADS,
  nearestCord,
  yOf,
} from "../src/lib/hero/cordsModel";
import { failureWords } from "../src/lib/hero/failure";
import { journeyReleases } from "../src/lib/hero/journey";
import { planOf } from "../src/lib/useRequest";
import {
  COHORT_EASE,
  DOT_FLOATS,
  EDGE_FLOATS,
  idAt,
  layoutLineages,
  MAX_OPEN,
  SEGMENT_FLOATS,
  simplified,
} from "../src/lib/hero/lineageLayout";
import { journeyKind, lateStep, liftedOf, ringLifted, sampledWords, visitWords } from "../src/lib/hero/words";
import { convolution, journeySteps, journeyStepsText } from "../src/lib/path/steps";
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

describe("the lineages' layout", () => {
  it("stands each release's active ids on one side of the centre, oldest nearest it, and draws only what the api says", () => {
    const layout = layoutLineages(lineages, [12]);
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
    expect(layout.pulseEdges.length).toBe(EDGE_FLOATS);
    expect(layout.pulseDots.length).toBe(layout.dots.length);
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
    expect(sampledWords({ from: 11, to: 12, fans: 2705, every: 10 })).toBe(
      `${groupedInteger(2705)} fan curves at 11 to 12, each fan's outer two and one in 10 of the others drawn`,
    );
  });

  it("orders a cohort's families by a hash, and opens a cohort from the outline's edge over its first releases", () => {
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
    // The cohort of 12 opens over its first releases from the edge of the ids already there: at 12 it takes at most
    // MAX_OPEN of the field's height beyond them (and the first release's cohort the same, from the centre).
    const reach = (k: number, from: number, to: number) =>
      Math.max(
        0,
        ...[...(layout.columns[k] ?? [])]
          .filter((i) => i >= from && i < to)
          .map((i) => Math.abs(layout.y[i * n + k] ?? 0)),
      );
    expect(reach(2, 20, ids) - reach(2, 0, 20)).toBeLessThanOrEqual(MAX_OPEN + 1 / layout.widest);
    expect(reach(2, 20, ids)).toBeGreaterThan(reach(2, 0, 20));
    const own = (k: number) => reach(k, 20, ids) - reach(k, 0, 20);
    expect(own(3) - own(2)).toBeLessThanOrEqual(MAX_OPEN + 1 / layout.widest);
    expect(own(3)).toBeGreaterThan(own(2));
    expect(COHORT_EASE).toBe(2);
    expect(reach(0, 0, 20)).toBeLessThan(reach(1, 0, 20));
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
    expect(drawn(layout.lines.pulses)).toBeGreaterThan(0);
  });
});

describe("the lineages' field", () => {
  const frame: FieldFrame = { far: { x: 40, top: 600, bottom: 760 }, near: { x: 1400, top: 200, bottom: 760 } };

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
      // On a window wider than the column by more than 96 px the field runs to 48 px short of its edge.
      expect(f.near.x).toBe(width === 1440 ? 1440 - 48 : room.right);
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

describe("the rings", () => {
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

describe("the lineages' words", () => {
  const layout = layoutLineages(lineages);
  it("say 'on a showcase journey' only of an id a journey's path passes; of its family's other ids, 'in the family'", () => {
    const on = new Set(["A"]);
    expect(liftedOf(layout, 0, { x: 0, y: 0 }, on).line).toMatch(/on a showcase journey$/);
    expect(liftedOf(layout, 1, { x: 0, y: 0 }, on).line).toMatch(/in the family of a showcase journey$/);
    expect(liftedOf(layout, 2, { x: 0, y: 0 }, on).line).not.toMatch(/showcase/);
    expect(liftedOf(layout, 2, { x: 0, y: 0 }, on).line).toBe("active 10–13 · 2 new versions");
  });

  it("name on the axis the release after the first at which the most gene ids were new, unless an assembly begins there", () => {
    const history = {
      releases: [
        { release: 48, genes_active: 30_000, versions_active: 30_000, created: 30_000 },
        { release: 55, genes_active: 40_000, versions_active: 40_000, created: 15_000 },
        { release: 113, genes_active: 87_000, versions_active: 87_000, created: 16_878 },
      ],
    } as HistoryResponse;
    expect(lateStep(history, [55])).toEqual({ release: 113, created: 16_878 });
    expect(lateStep(history, [55, 113])).toBeNull();
    expect(lateStep(null, [])).toBeNull();
  });
});

describe("the cords", () => {
  const answers = conversions()
    .map((c) => c.result)
    .filter((r) => r.path?.steps.length);
  const showcaseOf = (results: ConversionResult[]) =>
    ({
      organism: "homo_sapiens",
      content_digest: null,
      checked_on: null,
      journeys: results.map((result) => ({
        query: {
          identifier: result.query_id,
          from_release: null,
          to_release: null,
          final_database: null,
          explain: true,
        },
        result,
        error: null,
      })),
      cases: [],
    }) as ShowcaseResponse;
  const showcase = showcaseOf(answers);
  const span = { first: 48, last: 115, changes: [55, 76] };
  const model = cordsOf(showcase, 18, span);
  const node = (id: string, kind: string, active: [number, number | null][]) => ({
    id,
    kind,
    label: id,
    databases: [],
    active,
    assemblies: [],
    non_reference: [],
    places: [],
  });
  const step = (over: Record<string, unknown>) => ({
    kind: "history",
    source: null,
    target: "",
    key: 0,
    release: null,
    old_release: null,
    new_release: null,
    weight: 1,
    splits: 0,
    merges: 0,
    databases: [],
    assembly: 37,
    old_assembly: 37,
    reason: "new_version",
    places: null,
    ...over,
  });
  /** An answer read at 60 from a gene id without its version: the gene at .1, a new version at 64→65, a split at
   *  69→70 into ENSG2 (which passed to 8 other ids too), ENSG1 still active at 70 and 71 beside it; then a bridge
   *  through a name at 80 to ENSG3, answered at 90. */
  const walk = {
    ...answers[0],
    query_id: "ENSG1",
    from_release: 60,
    to_release: 90,
    candidates: [
      { ...answers[0]?.candidates[0], target: "ENSG3.1", best: true, path: [0, 1, 2, 3, 4], final_path: [] },
    ],
    path: {
      nodes: [
        node("ENSG1", "base_ensembl_gene", [[48, null]]),
        node("ENSG1.1", "ensembl_gene", [[55, 64]]),
        node("ENSG1.2", "ensembl_gene", [[65, 71]]),
        node("ENSG2.1", "ensembl_gene", [[70, 80]]),
        node("NAME", "external", []),
        node("ENSG3.1", "ensembl_gene", [[80, null]]),
      ],
      steps: [
        step({ kind: "entry", reason: "entry", source: "ENSG1", target: "ENSG1.1", release: 60 }),
        step({ source: "ENSG1.1", target: "ENSG1.2", old_release: 64, new_release: 65 }),
        step({ source: "ENSG1.2", target: "ENSG2.1", old_release: 69, new_release: 70, splits: 8, reason: "split" }),
        step({ kind: "bridge_near", reason: "bridge_near", source: "ENSG2.1", target: "NAME", release: 80 }),
        step({ kind: "bridge_far", reason: "bridge_far", source: "NAME", target: "ENSG3.1", release: 80 }),
      ],
    },
  } as unknown as ConversionResult;

  it("hang the most convoluted answers by the one measure, each counting its steps as every page does", () => {
    const chosen = convolutedAnswers(showcase, 18);
    expect(model.cords.map((c) => c.identifier)).toEqual(chosen.map((r) => r.query_id));
    const totals = chosen.map((r) => convolution(r).total);
    expect(totals).toEqual([...totals].sort((a, b) => b - a));
    chosen.forEach((r, j) => {
      const cord = model.cords[j];
      expect(cord?.steps).toBe(journeySteps(r).length);
      expect(cord?.stepsText).toBe(journeyStepsText(r));
      // A knot or grain for every step of the history on the best path, and nothing for another.
      const history = journeySteps(r).filter((s) => s.kind === "history" || s.kind === "self_loop");
      expect(cord?.knots.length).toBe(history.length);
      expect(cord?.lo).toBeLessThanOrEqual(cord?.hi ?? 0);
    });
    expect(model.ticks).toEqual([50, 60, 70, 80, 90, 100, 110]);
    expect(model.changes).toEqual([55, 76]);
  });

  it("twist one ply per stable id over its versions' releases, knot each step by its kind, and count another database truly", () => {
    const cord = cordOf(walk, 48, 115);
    expect(cord.lo).toBe(60);
    expect(cord.hi).toBe(90);
    // ENSG1's versions run 55–71 (clipped to the cord, half a release out), ENSG2 70–80, ENSG3 from 80: three plies,
    // ENSG1 and ENSG2 side by side at 70 and 71 (two slots), the tones alternating as the walk meets them.
    expect(cord.plies.map((p) => [p.id, p.from, p.to, p.slots, p.tone])).toEqual([
      ["ENSG1", 60, 71.5, 2, 0],
      ["ENSG2", 69.5, 80.5, 2, 1],
      ["ENSG3", 79.5, 90, 2, 0],
    ]);
    expect(new Set(cord.plies.slice(0, 2).map((p) => p.slot)).size).toBe(2);
    expect(cord.knots).toEqual([
      { at: 64.5, kind: KNOT.version, splits: 0, merges: 0 },
      { at: 69.5, kind: KNOT.fan, splits: 8, merges: 0 },
    ]);
    // The entry from a gene id without its version is no other database; the bridge's two steps are.
    expect(cord.external).toBe(2);
    expect(cord.bridges).toBe(1);
    expect(cord.sleeves).toEqual([{ from: 80, to: 80, end: null }]);
    const named = cordOf(
      {
        ...walk,
        path: {
          ...walk.path,
          nodes: walk.path?.nodes.map((n) => (n.id === "ENSG1" ? { ...n, kind: "external" } : n)) ?? [],
        },
      } as ConversionResult,
      48,
      115,
    );
    expect(named.external).toBe(3);
    expect(named.sleeves[0]).toEqual({ from: 60, to: 60, end: "query" });
  });

  it("give a split a thread for each other id, six at most and then a tuft, below the knot (a merge's above)", () => {
    const one = cordsOf(showcaseOf([walk]), 1, span);
    const room = { left: 700, top: 80, right: 1336, bottom: 840 };
    const layout = cordsLayout(one, room, 60);
    const geometry = cordsGeometry(one, layout);
    const ends = geometry.sprites.filter((s) => s.shape === SHAPE.end);
    expect(ends.length).toBe(MOST_THREADS);
    const knotY = yOf(layout, one, 69.5);
    for (const e of ends) expect(e.y).toBeGreaterThan(knotY);
    const hairs = geometry.lines.filter((l) => l.pass === PASS.thread && l.width < 0.5);
    expect(hairs.length).toBeGreaterThan(0);
    expect(cordWords(one.cords[0] ?? cordOf(walk, 48, 115)).line).toBe("→ ENSG3.1 · 60→90 · 5 steps · 8 other ids");
  });

  it("hang right of the words where 280 px are free, else under them, inside the column and above the caption", () => {
    const column = { left: 104, right: 1336 };
    const blocks = [
      { left: 104, top: 120, right: 650, bottom: 270 },
      { left: 104, top: 290, right: 670, bottom: 340 },
      { left: 88, top: 361, right: 498, bottom: 433 },
    ];
    const caption = { left: 104, top: 860, right: 1336, bottom: 880 };
    const wide = cordsRoom(1440, 900, blocks, caption, column);
    expect(wide).toEqual({ left: 718, top: 36, right: 1336, bottom: 848 });
    const phone = cordsRoom(
      390,
      780,
      [{ left: 16, top: 80, right: 374, bottom: 400 }],
      {
        left: 16,
        top: 740,
        right: 374,
        bottom: 770,
      },
      { left: 16, right: 374 },
    );
    expect(phone).toEqual({ left: 16, top: 408, right: 374, bottom: 728 });
    expect(
      cordsRoom(320, 300, [{ left: 16, top: 16, right: 304, bottom: 250 }], null, { left: 16, right: 304 }),
    ).toBeNull();
    // Every mark inside the room, so inside the column.
    for (const room of [wide, phone])
      if (room) {
        const box = geometryBox(cordsGeometry(model, cordsLayout(model, room, 58)));
        expect(box.left).toBeGreaterThanOrEqual(room.left);
        expect(box.right).toBeLessThanOrEqual(room.right);
        expect(box.top).toBeGreaterThanOrEqual(room.top);
        expect(box.bottom).toBeLessThanOrEqual(room.bottom);
      }
  });

  it("name the cord nearest the pointer on a card clear of every label, and say the counts in at most 120 words", () => {
    const room = { left: 718, top: 36, right: 1336, bottom: 848 };
    const layout = cordsLayout(model, room, 58);
    const j = nearestCord(layout, { x: (layout.x[3] ?? 0) + 4, y: 400 });
    expect(j).toBe(3);
    expect(nearestCord(layout, { x: room.left - 200, y: 400 })).toBe(-1);
    const label = { left: layout.scale - 40, top: 390, right: layout.labels, bottom: 410 };
    const card = { width: 300, height: 56 };
    const at = cardPlace(layout, 0, { x: layout.x[0] ?? 0, y: 400 }, card, [label]);
    expect(at.x).toBeGreaterThanOrEqual(layout.scale);
    expect(at.x + card.width).toBeLessThanOrEqual(room.right);
    const sentence = cordsSentence(model, {
      name: "Homo sapiens",
      assemblies: new Map([
        [55, "GRCh37"],
        [76, "GRCh38"],
      ]),
      endpoint: "GET /api/v1/organisms/homo_sapiens/showcase",
      visit: 0,
    });
    expect(sentence.split(/\s+/).length).toBeLessThanOrEqual(120);
    const counts = cordCounts(model);
    expect(sentence).toContain(`${String(counts.versions)} grain`);
    expect(sentence).toContain(model.cords[0]?.identifier ?? "?");
    // The journey of the visit, named in the words every picture names it in.
    expect(sentence).toContain(`The journey this visit follows is ${model.cords[0]?.identifier ?? "?"} to `);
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
    const canvasModule = await import("../src/components/hero/canvas");
    const canvas = document.createElement("canvas");
    canvas.width = 800;
    const start = vi.fn();
    const still = recorder("canvas2d", canvas);
    const picture = canvasModule.hostPicture<number>(canvas, { attributes: {}, start }, () => still.picture, false);
    expect(picture.mode).toBe("canvas2d");
    expect(start).not.toHaveBeenCalled();
    // Only the probe of one pixel was asked for WebGL2, once for the page.
    expect(asked).toEqual(["webgl2:1"]);
    expect(canvasModule.pageGraphics()).toEqual({ webgl2: true, software: true });
    expect(softwareRenderer("llvmpipe (LLVM 15.0.7, 256 bits)")).toBe(true);
    expect(softwareRenderer("ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)")).toBe(false);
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
