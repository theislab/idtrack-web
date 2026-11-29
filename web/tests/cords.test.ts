// @vitest-environment jsdom
// The home's third picture, the cords, is read from the showcase exactly (the human and pig graphs' showcases as the
// api sent them): each cord's knots are its best path's steps by kind, its loose threads the other ids of its splits
// and merges (six a side, then a tuft), its end threads its answers (six, then a tuft), its plies the stable ids of its
// path over their releases. The motion moves a cord across and never up or down, so every knot, slub and length of
// whipping stands at its release's height at every moment and under the pointer. The rope's widths, the primary
// cord's sag, the still's unparallel hang, its shadow and its undyed inks are measured; nothing is drawn under a word,
// the card names a cord clear of every label, and the screen reader's sentence counts what is drawn.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { ConversionResult, PathStep, ShowcaseResponse } from "../src/api/types";
import {
  cordsGeometry,
  cordsMotion,
  geometryBox,
  HUE,
  leansAt,
  offsetAt,
  penAt,
  plyInks,
  SHADOW,
  shadowAt,
  stillAir,
  THREAD_TAG,
  TYPE,
  depthAt,
  type CordMotion,
  type Mark,
} from "../src/lib/hero/cordsGeometry";
import {
  cardPlace,
  convolutedAnswers,
  cordCounts,
  cordOf,
  cordsChosen,
  cordsClaim,
  cordsLayout,
  cordsOf,
  cordsRoom,
  cordsSentence,
  cordWords,
  KNOT,
  LEAN,
  MOST_THREADS,
  nearestCord,
  primaryAt,
  releasesPerTurn,
  ropeWidth,
  SWAY,
  yOf,
  type Cords,
  type Rect,
} from "../src/lib/hero/cordsModel";
import { createCords } from "../src/components/hero/cords";
import { crossesAssembly } from "../src/lib/path/assembly";
import { convolution, journeySteps, journeyStepsText, stableId } from "../src/lib/path/steps";
import { conversions, fixture } from "./fixtures";

const showcaseOf = (organism: string) => JSON.parse(fixture(organism, "showcase").raw) as ShowcaseResponse;
const GRAPHS = [
  { organism: "homo_sapiens", span: { first: 48, last: 115, changes: [55, 76] } },
  { organism: "sus_scrofa", span: { first: 56, last: 115, changes: [67, 90] } },
] as const;
/** The rooms of the hero at 1440 × 900 (right of the words), and on a phone of 390 × 844 (under them). */
const WIDE: Rect = { left: 718, top: 36, right: 1336, bottom: 848 };
const WIDE_REACH = 1392;
const PHONE: Rect = { left: 16, top: 408, right: 374, bottom: 728 };

const drawn = (model: Cords, room: Rect, reach: number, visit: number | null = 0) => {
  const layout = cordsLayout(model, room, 58, { reach, visit });
  return { layout, geometry: cordsGeometry(model, layout) };
};

/** A knot's kind as the steps' own fields say it, independently of the model: a split or merge where Ensembl's
 *  mapping passed the id on to or took from other ids, else a change of assembly, else another stable id, else a new
 *  version. */
function kindOf(s: PathStep): number {
  if (s.splits > 0 || s.merges > 0) return KNOT.fan;
  if (crossesAssembly(s)) return KNOT.handoff;
  if (s.source !== null && stableId(s.source) !== stableId(s.target)) return KNOT.change;
  return KNOT.version;
}

const KNOT_MARK: Record<number, number> = {
  [KNOT.fan]: TYPE.fan,
  [KNOT.handoff]: TYPE.handoff,
  [KNOT.change]: TYPE.knot,
  [KNOT.version]: TYPE.slub,
};

/** The loose threads of cord `i` among the marks: each thread once (its segments share a tag). */
function threads(marks: readonly Mark[], i: number, tag: number) {
  return new Set(
    marks
      .filter((m) => m.cord === i && m.type === TYPE.line && m.extra[2] === tag && m.alpha === 1)
      .map((m) => m.extra[3]),
  );
}

describe("the cords, read from the showcase", () => {
  for (const { organism, span } of GRAPHS) {
    const showcase = showcaseOf(organism);
    const model = cordsOf(showcase, 18, span);
    const { layout, geometry } = drawn(model, WIDE, WIDE_REACH);

    it(`hang the ${organism} showcase's most convoluted answers by the one measure, each counting its steps`, () => {
      const chosen = convolutedAnswers(showcase, 18);
      expect(model.cords.length).toBe(18);
      expect(model.cords.map((c) => c.identifier)).toEqual(chosen.map((r) => r.query_id));
      const totals = chosen.map((r) => convolution(r).total);
      expect(totals).toEqual([...totals].sort((a, b) => b - a));
      chosen.forEach((r, j) => {
        expect(model.cords[j]?.steps).toBe(journeySteps(r).length);
        expect(model.cords[j]?.stepsText).toBe(journeyStepsText(r));
      });
      // All eighteen fit at 1440 × 900, each at least 18 px from the next.
      expect(layout.chosen).toEqual(model.cords.map((_, j) => j));
      expect(layout.spacing).toBeGreaterThanOrEqual(18);
    });

    it(`knot each ${organism} cord at each step of its best path by kind, at the step's release`, () => {
      chosenAnswers(showcase).forEach((r, i) => {
        const history = journeySteps(r).filter((s) => s.kind === "history" || s.kind === "self_loop");
        const marks = geometry.marks.filter((m) => m.cord === i);
        for (const kind of [KNOT.fan, KNOT.handoff, KNOT.change, KNOT.version]) {
          const expected = history.filter((s) => kindOf(s) === kind);
          const drawnHere = marks.filter((m) => m.type === KNOT_MARK[kind]);
          expect(drawnHere.length, `${r.query_id} kind ${String(kind)}`).toBe(expected.length);
          // Each at the height of its step's release (between the step's two releases).
          const heights = drawnHere.map((m) => (m.y0 + m.y1) / 2).sort((a, b) => a - b);
          const releases = expected
            .map((s) => ((s.old_release ?? 0) + (s.new_release ?? 0)) / 2)
            .map((at) => yOf(layout, model, Math.min(span.last, Math.max(span.first, at))))
            .sort((a, b) => a - b);
          heights.forEach((h, k) => expect(Math.abs(h - (releases[k] ?? 0))).toBeLessThan(0.5));
        }
      });
    });

    it(`give each ${organism} split or merge a loose thread for each other id, six a side, then a tuft`, () => {
      model.cords.forEach((cord, i) => {
        const fans = cord.knots.filter((k) => k.kind === KNOT.fan);
        const merged = threads(geometry.marks, i, THREAD_TAG.merged);
        const passed = threads(geometry.marks, i, THREAD_TAG.passed);
        expect(merged.size).toBe(fans.reduce((n, k) => n + Math.min(MOST_THREADS, k.merges), 0));
        expect(passed.size).toBe(fans.reduce((n, k) => n + Math.min(MOST_THREADS, k.splits), 0));
        // A tuft for each side with more than six; the rest are said on the pointer's card.
        const tufts = new Set(
          geometry.marks
            .filter((m) => m.cord === i && m.extra[2] === THREAD_TAG.tuft && m.extra[3] >= 0)
            .map((m) => m.extra[3]),
        );
        expect(tufts.size).toBe(fans.reduce((n, k) => n + (k.merges > 6 ? 1 : 0) + (k.splits > 6 ? 1 : 0), 0));
        const parts = geometry.parts[i];
        parts?.subsidiaries.forEach((s, n) => {
          expect(s.left + s.leftTuft).toBe(fans[n]?.merges);
          expect(s.right + s.rightTuft).toBe(fans[n]?.splits);
        });
      });
      // The pointer's card counts every other id, the tufts' too.
      const many = model.cords.find((c) => c.knots.some((k) => k.splits + k.merges > 12));
      if (many) {
        const others = many.knots.reduce((n, k) => n + (k.kind === KNOT.fan ? k.splits + k.merges : 0), 0);
        expect(cordWords(many).line).toContain(`${others.toLocaleString("en-US")} other ids`);
      }
    });

    it(`fray each ${organism} cord's end into one thread for each answer, six at most, and stand no ring at its foot`, () => {
      model.cords.forEach((cord, i) => {
        expect(threads(geometry.marks, i, THREAD_TAG.answer).size).toBe(Math.min(MOST_THREADS, cord.answers.length));
        const tuft = geometry.marks.some((m) => m.cord === i && m.extra[2] === THREAD_TAG.tuft && m.extra[3] < 0);
        expect(tuft).toBe(cord.answers.length > MOST_THREADS);
        // The foot of the cord's body (its lowest mark but its loose threads) is an end knot or a seizing, never a
        // ring; a ring stands only at the release the id is read at.
        const body = geometry.marks.filter((m) => m.cord === i && m.type !== TYPE.line);
        const lowest = body.reduce((a, b) => (Math.max(b.y0, b.y1) > Math.max(a.y0, a.y1) ? b : a));
        expect([TYPE.end, TYPE.seize]).toContain(lowest.type);
        const rings = body.filter((m) => m.type === TYPE.ring);
        expect(rings.length).toBe(1);
        expect(((rings[0]?.y0 ?? 0) + (rings[0]?.y1 ?? 0)) / 2).toBeCloseTo(yOf(layout, model, cord.from), 6);
      });
      // The pig's showcase holds an answer of six best candidates, and one of three.
      if (organism === "sus_scrofa") expect(model.cords.some((c) => c.answers.length >= 3)).toBe(true);
    });

    it(`twist each ${organism} cord of the plies that run at each release, as wide as their count`, () => {
      model.cords.forEach((cord, i) => {
        const ropes = geometry.marks.filter((m) => m.cord === i && m.type === TYPE.rope);
        expect(ropes.length).toBeGreaterThan(0);
        for (const m of ropes) {
          const release = model.first + ((m.y0 + m.y1) / 2 - layout.y0) / layout.k;
          const running = cord.plies.filter((p) => p.from <= release && p.to >= release).length;
          expect(m.extra[0]).toBe(Math.min(3, running));
          expect(m.extra[3]).toBe(ropeWidth(running));
          // Undyed: the plies' two inks, never a hue.
          for (const h of m.hues) expect([HUE.plyA, HUE.plyB]).toContain(h);
        }
        // One ply for each stable id of the best path, each over releases at which a version of it is active.
        const ids = new Set(cord.plies.map((p) => p.id));
        const r = chosenAnswers(showcase)[i];
        const genes = new Set(
          (r?.path?.nodes ?? []).filter((n) => n.kind === "ensembl_gene").map((n) => stableId(n.id)),
        );
        for (const id of ids) expect(genes.has(id)).toBe(true);
      });
    });
  }

  it("twist one ply per stable id over its versions' releases, knot each step by its kind, and count another database truly", () => {
    const cord = cordOf(walk, 48, 115);
    expect(cord.lo).toBe(60);
    expect(cord.hi).toBe(90);
    // ENSG1's versions run 55–71 (clipped to the cord, half a release out), ENSG2 70–80, ENSG3 from 80: three plies,
    // ENSG1 and ENSG2 side by side at 70 and 71 (two slots), the tones alternating as the walk meets them, the answer's
    // id (ENSG3) in the deeper ink.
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
    // Drawn: two plies wound where ENSG1 and ENSG2 run at once; six threads of the split and a tuft for the other two;
    // whipping over the bridge at its release; the card counts the eight.
    const one = cordsOf(showcaseFrom([walk]), 1, { first: 48, last: 115, changes: [55, 76] });
    const { layout, geometry } = drawn(one, WIDE, WIDE_REACH);
    const two = geometry.marks.filter((m) => m.type === TYPE.rope && m.extra[0] === 2);
    expect(two.length).toBeGreaterThan(0);
    for (const m of two) expect((m.y0 + m.y1) / 2).toBeGreaterThan(yOf(layout, one, 69.5) - 0.01);
    expect(threads(geometry.marks, 0, THREAD_TAG.passed).size).toBe(6);
    const whip = geometry.marks.filter((m) => m.type === TYPE.whip);
    expect(whip.length).toBe(1);
    expect(((whip[0]?.y0 ?? 0) + (whip[0]?.y1 ?? 0)) / 2).toBeCloseTo(yOf(layout, one, 80), 6);
    expect(cordWords(one.cords[0] ?? cord).line).toBe("→ ENSG3.1 · 60→90 · 5 steps · 8 other ids");
  });
});

describe("the cords' hang", () => {
  const model = cordsOf(showcaseOf("homo_sapiens"), 18, GRAPHS[0].span);

  it("move every knot, slub and length of whipping across only: at its release's height at every moment", () => {
    for (const [room, reach] of [
      [WIDE, WIDE_REACH],
      [PHONE, PHONE.right],
    ] as const) {
      const { layout, geometry } = drawn(model, room, reach);
      const air = stillAir(layout, geometry, model);
      const marked = geometry.marks.filter(
        (m) => m.cord >= 0 && [TYPE.slub, TYPE.knot, TYPE.fan, TYPE.handoff, TYPE.whip].includes(m.type as never),
      );
      expect(marked.length).toBeGreaterThan(20);
      // Each such mark's middle is at a release of its cord's knots or sleeves, at rest.
      const pointers = [null, { x: layout.x[3] ?? 0, y: 300 }, { x: (layout.x[10] ?? 0) + 9, y: 640 }];
      for (let s = 0; s < 200; s++) {
        const seconds = (s / 200) * 24;
        for (const point of pointers) {
          const lifted = point ? layout.chosen.indexOf(nearestCord(layout, point)) : -1;
          const motion = cordsMotion(model, layout, geometry, {
            seconds,
            still: false,
            air,
            visit: 0,
            lifted,
            leans: leansAt(layout, point, lifted),
            pointerY: point?.y ?? 0,
          });
          for (const m of marked.filter((_, k) => k % 7 === s % 7)) {
            const c = motion.cords[m.cord];
            if (!c) throw new Error("no motion");
            const y = (m.y0 + m.y1) / 2;
            const at = moveAcross(c, m.x0, y);
            expect(Math.abs(at.y - y)).toBeLessThanOrEqual(0.5);
            // Across: the air at most 15 px at the foot, the breath at most 10 px.
            expect(Math.abs(at.x - m.x0)).toBeLessThanOrEqual(SWAY.most + LEAN.most + 1e-9);
          }
        }
      }
      // The parts say where each knot stands: at its release.
      geometry.parts.forEach((p) => {
        const cord = model.cords[p.model];
        p.knots.forEach((k, n) =>
          expect(Math.abs(k.y - yOf(layout, model, cord?.knots[n]?.at ?? 0))).toBeLessThan(1e-9),
        );
      });
    }
  });

  it("sway a cord with the square of its distance from its tie, at most 15 px at the foot, heavier cords less", () => {
    const { layout, geometry } = drawn(model, WIDE, WIDE_REACH);
    const air = stillAir(layout, geometry, model);
    let most = 0;
    for (let s = 0; s < 90; s++) {
      const motion = cordsMotion(model, layout, geometry, {
        seconds: s * 0.1,
        still: false,
        air,
        visit: 0,
        lifted: -1,
        leans: [],
        pointerY: 0,
      });
      motion.cords.forEach((c) => {
        const foot = offsetAt(c, c.foot);
        most = Math.max(most, Math.abs(foot));
        // At half the length, a quarter of the foot's offset: the square of the distance.
        expect(offsetAt(c, c.tie + (c.foot - c.tie) / 2)).toBeCloseTo(foot / 4, 6);
        expect(offsetAt(c, c.tie)).toBeCloseTo(0, 9);
      });
    }
    expect(most).toBeLessThanOrEqual(SWAY.most);
    expect(most).toBeGreaterThan(5);
  });

  it("hang the still gently unparallel: no two neighbouring cords within 0.3°", () => {
    for (const { organism, span } of GRAPHS) {
      const m = cordsOf(showcaseOf(organism), 18, span);
      for (const [room, reach] of [
        [WIDE, WIDE_REACH],
        [PHONE, PHONE.right],
      ] as const) {
        const { layout, geometry } = drawn(m, room, reach);
        const motion = cordsMotion(m, layout, geometry, {
          seconds: 0,
          still: true,
          air: stillAir(layout, geometry, m),
          visit: 0,
          lifted: -1,
          leans: [],
          pointerY: 0,
        });
        const angles = motion.cords.map((c) => (Math.atan2(offsetAt(c, c.foot), c.foot - c.tie) * 180) / Math.PI);
        for (let i = 1; i < angles.length; i++)
          expect(Math.abs((angles[i] ?? 0) - (angles[i - 1] ?? 0)), `${organism} ${String(i)}`).toBeGreaterThanOrEqual(
            0.3,
          );
      }
    }
  });

  it("wind the rope one turn a release where a release is 9 px tall, else two, else five; three plies 2.2 times one", () => {
    expect(releasesPerTurn(10.6)).toBe(1);
    expect(releasesPerTurn(9)).toBe(1);
    expect(releasesPerTurn(8)).toBe(2);
    expect(releasesPerTurn(4.5)).toBe(2);
    expect(releasesPerTurn(4.4)).toBe(5);
    const wide = drawn(model, WIDE, WIDE_REACH).layout;
    expect(wide.k).toBeGreaterThanOrEqual(9);
    expect(wide.turn).toBe(1);
    expect(wide.pitch).toBeCloseTo(wide.k, 9);
    // In 40 px of a bare stretch at least three turns of the lay (each one release).
    expect(40 / wide.pitch).toBeGreaterThanOrEqual(3);
    expect(Math.round((ropeWidth(3) / ropeWidth(1)) * 1000) / 1000).toBeGreaterThanOrEqual(2.2);
    expect([1, 2, 3].map(ropeWidth)).toEqual([3, 4.4, 6.6]);
    // The pitch is said to a screen reader (the home's caption has no "More": its only controls are its two actions).
    const said = (layout: { chosen: number[]; turn: number }) =>
      cordsSentence(model, {
        name: "Homo sapiens",
        assemblies: new Map(),
        endpoint: "GET /api/v1/organisms/homo_sapiens/showcase",
        visit: 0,
        chosen: layout.chosen,
        turn: layout.turn,
      });
    expect(said(wide)).toContain("wound one turn a release");
    const phone = drawn(model, PHONE, PHONE.right).layout;
    expect(phone.turn).toBeGreaterThan(1);
    expect(said(phone)).toContain(`wound one turn every ${String(phone.turn)} releases`);
  });

  it("hang the primary cord as a catenary sagging 3.2 % of its span (at least 16 px at 1440 × 900), the scale 12 px under it", () => {
    const { layout, geometry } = drawn(model, WIDE, WIDE_REACH);
    const { left, right, top, sag, lowest } = layout.primary;
    expect(sag).toBeCloseTo(0.032 * (right - left), 9);
    expect(sag).toBeGreaterThanOrEqual(16);
    expect(primaryAt(layout, left)).toBeCloseTo(top, 6);
    expect(primaryAt(layout, right)).toBeCloseTo(top, 6);
    expect(primaryAt(layout, (left + right) / 2)).toBeCloseTo(lowest, 6);
    expect(layout.y0).toBeCloseTo(lowest + 12, 9);
    // Its right end runs to 48 px short of the window's edge (the picture's reach) and hangs 40 px.
    expect(layout.primary.end).toBeLessThanOrEqual(WIDE_REACH);
    expect(layout.primary.end).toBeGreaterThan(WIDE_REACH - 6);
    const primary = geometry.marks.filter((m) => m.cord === -1 && m.type === TYPE.rope);
    expect(Math.max(...primary.map((m) => Math.max(m.y0, m.y1))) - top).toBeGreaterThan(30);
    expect(primary.every((m) => m.extra[0] === 3 && m.extra[3] === 5)).toBe(true);
    // Each cord tied to it by a hitch at its own height on the curve; every release level across the cords.
    const hitches = geometry.marks.filter((m) => m.type === TYPE.hitch);
    expect(hitches.length).toBe(layout.chosen.length);
    hitches.forEach((h, i) => expect((h.y0 + h.y1) / 2).toBeCloseTo(layout.ties[i] ?? 0, 6));
  });

  it("throw a shadow on the light paper: 4 to 12 % of ink 6 px right of a cord at half its length", () => {
    for (const { organism, span } of GRAPHS) {
      const m = cordsOf(showcaseOf(organism), 18, span);
      const { layout, geometry } = drawn(m, WIDE, WIDE_REACH);
      const motion = cordsMotion(m, layout, geometry, {
        seconds: 0,
        still: true,
        air: stillAir(layout, geometry, m),
        visit: 0,
        lifted: -1,
        leans: [],
        pointerY: 0,
      });
      geometry.parts.forEach((p, i) => {
        const c = motion.cords[i];
        if (!c) return;
        const cord = m.cords[p.model];
        if (!cord) return;
        const y = (yOf(layout, m, cord.lo) + yOf(layout, m, cord.hi)) / 2;
        const rope = geometry.marks.find((k) => k.cord === i && k.type === TYPE.rope && k.y0 <= y && k.y1 >= y);
        if (!rope) return;
        const shift = SHADOW.offset[0] * depthAt(c, y);
        const edge = Math.abs(6 - shift) - rope.extra[3] / 2;
        const ink = shadowAt(edge);
        expect(ink, `${organism} ${cord.identifier}`).toBeGreaterThanOrEqual(0.04);
        expect(ink).toBeLessThanOrEqual(0.12);
      });
    }
  });

  it("keep the plies undyed: the cord's body under 0.02 of chroma in both themes", () => {
    const tokens = readFileSync(join(import.meta.dirname, "..", "src", "styles", "tokens.css"), "utf8");
    const values = (name: string) =>
      [...tokens.matchAll(new RegExp(`${name}: (#[0-9a-f]{6});`, "g"))].map((x) => x[1] ?? "");
    const rgb = (hex: string): [number, number, number] =>
      [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16) / 255) as [number, number, number];
    const [ink1, ink3, paper] = ["--ink-1", "--ink-3", "--paper"].map(values);
    for (let t = 0; t < 2; t++) {
      const [a, b] = plyInks(rgb(ink1?.[t] ?? ""), rgb(ink3?.[t] ?? ""), rgb(paper?.[t] ?? ""));
      // The inks and their shading: lit toward the ground (light) or lightened (dark), the far side darkened.
      for (const ply of [a, b])
        for (const shade of [ply, ply.map((v) => v * 0.8), ply.map((v) => Math.min(1, v * 1.2 + 0.34))])
          expect(chroma(shade as [number, number, number])).toBeLessThan(0.02);
    }
  });
});

describe("the cords in the hero", () => {
  const model = cordsOf(showcaseOf("homo_sapiens"), 18, GRAPHS[0].span);

  it("hang right of the words where 280 px are free, else under them, and never draw under a word or the caption", () => {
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
      { left: 16, top: 740, right: 374, bottom: 770 },
      { left: 16, right: 374 },
    );
    expect(phone).toEqual({ left: 16, top: 408, right: 374, bottom: 728 });
    expect(
      cordsRoom(320, 300, [{ left: 16, top: 16, right: 304, bottom: 250 }], null, { left: 16, right: 304 }),
    ).toBeNull();
    for (const { organism, span } of GRAPHS) {
      const m = cordsOf(showcaseOf(organism), 18, span);
      for (const [room, reach] of [
        [wide, WIDE_REACH],
        [phone, 374],
      ] as const) {
        if (!room) continue;
        const { layout, geometry } = drawn(m, room, reach);
        const air = stillAir(layout, geometry, m);
        // Every mark at rest, at the air's and the pointer's farthest, with its shadow (lifted: farther and softer)
        // and the drop's overshoot, inside the room and the picture's reach.
        const box = geometryBox(geometry);
        expect(box.left).toBeGreaterThanOrEqual(room.left);
        expect(box.top).toBeGreaterThanOrEqual(room.top);
        expect(box.bottom).toBeLessThanOrEqual(room.bottom);
        expect(box.right).toBeLessThanOrEqual(reach);
        // The farthest every mark reaches over 36 moments, with and without the pointer.
        const far = { left: Infinity, right: -Infinity, down: -Infinity };
        for (let s = 0; s < 36; s++) {
          const point =
            s % 2
              ? { x: layout.x[s % layout.x.length] ?? 0, y: room.top + ((s * 37) % (room.bottom - room.top)) }
              : null;
          const lifted = point ? layout.chosen.indexOf(nearestCord(layout, point)) : -1;
          const motion = cordsMotion(m, layout, geometry, {
            seconds: s * 0.25,
            still: false,
            air,
            visit: 0,
            lifted,
            leans: leansAt(layout, point, lifted),
            pointerY: point?.y ?? 0,
          });
          for (const k of geometry.marks) {
            const c = motion.cords[k.cord];
            if (!c) continue;
            for (const [x0, y] of [
              [k.x0, k.y0],
              [k.x1, k.y1],
            ] as const) {
              const x = x0 + offsetAt(c, y);
              const depth = depthAt(c, y) * c.lift;
              far.left = Math.min(far.left, x - k.half);
              far.right = Math.max(far.right, x + k.half + SHADOW.offset[0] * depth + SHADOW.blur * c.blur);
              far.down = Math.max(
                far.down,
                y + k.half + Math.max(0, c.stretch) + SHADOW.offset[1] * depth + SHADOW.blur * c.blur,
              );
            }
          }
        }
        expect(far.left, `${organism} left`).toBeGreaterThanOrEqual(room.left);
        expect(far.right, `${organism} right`).toBeLessThanOrEqual(reach + 0.5);
        // The cords' ink above the caption; only the soft edge of a lifted cord's shadow may reach into the 12 px
        // the room keeps above it.
        expect(far.down, `${organism} foot`).toBeLessThanOrEqual(
          room.bottom + SHADOW.offset[1] + SHADOW.blur * SHADOW.liftBlur,
        );
      }
    }
  });

  it("draw all eighteen where each has 18 px, else the most convoluted that fit, the visit's among them, as the claim says", () => {
    expect(cordsChosen(model, 18 * 18, 0)).toEqual(model.cords.map((_, j) => j));
    expect(cordsChosen(model, 12 * 18 + 5, 3)).toEqual(Array.from({ length: 12 }, (_, j) => j));
    const late = cordsChosen(model, 12 * 18 + 5, 15);
    expect(late.length).toBe(12);
    expect(late.slice(0, 11)).toEqual(Array.from({ length: 11 }, (_, j) => j));
    expect(late[11]).toBe(15);
    expect(cordsClaim(model.cords.map((_, j) => j))).toBe("The 18 most convoluted answers");
    expect(cordsClaim(cordsChosen(model, 12 * 18 + 5, 3))).toBe("The 12 most convoluted answers");
    expect(cordsClaim(late)).toBe("12 of the most convoluted answers");
    // On a phone the layout draws the cords the claim counts.
    const phone = drawn(model, PHONE, PHONE.right, 15).layout;
    expect(phone.chosen.length).toBeLessThan(18);
    expect(phone.chosen).toContain(15);
    expect(phone.spacing).toBeGreaterThanOrEqual(18);
  });

  it("answer the pointer on the still too (no GPU): the renderer names the cord nearest it", () => {
    // jsdom has no WebGL2: the picture is its still on a 2D canvas, as on a machine without a GPU.
    const canvas = document.createElement("canvas");
    const layer = document.createElement("div");
    const view = createCords(canvas, layer, model, { reduced: false, visit: 0, names: new Map(), stepped: false });
    expect(view.mode).toBe("canvas2d");
    const blocks = [{ left: 104, top: 120, right: 650, bottom: 433 }];
    view.resize(1440, 900, {
      words: blocks,
      caption: { left: 104, top: 860, right: 1336, bottom: 880 },
      column: { left: 104, right: 1336 },
    });
    const layout = view.layout();
    if (!layout) throw new Error("no room for the cords");
    const third = layout.chosen[3] ?? -1;
    expect(view.setPointer({ x: (layout.x[3] ?? 0) + 2, y: 400 }, -1)).toBe(third);
    expect(view.setPointer({ x: 20, y: 400 }, -1)).toBe(-1);
    expect(view.setPointer(null, -1)).toBe(-1);
    view.destroy();
  });

  it("name the cord nearest the pointer on a card clear of every label, and say the counts in at most 120 words", () => {
    const layout = cordsLayout(model, WIDE, 58, { reach: WIDE_REACH });
    expect(nearestCord(layout, { x: (layout.x[3] ?? 0) + 4, y: 400 })).toBe(3);
    expect(nearestCord(layout, { x: WIDE.left - 200, y: 400 })).toBe(-1);
    const label = { left: layout.scale - 40, top: 390, right: layout.labels, bottom: 410 };
    const card = { width: 300, height: 56 };
    const at = cardPlace(layout, 0, { x: layout.x[0] ?? 0, y: 400 }, card, [label]);
    expect(at.x).toBeGreaterThanOrEqual(layout.scale);
    expect(at.x + card.width).toBeLessThanOrEqual(WIDE.right);
    const clear = (y: number) =>
      !(at.x < label.right && at.x + card.width > label.left && y < label.bottom && y + card.height > label.top);
    expect(clear(at.y)).toBe(true);
    const assemblies = new Map([
      [55, "GRCh37"],
      [76, "GRCh38"],
    ]);
    const sentence = cordsSentence(model, {
      name: "Homo sapiens",
      assemblies,
      endpoint: "GET /api/v1/organisms/homo_sapiens/showcase",
      visit: 0,
      chosen: layout.chosen,
      turn: layout.turn,
    });
    expect(sentence.split(/\s+/).length).toBeLessThanOrEqual(120);
    const counts = cordCounts(model);
    expect(sentence).toContain(`${String(counts.fans)} knot`);
    expect(sentence).toContain(`${String(counts.versions)} slub`);
    expect(sentence).toContain(`${String(counts.others)} other id`);
    expect(sentence).toContain("wound one turn a release");
    // One colon a sentence at most: the lay's words never run into the counts' list.
    for (const part of sentence.split(/(?<=\.) /)) expect(part.split(":").length - 1).toBeLessThanOrEqual(1);
    expect(sentence).toContain("Sag, sway and loose-thread lengths are layout.");
    expect(sentence).toContain(`The journey this visit follows is ${model.cords[0]?.identifier ?? "?"} to `);
    // On a phone it counts the cords drawn.
    const phone = cordsLayout(model, PHONE, 58, { reach: PHONE.right, visit: 0 });
    const few = cordsSentence(model, {
      name: "Homo sapiens",
      assemblies,
      endpoint: "GET /api/v1/organisms/homo_sapiens/showcase",
      visit: 0,
      chosen: phone.chosen,
      turn: phone.turn,
    });
    expect(few).toContain(`The ${String(phone.chosen.length)} most convoluted answers`);
    expect(few.split(/\s+/).length).toBeLessThanOrEqual(120);
  });

  it("run the pen once down the visit's cord after the drops, from the id asked for to its answer, at the pen's pace", () => {
    const { layout } = drawn(model, WIDE, WIDE_REACH);
    const timing = { duration: (px: number) => Math.min(1600, Math.max(700, (px / 900) * 1000)), ringMs: 400 };
    expect(penAt(model, layout, 0, 1, timing)).toBeNull();
    const cord = model.cords[0];
    const start = 2.6;
    const first = penAt(model, layout, 0, start + 0.01, timing);
    expect(Math.abs((first?.y ?? 0) - yOf(layout, model, cord?.from ?? 0))).toBeLessThanOrEqual(900 * 0.01);
    const length = Math.abs(yOf(layout, model, cord?.to ?? 0) - yOf(layout, model, cord?.from ?? 0));
    const end = penAt(model, layout, 0, start + timing.duration(length) / 1000, timing);
    expect(end?.y).toBeCloseTo(yOf(layout, model, cord?.to ?? 0), 6);
    expect(penAt(model, layout, 0, start + timing.duration(length) / 1000 + 0.5, timing)).toBeNull();
  });
});

/** A point of a cord moved as the renderers move it: across only. */
function moveAcross(c: CordMotion, x: number, y: number) {
  return { x: x + offsetAt(c, y), y };
}

/** The showcase's answers the cords draw, most convoluted first. */
function chosenAnswers(showcase: ShowcaseResponse): ConversionResult[] {
  return convolutedAnswers(showcase, 18);
}

/** A showcase of the given answers, as its journeys. */
function showcaseFrom(results: ConversionResult[]): ShowcaseResponse {
  return {
    organism: "homo_sapiens",
    content_digest: null,
    checked_on: null,
    journeys: results.map((result) => ({
      query: { identifier: result.query_id, from_release: null, to_release: null, final_database: null, explain: true },
      result,
      error: null,
    })),
    cases: [],
  };
}

const answers = conversions()
  .map((c) => c.result)
  .filter((r) => r.path?.steps.length);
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
/** An answer read at 60 from a gene id without its version: the gene at .1, a new version at 64→65, a split at 69→70
 *  into ENSG2 (which passed to 8 other ids too), ENSG1 still active at 70 and 71 beside it; then a bridge through a
 *  name at 80 to ENSG3, answered at 90. */
const walk = {
  ...answers[0],
  query_id: "ENSG1",
  from_release: 60,
  to_release: 90,
  candidates: [{ ...answers[0]?.candidates[0], target: "ENSG3.1", best: true, path: [0, 1, 2, 3, 4], final_path: [] }],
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

/** OKLab chroma of a colour in [0, 1] sRGB. */
function chroma([r, g, b]: [number, number, number]): number {
  const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const [R, G, B] = [lin(r), lin(g), lin(b)];
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return Math.hypot(a, bb);
}
