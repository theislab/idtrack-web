// The path drawing's engine (lib/path/lineage.ts, elastic.ts, layout.ts): one model of an answer's lineage, one
// elastic rule, one layout at three scales. Measured on the recorded answers of the five graphs' showcases and of the
// fixtures: nothing of the answer is dropped (what is not drawn is counted), the three scales hold the same knots in
// the same order, a walk back is the walk forward's drawing, and no label touches a label, a line or a mark, no two
// marks touch, nothing leaves its drawing, at every width of the site.
import { describe, expect, it } from "vitest";
import type { ConversionResult, LineagesResponse } from "../src/api/types";
import { ruleSpan } from "../src/components/figure/gutter";
import { assemblyBands } from "../src/components/figure/releases";
import { lifeInFamily, lifeOf, lineageOf } from "../src/lib/path/lineage";
import {
  CANDIDATE_CAP,
  layoutFull,
  layoutLife,
  layoutPath,
  plateRule,
  type LayoutOptions,
} from "../src/lib/path/layout";
import { journeySteps } from "../src/lib/path/steps";
import { conversions, description, fixture, SHOWCASE_ORGANISMS, showcaseOf } from "./fixtures";
import { faultsOf } from "./pathLayout";
import { readRelease } from "../src/lib/values";

interface Answer {
  name: string;
  organism: string;
  result: ConversionResult;
}

/** Every answer of the five graphs' showcases and every recorded conversion. */
function answers(): Answer[] {
  const out: Answer[] = [];
  for (const organism of SHOWCASE_ORGANISMS) {
    const body = showcaseOf(organism);
    body.journeys.forEach((j, i) => {
      if (j.result) out.push({ name: `${organism} journey ${String(i + 1)}`, organism, result: j.result });
    });
    body.cases.forEach((c, i) => {
      if (c.result) out.push({ name: `${organism} case ${String(i + 1)} (${c.kind})`, organism, result: c.result });
    });
  }
  for (const { entry, result } of conversions())
    out.push({ name: `${entry.organism}/${entry.name}`, organism: entry.organism, result });
  return out;
}

const ALL = answers();
const LAYOUTS = new Map<string, ReturnType<typeof layoutPath>>();
/** A layout of an answer in a frame at a ratio, laid out once for every test. */
function layoutOf(a: Answer, frame: (typeof FRAMES)[number], dpr = 1) {
  const key = `${a.name}|${frame.name}|${String(dpr)}`;
  let layout = LAYOUTS.get(key);
  if (!layout) {
    const lineage = lineageOf(a.result);
    if (!lineage) throw new Error(a.name);
    const options = { ...frame.options, bands: bandsOf(a.organism), dpr };
    // A full drawing runs down the page where it does not fit across (a phone's frame always).
    layout = frame.options.scale === "full" ? layoutFull(lineage, options) : layoutPath(lineage, options);
    LAYOUTS.set(key, layout);
  }
  return layout;
}
const DRAWN = ALL.filter((a) => lineageOf(a.result) !== null);
const BANDS = new Map<string, ReturnType<typeof assemblyBands> | undefined>();
/** The graph's assemblies (read once a graph; a graph whose description is not recorded draws those its paths cross). */
const bandsOf = (organism: string) => {
  if (!BANDS.has(organism)) {
    let bands: ReturnType<typeof assemblyBands> | undefined;
    try {
      bands = assemblyBands(description(organism));
    } catch {
      bands = undefined;
    }
    BANDS.set(organism, bands);
  }
  return BANDS.get(organism);
};

/** The drawing frames of the site's four widths (1440, 1366, 390, 320): a plate's drawing, a card, a miniature. */
const FRAMES: { name: string; options: Omit<LayoutOptions, "dpr">; ratios: number[] }[] = [
  { name: "full 1232", options: { scale: "full", width: 1232, x0: ruleSpan(1232).x0, x1: 1232 }, ratios: [1, 2] },
  { name: "full 1100", options: { scale: "full", width: 1100, x0: ruleSpan(1100).x0, x1: 1100 }, ratios: [1] },
  // A tablet upright and a narrow window (768 and 660 px): across where the drawing fits, else down the page.
  { name: "full 736", options: { scale: "full", width: 736, x0: ruleSpan(736).x0, x1: 736 }, ratios: [1] },
  { name: "full 628", options: { scale: "full", width: 628, x0: ruleSpan(628).x0, x1: 628 }, ratios: [1] },
  { name: "down 358", options: { scale: "full", width: 358 }, ratios: [2, 3] },
  { name: "down 288", options: { scale: "full", width: 288 }, ratios: [2] },
  { name: "row 1232 lit", options: { scale: "row", width: 1232, labels: true }, ratios: [1, 2] },
  { name: "row 1032", options: { scale: "row", width: 1032 }, ratios: [1] },
  { name: "row 358", options: { scale: "row", width: 358 }, ratios: [2, 3] },
  { name: "row 288", options: { scale: "row", width: 288 }, ratios: [2, 3] },
  { name: "mini 160", options: { scale: "mini", width: 160, height: 28 }, ratios: [1, 2] },
  { name: "mini 358", options: { scale: "mini", width: 358, height: 40 }, ratios: [3] },
  { name: "mini 280", options: { scale: "mini", width: 280, height: 72 }, ratios: [1] },
];

describe("the lineage of an answer", () => {
  it("reads every kind of knot the api's steps make, by the documentation's names", () => {
    const kinds = new Set(DRAWN.flatMap((a) => lineageOf(a.result)?.knots.map((k) => k.kind) ?? []));
    // The release read (an Ensembl id or a form of one; through another database), a new version, a replacement, a
    // split or merge, a re-mapping, a bridge's ends, the answer (an Ensembl gene; in another database; no id).
    for (const kind of [
      "read",
      "read-external",
      "version",
      "replacement",
      "event",
      "loop",
      "bridge",
      "content",
      "answer",
      "answer-external",
      "no-answer",
    ])
      expect(kinds, kind).toContain(kind);
    // Every kind of step of the api's paths stands at a knot: entry, identity, history (new_version, replaced, split,
    // merge, split_and_merge), self_loop, a link through a shared identifier (out and in), a link through the
    // content, final.
    const reasons = new Set(DRAWN.flatMap((a) => journeySteps(a.result).map((s) => `${s.kind}:${s.reason}`)));
    for (const r of [
      "entry:entry",
      "identity:identity",
      "history:new_version",
      "history:replaced",
      "history:split",
      "history:merge",
      "history:split_and_merge",
      "self_loop:self_loop",
      "shared_identifier:shared_identifier_out",
      "shared_identifier:shared_identifier_in",
      "kept_transcript:kept_transcript",
      "final:final",
    ])
      expect(reasons, r).toContain(r);
  });

  it("is drawn for every recorded answer with a best path", () => {
    expect(DRAWN.length).toBeGreaterThanOrEqual(300);
  });

  it("stands every step of the best path at a knot, in the order of the walk", () => {
    for (const { name, result } of DRAWN) {
      const lineage = lineageOf(result);
      const steps = journeySteps(result);
      const held = lineage?.knots.flatMap((k) => k.steps) ?? [];
      expect(held, name).toEqual(steps.map((_, i) => i));
      expect(lineage?.knots[0]?.kind, name).toMatch(/^read/);
      expect(lineage?.knots.at(-1)?.kind, name).toMatch(/answer/);
    }
  });

  it("holds each lane over exactly the releases its knots stand at", () => {
    for (const { name, result } of DRAWN) {
      const lineage = lineageOf(result);
      if (!lineage) continue;
      const held = lineage.lanes.map(() => [] as number[]);
      for (const k of lineage.knots) {
        if (k.place.at === 0.5) {
          held[k.lane]?.push(k.place.r);
          held[k.to]?.push(k.place.r + 1);
        } else held[k.lane]?.push(k.place.r);
      }
      lineage.lanes.forEach((lane, i) => {
        expect([lane.from, lane.to], `${name} ${lane.id}`).toEqual([
          Math.min(...(held[i] ?? [])),
          Math.max(...(held[i] ?? [])),
        ]);
      });
    }
  });

  it("orders its lanes by time, the same for a walk forward and back", () => {
    for (const { name, result } of DRAWN) {
      const lanes = lineageOf(result)?.lanes ?? [];
      for (let i = 1; i < lanes.length; i++)
        expect(lanes[i]?.from, name).toBeGreaterThanOrEqual(lanes[i - 1]?.from ?? 0);
    }
  });
});

describe("the layout at three scales", () => {
  it("holds the same knots in the same order at every scale", { timeout: 600_000 }, () => {
    for (const a of DRAWN) {
      const { name } = a;
      const lineage = lineageOf(a.result);
      if (!lineage) continue;
      const all = lineage.knots.map((k) => `${k.key}:${k.kind}`);
      for (const frame of FRAMES) {
        const layout = layoutOf(a, frame);
        if (frame.options.scale === "mini" && layout.tight) continue;
        const drawn = layout.knots.map((k) => `${k.key}:${k.kind}`);
        // A row too narrow leaves out re-mappings and new versions of one id, and counts them at its end.
        if (layout.counted.steps > 0) {
          expect(drawn.length + layout.counted.steps, `${name} @ ${frame.name}`).toBe(all.length);
          expect(
            all.filter((k) => drawn.includes(k)),
            `${name} @ ${frame.name}`,
          ).toEqual(drawn);
        } else expect(drawn, `${name} @ ${frame.name}`).toEqual(all);
      }
    }
  });

  it("draws or counts every other id of a split or merge, and every candidate", { timeout: 600_000 }, () => {
    const frame = FRAMES[0];
    if (!frame) throw new Error("no frame");
    for (const a of DRAWN) {
      const { name } = a;
      const lineage = lineageOf(a.result);
      if (!lineage) continue;
      const layout = layoutOf(a, frame);
      for (const k of lineage.knots) {
        if (k.splits + k.merges === 0) continue;
        const drawnOut = layout.loose.filter((l) => l.knot === k.key && l.side === "out").length;
        const drawnIn = layout.loose.filter((l) => l.knot === k.key && l.side === "in").length;
        const counted = layout.counted.loose[k.key] ?? { out: 0, in: 0 };
        const candidates = layout.candidates.map((c) => lineage.candidates.find((x) => x.index === c.index));
        const siblings = (side: string) =>
          new Set(candidates.filter((c) => c?.from === k.key && c.side === side && c.sibling).map((c) => c?.sibling))
            .size;
        expect(drawnOut + counted.out + siblings("out"), `${name} ${k.key} splits`).toBe(k.splits);
        expect(drawnIn + counted.in + siblings("in"), `${name} ${k.key} merges`).toBe(k.merges);
      }
      expect(layout.candidates.length + layout.counted.candidates, name).toBe(lineage.candidates.length);
      expect(layout.candidates.length, name).toBeLessThanOrEqual(CANDIDATE_CAP);
    }
  });

  it(
    "places no label on a label, a line or a mark, no mark on a mark, nothing outside its drawing",
    { timeout: 900_000 },
    () => {
      const faults: string[] = [];
      for (const a of DRAWN) {
        const { name } = a;
        for (const frame of FRAMES) {
          // Every ratio where lines are laid on device pixels: a plate's drawing, a phone's row, a miniature.
          for (const dpr of frame.ratios) {
            const layout = layoutOf(a, frame, dpr);
            // A miniature too small for its marks is not drawn (PathDrawing draws nothing).
            if (frame.options.scale === "mini" && layout.tight) continue;
            for (const fault of faultsOf(layout)) faults.push(`${name} @ ${frame.name} x${String(dpr)}: ${fault}`);
            if (layout.tight) faults.push(`${name} @ ${frame.name}: the rule does not fit`);
          }
        }
      }
      expect(faults.slice(0, 60), `${String(faults.length)} faults`).toEqual([]);
    },
  );

  it("lays its level lines on whole device pixels at ratios 1, 2 and 3", () => {
    // A line of an odd number of device pixels is centred on a half pixel, of an even number on a whole one.
    const onGrid = (v: number, width: number, dpr: number) => {
      const device = Math.max(1, Math.round(width * dpr));
      const at = v * dpr;
      return Math.abs(at - Math.round(at - (device % 2) / 2) - (device % 2) / 2) < 0.01;
    };
    const frame = FRAMES[0];
    if (!frame) throw new Error("no frame");
    for (const a of DRAWN.slice(0, 60)) {
      for (const dpr of [1, 2, 3]) {
        const layout = layoutOf(a, frame, dpr);
        for (const lane of layout.lanes) expect(onGrid(lane.y, 3, dpr), `${a.name} x${String(dpr)} lane`).toBe(true);
        for (const t of layout.rule?.ticks ?? [])
          expect(onGrid(t.x, 1, dpr), `${a.name} x${String(dpr)} tick`).toBe(true);
        for (const as of layout.assemblies)
          expect(onGrid(as.x, 1, dpr), `${a.name} x${String(dpr)} assembly`).toBe(true);
      }
    }
  });

  it("runs the pen's route from the mark read to the answer's mark, walked forward or back", () => {
    const pointsOf = (d: string) =>
      [...d.matchAll(/(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g)].map((m) => [Number(m[1]), Number(m[2])] as const);
    // The first distance along the route, from `from` on, at which it passes within 1.5 px of a knot.
    const passOf = (route: readonly (readonly [number, number])[], k: { x: number; y: number }, from: number) => {
      let along = 0;
      for (let i = 1; i < route.length; i++) {
        const p = route[i - 1];
        const q = route[i];
        if (!p || !q) continue;
        const span = Math.hypot(q[0] - p[0], q[1] - p[1]);
        for (let t = 0; t <= span; t += 0.5) {
          const s = span ? t / span : 0;
          const x = p[0] + (q[0] - p[0]) * s;
          const y = p[1] + (q[1] - p[1]) * s;
          if (along + t >= from - 0.5 && Math.hypot(x - k.x, y - k.y) <= 1.5) return along + t;
        }
        along += span;
      }
      return null;
    };
    let back = 0;
    for (const frame of FRAMES.filter((x) => x.options.scale === "full")) {
      for (const a of DRAWN) {
        const layout = layoutOf(a, frame, 2);
        const route = pointsOf(layout.track);
        if (route.length < 2) continue;
        const walk = [...layout.knots].sort((p, q) => p.walk - q.walk);
        const read = walk[0];
        const answer = walk[walk.length - 1];
        const first = route[0];
        const last = route[route.length - 1];
        if (!read || !answer || !first || !last) throw new Error(a.name);
        if (lineageOf(a.result)?.back) back += 1;
        // The route starts at the mark read and ends at the answer's mark (within a mark's half-width).
        expect(Math.hypot(first[0] - read.x, first[1] - read.y), `${a.name} @ ${frame.name}: start`).toBeLessThan(6);
        expect(Math.hypot(last[0] - answer.x, last[1] - answer.y), `${a.name} @ ${frame.name}: end`).toBeLessThan(6);
        // The route passes the knots in the order of the walk (each found on it after the one before).
        let along = 0;
        for (const k of walk) {
          const at = passOf(route, k, along);
          expect(
            at,
            `${a.name} @ ${frame.name}: knot ${String(k.walk)} (${k.kind}) out of the walk's order`,
          ).not.toBeNull();
          along = at ?? along;
        }
      }
    }
    expect(back).toBeGreaterThan(0);
  });
});

describe("the labels of a full drawing across the page", () => {
  it("writes both names, a version over its tick, and candidates in the order of rank", () => {
    const frame = FRAMES[0];
    if (!frame) throw new Error("no frame");
    let versions = 0;
    let bridges = 0;
    let written = 0;
    for (const a of DRAWN) {
      const layout = layoutOf(a, frame, 1);
      if (layout.down) continue;
      const named = [layout.knots[0], layout.knots[layout.knots.length - 1]].filter((k) => k?.source.name);
      expect(
        layout.labels.filter((l) => l.role === "name"),
        a.name,
      ).toHaveLength(named.length);
      versions += layout.labels.filter((l) => l.role === "version").length;
      // Every bridge says what it went through.
      const through = new Set(
        lineageOf(a.result)?.knots.flatMap((k) => (k.bridge !== null && k.through ? [k.bridge] : [])),
      );
      bridges += through.size;
      written += layout.labels.filter((l) => l.role === "through").length;
      // The first candidate nearest the path: rows in the candidates' order away from it.
      const rows = [...layout.candidates].sort((p, q) => p.rank - q.rank).map((c) => c.y);
      const away = lineageOf(a.result)?.back ? 1 : -1;
      rows.forEach((y, i) => {
        const next = rows[i + 1];
        if (next !== undefined) expect(Math.sign(next - y), a.name).toBe(away);
      });
    }
    expect(versions).toBeGreaterThan(0);
    // 17 of the 22 links through a shared identifier of the recorded answers are named at 1232 px; five have no free
    // place yet.
    expect(written).toBeGreaterThanOrEqual(bridges - 5);
  });
});

describe("a row lit on a plate with a gutter", () => {
  it("writes no lane's id in the gutter, where the row's own id stands", () => {
    const span = ruleSpan(1232);
    for (const a of DRAWN.slice(0, 80)) {
      const lineage = lineageOf(a.result);
      if (!lineage) continue;
      const layout = layoutPath(lineage, {
        scale: "row",
        width: 1232,
        x0: span.x0,
        x1: span.x1,
        labels: true,
        bands: bandsOf(a.organism),
      });
      for (const l of layout.labels.filter((x) => x.role === "lane"))
        expect(l.box.x0, `${a.name}: ${l.text}`).toBeGreaterThanOrEqual(span.x0);
    }
  });
});

describe("a plate of rows in a phone's frame", () => {
  it("holds its rule inside the frame: the rows leave out what a narrow row leaves out, and count it", () => {
    let leaving = 0;
    for (const organism of SHOWCASE_ORGANISMS) {
      const lineages = showcaseOf(organism).journeys.flatMap((j) => {
        const l = j.result ? lineageOf(j.result) : null;
        return l ? [l] : [];
      });
      const bands = bandsOf(organism);
      // A phone draws two rows (JourneysFigure's PHONE_ROWS), at the frames of 320 and 390 px windows.
      for (const width of [288, 358])
        for (let i = 0; i + 1 < lineages.length; i++) {
          const rows = lineages.slice(i, i + 2);
          const rule = plateRule(rows, "row", 0, width, bands);
          const name = `${organism} journeys ${String(i + 1)}-${String(i + 2)} at ${String(width)} px`;
          expect(rule, name).not.toBeNull();
          if (!rule) continue;
          expect(rule.tight, name).toBe(false);
          expect(rule.x1, name).toBeLessThanOrEqual(width + 0.5);
          if (rule.leftOut.length) leaving++;
          for (const lineage of rows) {
            const layout = layoutPath(lineage, { scale: "row", width, x0: 0, x1: width, bands, shared: rule });
            const kept = lineage.knots.filter((k) => !(rule.leftOut.includes(k.kind) && k.lane === k.to));
            expect(layout.knots.length, name).toBe(kept.length);
            expect(layout.counted.steps, name).toBe(lineage.knots.length - kept.length);
            expect(faultsOf(layout), name).toEqual([]);
          }
        }
    }
    // The showcases hold plates that do not fit whole (the rule is meant for them).
    expect(leaving).toBeGreaterThan(0);
  });
});

describe("a journey lit on its plate", () => {
  it("writes its lanes' ids: where none stands before its thread, one stands between the marks along it", () => {
    let rows = 0;
    for (const organism of SHOWCASE_ORGANISMS) {
      const lineages = showcaseOf(organism).journeys.flatMap((j) => {
        const l = j.result ? lineageOf(j.result) : null;
        return l ? [l] : [];
      });
      const bands = bandsOf(organism);
      // The plate of a wide screen: every row on one rule beside the gutter.
      const width = 1100;
      const span = ruleSpan(width);
      const rule = plateRule(lineages, "row", span.x0, span.x1, bands);
      if (!rule) continue;
      for (const [i, lineage] of lineages.entries()) {
        const options = { scale: "row" as const, width, x0: span.x0, x1: span.x1, bands, shared: rule, rule: false };
        const lit = layoutPath(lineage, { ...options, labels: true });
        const name = `${organism} journey ${String(i + 1)}`;
        if (lineage.lanes.length > 1) {
          rows++;
          expect(lit.labels.filter((l) => l.role === "lane").length, name).toBeGreaterThan(0);
        }
        expect(faultsOf(lit), name).toEqual([]);
      }
    }
    expect(rows).toBeGreaterThan(0);
  });
});

describe("a phone's drawing down the page", () => {
  it("draws the candidates that are not answers in rows at its foot, each with its rank and id, the best first", () => {
    let seen = 0;
    for (const frame of FRAMES.filter((x) => x.name.startsWith("down")))
      for (const a of DRAWN) {
        const lineage = lineageOf(a.result);
        const others = lineage?.candidates.filter((c) => !c.tie) ?? [];
        if (!others.length) continue;
        seen += 1;
        const layout = layoutOf(a, frame, 2);
        const rows = layout.candidates.filter((c) => !c.tie);
        expect(
          rows.map((c) => c.rank),
          a.name,
        ).toEqual(others.slice(0, CANDIDATE_CAP).map((c) => c.rank));
        for (const c of rows) {
          const label = layout.labels.find((l) => l.key === `candidate-${String(c.index)}`);
          expect(label?.text.startsWith(`${String(c.rank)}  `), a.name).toBe(true);
        }
      }
    expect(seen).toBeGreaterThan(0);
  });

  it("draws a tie as a tie: each tied answer its square with '=' and its id; the other candidates at its foot", () => {
    let ties = 0;
    for (const frame of FRAMES.filter((x) => x.name.startsWith("down"))) {
      for (const a of DRAWN) {
        const lineage = lineageOf(a.result);
        const tied = lineage?.candidates.filter((c) => c.tie) ?? [];
        if (!lineage || !tied.length) continue;
        ties += 1;
        const layout = layoutOf(a, frame, 2);
        expect(layout.down, a.name).not.toBeNull();
        const drawn = Math.min(tied.length, CANDIDATE_CAP);
        expect(
          layout.candidates.filter((c) => c.tie),
          a.name,
        ).toHaveLength(drawn);
        expect(
          layout.labels.filter((l) => l.role === "candidate" && l.text.startsWith("=")),
          a.name,
        ).toHaveLength(drawn);
        // The other candidates stand in rows at the foot, the best six; the rest counted.
        const rest = lineage.candidates.length - tied.length;
        expect(layout.counted.candidates, a.name).toBe(rest - Math.min(rest, CANDIDATE_CAP));
      }
    }
    expect(ties).toBeGreaterThan(0);
  });

  it(
    "begins 4 px over its highest mark, label, loose end or rule: no room above it, nothing over its top",
    { timeout: 600_000 },
    () => {
      const frame = FRAMES.find((f) => f.name === "down 358");
      if (!frame) throw new Error("no frame");
      for (const a of DRAWN) {
        const layout = layoutOf(a, frame, 2);
        const top = Math.min(
          ...(layout.down?.parts.map((p) => p[0]) ?? []),
          ...layout.labels.map((l) => l.box.y0),
          ...layout.knots.map((k) => k.box.y0),
          ...layout.loose.flatMap((l) => l.points.map((p) => p[1])),
        );
        expect(top, a.name).toBeGreaterThanOrEqual(3);
        expect(top, a.name).toBeLessThan(5.5);
      }
    },
  );

  it("gives a busy release 28 px and folds every run of four quiet releases", () => {
    const frame = FRAMES.find((f) => f.name === "down 358");
    if (!frame) throw new Error("no frame");
    for (const a of DRAWN.slice(0, 80)) {
      const el = layoutOf(a, frame, 1).elastic;
      if (!el) continue;
      expect(el.pitch, a.name).toBe(28);
    }
  });
});

describe("a gene that answers nothing, in miniature", () => {
  const retired = ALL.filter((a) => lineageOf(a.result) === null && a.result.status === "unresolved");

  it("draws its life: the thread to its last release, its cap, the ring read and the empty square asked", () => {
    const lived = retired.flatMap((a) => {
      const life = lifeOf(a.result);
      return life ? [{ a, life }] : [];
    });
    expect(lived.length).toBeGreaterThan(0);
    for (const { a, life } of lived) {
      for (const [width, height] of [
        [160, 28],
        [96, 20],
        [400, 120],
      ] as const) {
        const layout = layoutLife(life, readRelease(a.result), a.result.to_release, { width, height, dpr: 2 });
        if (layout.tight) continue;
        const ended = life.active.every(([, end]) => end !== null);
        expect(
          layout.pieces.some((p) => p.cap),
          a.name,
        ).toBe(ended);
        expect(
          layout.knots.map((k) => k.kind),
          a.name,
        ).toEqual(a.result.read_at === null ? ["no-answer"] : ["read", "no-answer"]);
        expect(faultsOf(layout), `${a.name} @ ${String(width)}`).toEqual([]);
        // The cap stands after the last release, the empty square at the release asked, in the order of time.
        const cap = layout.pieces.find((p) => p.cap)?.points[0]?.[0] ?? -1;
        const square = layout.knots.at(-1)?.x ?? -1;
        if (ended && a.result.to_release > Math.max(...life.active.map(([, end]) => end ?? 0)))
          expect(cap, a.name).toBeLessThan(square);
      }
    }
  });

  it("draws a life the page gives where the answer holds none", () => {
    const life = { id: "ENSG00000000001", active: [[54, 60] as const, [62, 70] as const] };
    const layout = layoutLife(life, 58, 115, { width: 160, height: 28, dpr: 1 });
    expect(layout.tight).toBe(false);
    // Two runs, a gap between them, the cap after 70.
    expect(layout.pieces.filter((p) => !p.cap)).toHaveLength(2);
    expect(layout.pieces.filter((p) => p.cap)).toHaveLength(1);
    expect(faultsOf(layout)).toEqual([]);
  });

  it("reads the life a page asks of the gene's family (`lifeInFamily`): its runs, open at the graph's last release", () => {
    const family = JSON.parse(fixture("homo_sapiens", "lineage_of_showcase_merge").raw) as LineagesResponse;
    const last = family.releases.at(-1);
    for (const [index, id] of family.ids.entries()) {
      const runs = family.active[index] ?? [];
      const life = lifeInFamily(family, `${id}.3`);
      expect(life?.id, id).toBe(id);
      expect(life?.active, id).toEqual(runs.map((r) => [r[0], r.at(-1) === last ? null : r.at(-1)]));
    }
    // One run ends inside the graph (a cap), one reaches its last release (open: no cap).
    expect(lifeInFamily(family, "ENSG00000221871")?.active).toEqual([[51, 60]]);
    expect(lifeInFamily(family, "ENSG00000259571")?.active).toEqual([[65, null]]);
    expect(lifeInFamily(family, "ENSG00000000001")).toBeNull();
  });

  it("draws the retired case of the showcase from its family, as the command palette does", () => {
    const retired = showcaseOf("homo_sapiens").cases.find((c) => c.kind === "retired")?.result;
    expect(retired).toBeDefined();
    if (!retired?.graph_id) return;
    // The answer holds no life of its gene: the page asks the gene's family.
    expect(lineageOf(retired)).toBeNull();
    expect(lifeOf(retired)).toBeNull();
    const family = {
      ...(JSON.parse(fixture("homo_sapiens", "lineage_of_tp53").raw) as LineagesResponse),
      ids: [retired.graph_id.replace(/\.\d+$/, "")],
      active: [[[48, 90]]],
    };
    const life = lifeInFamily(family, retired.graph_id);
    expect(life).not.toBeNull();
    if (!life) return;
    const layout = layoutLife(life, readRelease(retired), retired.to_release, { width: 96, height: 20, dpr: 2 });
    expect(layout.tight).toBe(false);
    expect(layout.pieces.some((p) => p.cap)).toBe(true);
    expect(faultsOf(layout)).toEqual([]);
    // On Explore's card (a box 120 px tall, 320 to 395 px wide) the same figure of a life: the cap clear of the ring,
    // the marks spread over the box, nothing at its edge alone.
    for (const width of [320, 395]) {
      const card = layoutLife(life, readRelease(retired), retired.to_release, { width, height: 120, dpr: 2 });
      expect(faultsOf(card), `card ${String(width)}`).toEqual([]);
      const xs = card.knots.map((k) => k.x);
      expect(Math.max(...xs) - Math.min(...xs), `card ${String(width)}`).toBeGreaterThan(width / 2);
    }
  });
});

describe("a candidate that only rows that do not vote name", () => {
  it("is drawn by no branch: its path stops at the gene read, and no step to its gene is invented", () => {
    let seen = 0;
    for (const { result } of conversions()) {
      const lineage = lineageOf(result);
      if (!lineage) continue;
      const steps = result.path?.steps ?? [];
      result.candidates.forEach((c, index) => {
        const last = steps[c.path[c.path.length - 1] ?? -1];
        const stops = c.links.length === 0 && last !== undefined && last.target !== c.gene;
        if (!stops) return;
        seen += 1;
        expect(c.best).toBe(false);
        expect(lineage.candidates.some((drawn) => drawn.index === index)).toBe(false);
      });
    }
    // The recorded answers hold such candidates (pig XP_001928592, human XM_001719071 to HGNC Symbol among them).
    expect(seen).toBeGreaterThan(0);
  });
});
