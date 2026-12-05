// @vitest-environment jsdom
// The home's picture, the rings, is read from the api's data exactly and drawn only where the words leave room: the
// rings' counts, their one pitch and their place; the words said beside the pointer and in the caption; the caption's
// words of a failure; the journey each visit follows (drawn, never stored); and how a picture is drawn (no WebGL pass
// where WebGL draws in software, one live context, a lost context built again or the still drawn, and nothing told to
// a picture that has gone).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, TimeoutError, UnreachableError } from "../src/api/client";
import type { HistoryResponse } from "../src/api/types";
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
  createRings,
  pictureEnds,
  pitchOf,
  radiusOf,
  ringAt,
  ringLabels,
  ringsOf,
  ringsPlace,
  ticksOf,
} from "../src/components/hero/rings";
import { failureWords } from "../src/lib/hero/failure";
import { journeyReleases } from "../src/lib/hero/journey";
import { planOf } from "../src/lib/useRequest";
import { grownParts, journeyKind, placeLift, ringLifted, visitWords } from "../src/lib/hero/words";
import { journeyStepsText } from "../src/lib/path/steps";
import { conversions } from "./fixtures";

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  window.localStorage.clear();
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
    expect(pitchOf(rings) * 45).toBeCloseTo(Math.PI * 2);
    expect(pitchOf(rings) * 20).toBeCloseTo((Math.PI * 2 * 20) / 45);
  });

  it("say '1 split or merge', '4 splits or merges' beside the pointer, the documentation's words", () => {
    expect(ringLifted(rings, 2, { x: 0, y: 0 }).line).toMatch(/· 1 split or merge$/);
    expect(ringLifted(rings, 1, { x: 0, y: 0 }).line).toMatch(/· 4 splits or merges$/);
    expect(ringLifted(rings, 1, { x: 0, y: 0 }).title).toBe("Release 11 · Sscrofa11.1");
  });

  it("place the card beside the pointer from its own size, inside the field and the window, clear of the words", () => {
    const bounds = { left: 0, top: 0, right: 1366, bottom: 700 };
    const size = { width: 600, height: 52 };
    // Room to the right and above: there, 16 px beside the point.
    expect(placeLift({ x: 300, y: 400 }, size, bounds, [])).toEqual({ x: 316, y: 340 });
    // Near the right edge: to the point's left, never past the edge.
    expect(placeLift({ x: 1200, y: 400 }, size, bounds, [])).toEqual({ x: 584, y: 340 });
    // No side clear: moved inside the bounds, the place that covers least of the words.
    const words = [{ left: 0, top: 0, right: 700, bottom: 300 }];
    for (const p of [
      { x: 690, y: 100 },
      { x: 1360, y: 690 },
      { x: 20, y: 20 },
    ]) {
      const at = placeLift(p, { width: 900, height: 52 }, bounds, words);
      expect(at.x).toBeGreaterThanOrEqual(0);
      expect(at.x + 900).toBeLessThanOrEqual(1366);
      expect(at.y).toBeGreaterThanOrEqual(0);
      expect(at.y + 52).toBeLessThanOrEqual(700);
    }
    // A card that fits below the words is put there rather than over them.
    expect(placeLift({ x: 690, y: 290 }, { width: 900, height: 52 }, bounds, words).y).toBeGreaterThanOrEqual(300);
  });

  it("draw the fans at the ticks' pitch in a unit of their own: the smallest round one whose spokes make a turn", () => {
    // Human ring 55: 1 169 fans at 10 a spoke are 117 spokes (116 whole and one of 0.9), at the pitch of its ticks.
    expect(ticksOf(1_169, 10)).toEqual({ whole: 116, rest: 0.9 });
    expect(pitchOf({ turn: 169 })).toBeCloseTo((Math.PI * 2) / 169);
    // The fans set no pitch: where they outnumber every run of ids, their unit grows until their spokes make a turn.
    const fanned = ringsOf(
      {
        ...history,
        transitions: history.transitions.map((t) => ({ ...t, one_to_many: 60, many_to_one: 0 })),
      },
      [{ name: "Sscrofa10.2", first: 10, last: 12 }],
    );
    expect(fanned.fans).toEqual([0, 60, 60]);
    expect(fanned.turn).toBe(45);
    expect(fanned.fanUnit).toBe(2);
    expect(pitchOf(fanned) * Math.ceil(60 / fanned.fanUnit)).toBeLessThanOrEqual(Math.PI * 2);
    expect(rings.fanUnit).toBe(1);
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
      // How far its ticks reach beyond the outermost ring: the longest, every tenth, 1.75 ticks.
      const reach = 1.75 * Math.max(3.5, Math.min(9, (1.45 * (place.outer - place.inner)) / 67));
      // A whole disc, its ticks clear of the words by the margin (40 px; 12 on a phone) and above the caption.
      expect(Math.hypot(place.cx - nearestX, place.cy - nearestY), String(width)).toBeGreaterThanOrEqual(
        place.outer + reach + (width < 720 ? 12 : 40) - 1e-6,
      );
      expect(place.cy + place.outer + reach, String(width)).toBeLessThan(caption);
      // The disc and its ticks within the picture's ends: the column's left edge, and its right edge or 48 px short
      // of the window's.
      const ends = pictureEnds(r);
      expect(ends.right, String(width)).toBe(width > right - box.left + 96 ? width - 48 : right);
      // One rule for the picture's width: the rings' ends are the reach `reachOf` gives the window.
      expect(ends.right, String(width)).toBe(reachOf(width, right));
      expect(place.cx + place.outer + reach, String(width)).toBeLessThanOrEqual(ends.right + 1e-6);
      expect(place.cx - place.outer - reach, String(width)).toBeGreaterThanOrEqual(ends.left - 1e-6);
    }
    // A phone of 390 by 844: a whole disc under the words, its ticks starting at most 40 px under the actions (whose
    // box, 16 px about them, is the words' foot).
    const phone = ringsPlace(room(390, 788, { left: 16, top: 40, right: 374, bottom: 416 }, 790, 374), 68);
    expect(phone?.outer).toBeGreaterThanOrEqual(155);
    if (phone) expect(phone.cy - phone.outer - 16 - (416 - 16)).toBeLessThanOrEqual(40);
    // A wide window: the whole disc beside the words, against the edge 48 px short of the window's (the picture's one
    // right edge), its ticks reaching it.
    const wide = ringsPlace(room(2560, 1376, { left: 640, top: 200, right: 1240, bottom: 700 }, 1330, 1920), 68);
    if (wide) {
      const ticks = 1.75 * Math.max(3.5, Math.min(9, (1.45 * (wide.outer - wide.inner)) / 67));
      expect(wide.cx + wide.outer + ticks).toBeCloseTo(2512, 0);
    }
    // Where no disc worth drawing has room: none (never half a disc).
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
      fanUnit: 10,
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
        // No count stands on the disc: the busiest ring's is said beside the pointer and to a screen reader.
        expect(
          labels.find((l) => l.release === String(g.busiest)),
          said,
        ).toBeUndefined();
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

  it("keep the first ring and the last on a phone, and the assembly in force where it has room", () => {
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
        const labels = ringLabels(model, place, r).map((l) => [l.release, l.name]);
        const inForce = g.bands[2];
        const said = `${String(r.width)}x${String(r.height)}`;
        // The first and the last ring always; the assembly in force where its label has room (a phone of 390 px), and
        // nothing else.
        // (The first ring keeps its assembly's name; its release number gives way where the disc is small.)
        expect(labels[0]?.[1], said).toBe(g.bands[0][0]);
        expect([String(g.first), ""]).toContain(labels[0]?.[0]);
        expect(labels.at(-1), said).toEqual([String(g.last), ""]);
        expect(labels.length, said).toBeLessThanOrEqual(3);
        if (r.width === 390) expect(labels[1]?.[1], said).toBe(inForce[0]);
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
    // The showcase's tie of two merged genes, each reached through a shared identifier.
    const tie = conversions().find((c) => c.entry.name === "convert_merged_back_shared_identifier")?.result;
    if (!tie) throw new Error("no tie through shared identifiers");
    expect(tie.query_id).toBe("ENSG00000255833");
    expect(journeyStepsText(tie)).toBe("7 steps");
    // The other best candidate's steps also step at 54; the first best path's do not.
    expect(journeyReleases(tie)).toEqual([49, 56, 60, 61, 62, 96, 115]);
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

describe("the rings in the light theme", () => {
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
      journey: null,
      stepped: false,
    });
    rings.setColours(lightInks);
    rings.resize(800, 600, {
      place: { cx: 400, cy: 300, inner: 20, outer: 200 },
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
    expect(seen.seenBefore("sus_scrofa", [10, 11, 12])).toBe(11);
    // Noted for the next visit; the same answer for the rest of this page load.
    expect(JSON.parse(window.localStorage.getItem("idtrack-seen") ?? "{}")).toEqual({ sus_scrofa: 12 });
    expect(seen.seenBefore("sus_scrofa", [10, 11, 12])).toBe(11);
    expect(seen.grownSince(11, [10, 11, 12])).toEqual([12]);
    expect(seen.grownSince(null, [10, 11, 12])).toEqual([]);
    expect(seen.grownSince(12, [10, 11, 12])).toEqual([]);
    expect(grownParts([12], history)).toEqual({
      releases: "new since your last visit: Ensembl 12",
      created: "45 new gene ids",
    });
    expect(grownParts([11, 12], history)).toEqual({
      releases: "new since your last visit: Ensembl 11 to 12",
      created: "65 new gene ids",
    });
    // A first visit keeps the release and says nothing.
    expect(seen.seenBefore("homo_sapiens", [114, 115])).toBeNull();
    vi.resetModules();
    const next = await import("../src/lib/hero/seen");
    expect(next.grownSince(next.seenBefore("sus_scrofa", [10, 11, 12]), [10, 11, 12])).toEqual([]);
  });
});
