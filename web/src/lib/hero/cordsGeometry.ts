// The cords' marks at rest and their motion, in CSS px of the hero, shared by the WebGL2 renderer and the still on a
// 2D canvas (components/hero/cords.ts). Every mark is a quad about an axis (from one point to another, half its width
// across): a stretch of rope (its plies wound as a helix, one turn of the lay a release), a thread (a leader, a loose
// thread of a split or merge, an end thread of an answer, a rule of the scale), or a knot (a slub, a single knot, a
// knot of three wraps, the turns of an assembly change, whipping, the ring of the id asked for, an end knot, a hitch,
// a seizing). Each mark says which cord it belongs to (its place among the cords drawn; -1: the scale and the primary
// cord), so that the renderers sway, lean, light and dim it as a whole.
//
// The rule that keeps it exact: a point of a cord is always drawn at the height of its release. The motion (the air,
// the pointer's breath) moves a cord across and never up or down (`offsetAt`); the arrival reveals a cord downward
// and stretches only its loose end threads, whose lengths are layout.
import {
  hash01,
  KNOT,
  LEAN,
  MOST_THREADS,
  primaryAt,
  PRIMARY,
  ROPE,
  ropeWidth,
  swayMost,
  SWAY,
  THREAD,
  yOf,
  type Cord,
  type Cords,
  type CordsLayout,
  type KnotKind,
} from "./cordsModel";

/** What a mark is (its shape in the renderers). */
export const TYPE = {
  line: 0,
  rope: 1,
  slub: 2,
  knot: 3,
  fan: 4,
  handoff: 5,
  whip: 6,
  ring: 7,
  end: 8,
  hitch: 9,
  seize: 10,
  pen: 11,
} as const;

/** A mark's flags: printed on the paper (no shadow); part of the primary cord (drawn out along x as the picture
 *  begins); tied as the arrival passes it (from 0.6 of its size); an end thread (stretched by the arrival's
 *  overshoot). */
export const FLAG = { flat: 1, primary: 2, tie: 4, stretch: 8 } as const;

/** What a loose thread stands for (a line's `extra[2]`; `extra[3]` tells the threads of one cord apart): an id merged
 *  in, an id passed to, an answer, a hair of a tuft. */
export const THREAD_TAG = { merged: 1, passed: 2, answer: 3, tuft: 4 } as const;

/** The inks of the marks, indices into the renderers' palette. */
export const HUE = {
  plyA: 0,
  plyB: 1,
  history: 2,
  event: 3,
  handoff: 4,
  external: 5,
  context: 6,
  paper: 7,
  ink: 8,
  quiet: 9,
  pen: 10,
  glow: 11,
} as const;

type Rgb = [number, number, number];

/** The plies' two undyed inks: `--ink-1` at 92 % and `--ink-3` at 70 % on the ground. */
export function plyInks(ink: Rgb, ink3: Rgb, paper: Rgb): [Rgb, Rgb] {
  const mix = (a: Rgb, b: Rgb, f: number): Rgb => [0, 1, 2].map((i) => (a[i] ?? 0) * (1 - f) + (b[i] ?? 0) * f) as Rgb;
  return [mix(paper, ink, 0.92), mix(paper, ink3, 0.7)];
}

export interface Mark {
  type: number;
  /** The axis at rest (CSS px), from (x0, y0) to (x1, y1). */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Half its width across (CSS px). */
  half: number;
  /** Its cord's place among the cords drawn; -1 for the scale and the primary cord. */
  cord: number;
  flags: number;
  hues: [number, number, number];
  alpha: number;
  /** A rope: its plies, the lay's pitch (px a turn), the lay at its start (px along the lay), its width. A knot: its
   *  cord's width. An end thread: the y it hangs from and its length. */
  extra: [number, number, number, number];
}

/** What a cord's marks say, for the tests that compare them with the answer: each knot by kind at its height; each
 *  length of whipping; the loose threads of each split or merge (drawn on each side, and the rest in a tuft); the end
 *  threads (drawn, and the rest in a tuft); each stretch of rope with its plies and width; the ring. */
export interface CordParts {
  /** The cord's index in the model. */
  model: number;
  knots: { kind: KnotKind; y: number; release: number }[];
  sleeves: { y0: number; y1: number }[];
  subsidiaries: { y: number; left: number; right: number; leftTuft: number; rightTuft: number }[];
  ends: { y: number; threads: number; tuft: number };
  stretches: { y0: number; y1: number; plies: number; width: number }[];
  ring: { y: number };
  /** The cord's tie on the primary cord, its foot (the lowest of its marks at rest) and its knots (for its weight). */
  tie: number;
  foot: number;
}

export interface CordsGeometry {
  marks: Mark[];
  parts: CordParts[];
}

/** The longest piece of rope (CSS px): short enough for the air to bend a cord. */
const PIECE = 10;
/** The lay of the primary cord (CSS px a turn): layout, not the release scale. */
const PRIMARY_PITCH = 11;

const mark = (m: Partial<Mark> & Pick<Mark, "type" | "x0" | "y0" | "x1" | "y1" | "half">): Mark => ({
  cord: -1,
  flags: 0,
  hues: [HUE.ink, HUE.ink, HUE.ink],
  alpha: 1,
  extra: [0, 0, 0, 0],
  ...m,
});

/** The scale, its ticks and the hairline of each assembly change, printed on the paper. */
function scaleMarks(model: Cords, layout: CordsLayout, out: Mark[]): void {
  const y = (r: number) => yOf(layout, model, r);
  const s = layout.scale;
  const line = (x0: number, y0: number, x1: number, y1: number, hue: number, alpha: number) =>
    out.push(mark({ type: TYPE.line, x0, y0, x1, y1, half: 0.5, flags: FLAG.flat, hues: [hue, hue, hue], alpha }));
  line(s, y(model.first), s, y(model.last), HUE.quiet, 0.8);
  for (const r of [model.first, model.last]) line(s - 7, y(r), s, y(r), HUE.quiet, 0.85);
  for (const r of model.ticks) line(s - 4, y(r), s, y(r), HUE.quiet, 0.75);
  const right = Math.max(...layout.x, s) + layout.spacing / 2;
  for (const c of model.changes) line(s - 7, y(c - 0.5), right, y(c - 0.5), HUE.handoff, 0.4);
}

/** Pieces of rope along a polyline (each at most 10 px), the lay counted along it from `lay`. */
function ropeAlong(
  points: readonly [number, number][],
  rope: { plies: number; width: number; pitch: number; lay: number; hues: [number, number, number] },
  cord: number,
  flags: number,
  out: Mark[],
): number {
  let lay = rope.lay;
  for (let i = 0; i + 1 < points.length; i++) {
    const [ax, ay] = points[i] ?? [0, 0];
    const [bx, by] = points[i + 1] ?? [0, 0];
    const length = Math.hypot(bx - ax, by - ay);
    const n = Math.max(1, Math.ceil(length / PIECE));
    for (let k = 0; k < n; k++) {
      const f0 = k / n;
      const f1 = (k + 1) / n;
      out.push(
        mark({
          type: TYPE.rope,
          x0: ax + (bx - ax) * f0,
          y0: ay + (by - ay) * f0,
          x1: ax + (bx - ax) * f1,
          y1: ay + (by - ay) * f1,
          half: rope.width / 2,
          cord,
          flags,
          hues: rope.hues,
          extra: [rope.plies, rope.pitch, lay + length * f0, rope.width],
        }),
      );
    }
    lay += length;
  }
  return lay;
}

/** The primary cord: a rope of three strands from its loop and tail at the left, along its catenary, over its right
 *  point of hang and down 40 px to a frayed end. */
function primaryMarks(layout: CordsLayout, out: Mark[]): void {
  const { left, right, top } = layout.primary;
  const flags = FLAG.primary;
  const rope = {
    plies: 3,
    width: ROPE.primary,
    pitch: PRIMARY_PITCH,
    lay: 0,
    hues: [HUE.plyA, HUE.plyA, HUE.plyA] as [number, number, number],
  };
  // The tail, up from its end, and the loop it is tied off in (an eye about a point above the left point of hang).
  const eye = { x: left - 1, y: top - 5, r: 4.6 };
  const path: [number, number][] = [[left - 3.2, top + PRIMARY.tail]];
  for (let a = 1.95; a <= 1.95 + 2 * Math.PI * 0.86; a += 0.35)
    path.push([eye.x + eye.r * Math.cos(a), eye.y + eye.r * Math.sin(a)]);
  path.push([left, top]);
  for (let x = left + 8; x < right; x += 8) path.push([x, primaryAt(layout, x)]);
  path.push([right, top]);
  // Over the right point of hang and down.
  for (let a = -Math.PI / 2 + 0.4; a <= 0; a += 0.4) path.push([right + 5 * Math.cos(a), top + 5 + 5 * Math.sin(a)]);
  const fray = 7;
  path.push([right + 5, top + PRIMARY.hang - fray]);
  // The tail's path runs up, so the lay is laid from the tail's end.
  ropeAlong(path, rope, -1, flags, out);
  // The seizing that binds the tail to the standing part under the eye.
  out.push(mark({ type: TYPE.seize, x0: left - 3, y0: top + 2, x1: left - 3, y1: top + 6, half: 3.4, flags }));
  // The frayed end: its three strands unlaid.
  const endX = right + 5;
  const endY = top + PRIMARY.hang - fray;
  [-0.38, 0.05, 0.42].forEach((a, i) => {
    const length = fray + (i === 1 ? 1 : 0);
    out.push(
      mark({
        type: TYPE.line,
        x0: endX + (i - 1) * 0.9,
        y0: endY,
        x1: endX + Math.sin(a) * length,
        y1: endY + Math.cos(a) * length,
        half: 0.5,
        flags,
        hues: [i === 1 ? HUE.plyB : HUE.plyA, HUE.ink, HUE.ink],
        alpha: 0.9,
      }),
    );
  });
}

/** A loose thread as a polyline: from (x, y), leaving at `angle` (radians from straight down, toward `side`), hanging
 *  in a curve under its own weight over `length` px, its tip frayed in two. */
function hangingThread(
  from: { x: number; y: number },
  side: number,
  angle: number,
  length: number,
  reach: number,
): [number, number][] {
  const points: [number, number][] = [];
  const steps = 8;
  let x = from.x;
  let y = from.y;
  points.push([x, y]);
  for (let k = 1; k <= steps; k++) {
    // The direction turns toward straight down as the thread hangs (gravity), from `angle` at the root.
    const t = (k - 0.5) / steps;
    const a = angle * (1 - t) ** 1.6;
    x += side * Math.sin(a) * (length / steps);
    y += Math.cos(a) * (length / steps);
    points.push([x, y]);
  }
  // Across, never past `reach` from the root (the next cord's room).
  const spread = Math.abs(x - from.x);
  if (spread > reach && spread > 0) {
    const f = reach / spread;
    for (const p of points) p[0] = from.x + (p[0] - from.x) * f;
  }
  return points;
}

/** A polyline as thread marks of 1 px: the first `dyed` px in `dyeHue`, the rest in `hue`; its tip frayed in two
 *  hairs. */
function threadMarks(
  points: readonly [number, number][],
  look: {
    hue: number;
    dyeHue: number;
    dyed: number;
    alpha: number;
    flags: number;
    root: number;
    length: number;
    tag: [number, number];
  },
  cord: number,
  out: Mark[],
): void {
  let along = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    const [ax, ay] = points[i] ?? [0, 0];
    const [bx, by] = points[i + 1] ?? [0, 0];
    const hue = along < look.dyed ? look.dyeHue : look.hue;
    out.push(
      mark({
        type: TYPE.line,
        x0: ax,
        y0: ay,
        x1: bx,
        y1: by,
        half: 0.5,
        cord,
        flags: look.flags,
        hues: [hue, hue, hue],
        alpha: look.alpha,
        extra: [look.root, look.length, ...look.tag],
      }),
    );
    along += Math.hypot(bx - ax, by - ay);
  }
  const [px, py] = points[points.length - 2] ?? [0, 0];
  const [tx, ty] = points[points.length - 1] ?? [0, 0];
  const d = Math.hypot(tx - px, ty - py) || 1;
  const ux = (tx - px) / d;
  const uy = (ty - py) / d;
  for (const turn of [-0.5, 0.5]) {
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    out.push(
      mark({
        type: TYPE.line,
        x0: tx,
        y0: ty,
        x1: tx + (ux * c - uy * s) * 2.6,
        y1: ty + (ux * s + uy * c) * 2.6,
        half: 0.5,
        cord,
        flags: look.flags,
        hues: [look.hue, look.hue, look.hue],
        alpha: look.alpha * 0.55,
        extra: [look.root, look.length, ...look.tag],
      }),
    );
  }
}

/** A tuft: fine hairs from a point, fanned toward `side` (or down where `side` is 0). */
function tuftMarks(
  at: { x: number; y: number },
  side: number,
  hue: number,
  where: { cord: number; flags: number; root: number; tag: number },
  out: Mark[],
) {
  for (let h = 0; h < 7; h++) {
    const a = side === 0 ? ((h - 3) / 3) * 0.55 : side * (0.35 + h * 0.13);
    const length = 6 + (h % 3) * 1.5;
    out.push(
      mark({
        type: TYPE.line,
        x0: at.x,
        y0: at.y,
        x1: at.x + Math.sin(a) * length,
        y1: at.y + Math.cos(a) * length,
        half: 0.5,
        cord: where.cord,
        flags: where.flags,
        hues: [hue, hue, hue],
        alpha: 0.5,
        extra: [where.root, 8, THREAD_TAG.tuft, where.tag],
      }),
    );
  }
}

/** The stretches of a cord's rope: its plies' releases cut where the plies that run change, each stretch with the
 *  plies that run there (three at most drawn), its width and their inks; where no ply runs, none. */
function stretchesOf(cord: Cord): { from: number; to: number; plies: number; hues: [number, number, number] }[] {
  const cuts = [...new Set(cord.plies.flatMap((p) => [p.from, p.to]))].sort((a, b) => a - b);
  const out: { from: number; to: number; plies: number; hues: [number, number, number] }[] = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const a = cuts[i] ?? 0;
    const b = cuts[i + 1] ?? 0;
    const running = cord.plies.filter((p) => p.from <= a && p.to >= b).sort((p, q) => p.slot - q.slot);
    if (!running.length) continue;
    const tones = running.slice(0, 3).map((p) => (p.tone ? HUE.plyB : HUE.plyA));
    out.push({
      from: a,
      to: b,
      plies: tones.length,
      hues: [tones[0] ?? HUE.plyA, tones[1] ?? HUE.plyB, tones[2] ?? HUE.plyA],
    });
  }
  return out;
}

/** The size of a knot of `kind` on a cord `width` wide, `k` px a release: half its width across and half its length
 *  along (a knot never longer than its neighbours' release allows, nor shorter than legible). */
function knotSize(kind: KnotKind, width: number, k: number): { half: number; along: number } {
  const room = Math.max(2.2, 0.48 * k);
  if (kind === KNOT.version) return { half: 0.7 * width, along: Math.min(2.6, room) };
  if (kind === KNOT.change) return { half: 0.9 * width, along: Math.min(1.15 * 0.9 * width, room) };
  if (kind === KNOT.fan) return { half: 1.1 * width, along: Math.min(1.3 * 1.1 * width, Math.max(room, 3)) };
  return { half: width / 2 + 1.2, along: 2.4 };
}

const KNOT_TYPE: Record<KnotKind, number> = {
  [KNOT.version]: TYPE.slub,
  [KNOT.change]: TYPE.knot,
  [KNOT.fan]: TYPE.fan,
  [KNOT.handoff]: TYPE.handoff,
};
const KNOT_HUE: Record<KnotKind, number> = {
  [KNOT.version]: HUE.history,
  [KNOT.change]: HUE.history,
  [KNOT.fan]: HUE.event,
  [KNOT.handoff]: HUE.handoff,
};

/** Where a length of whipping lies (CSS px): over its releases, at least 8 px; anchored at a cord's end, it runs
 *  inward from it. */
function sleeveSpan(sleeve: Cord["sleeves"][number], cord: Cord, y: (r: number) => number): [number, number] {
  const least = 8;
  if (sleeve.end) {
    const at = sleeve.end === "query" ? cord.from : cord.to;
    const inward = at === cord.hi && cord.hi !== cord.lo ? -1 : 1;
    const length = Math.max(least, Math.abs(y(sleeve.to) - y(sleeve.from)));
    const a = y(at);
    return inward > 0 ? [a, a + length] : [a - length, a];
  }
  const mid = (y(sleeve.from) + y(sleeve.to)) / 2;
  const half = Math.max(least / 2, Math.abs(y(sleeve.to) - y(sleeve.from)) / 2 + 2);
  return [mid - half, mid + half];
}

/** The loose threads of a split or merge: one for each other id (merged in at the left, passed to at the right), at
 *  most six a side, then a tuft; each dyed in the event hue for its first 6 px, hanging 14 to 30 px to a frayed tip. */
function subsidiaryMarks(
  at: { x: number; y: number; half: number; along: number },
  counts: { merges: number; splits: number },
  where: { cord: number; knot: number; seed: string; reach: number; scale: number },
  out: Mark[],
): CordParts["subsidiaries"][number] {
  const sides = [
    { side: -1, count: counts.merges },
    { side: 1, count: counts.splits },
  ];
  const drawn = { left: 0, right: 0, leftTuft: 0, rightTuft: 0 };
  for (const { side, count } of sides) {
    const shown = Math.min(count, MOST_THREADS);
    for (let i = 0; i < shown; i++) {
      const [least, most] = THREAD.subsidiary;
      const seed = `${where.seed}|${String(side)}|${String(i)}`;
      const length = (least + (most - least) * hash01(seed)) * where.scale;
      // A loose thread: from the knot's side, somewhere along it, at its own angle from straight down (14° to 46°),
      // straightening as it hangs; so the threads of one side fall apart like loose fibres, never as one band.
      const angle = 0.25 + 0.55 * hash01(`${seed}|angle`);
      const root = {
        x: at.x + side * at.half * 0.8,
        y: at.y + (shown > 1 ? (i / (shown - 1) - 0.5) * 1.2 * at.along : 0),
      };
      const points = hangingThread(root, side, angle, length, where.reach);
      threadMarks(
        points,
        {
          hue: HUE.context,
          dyeHue: HUE.event,
          dyed: 6,
          alpha: 1,
          flags: FLAG.tie,
          root: root.y,
          length,
          tag: [side < 0 ? THREAD_TAG.merged : THREAD_TAG.passed, where.knot * MOST_THREADS + i],
        },
        where.cord,
        out,
      );
    }
    const rest = Math.max(0, count - shown);
    if (rest)
      tuftMarks(
        { x: at.x + side * at.half * 0.8, y: at.y },
        side,
        HUE.context,
        { cord: where.cord, flags: FLAG.tie, root: at.y, tag: where.knot * 2 + (side > 0 ? 1 : 0) },
        out,
      );
    if (side < 0) {
      drawn.left = shown;
      drawn.leftTuft = rest;
    } else {
      drawn.right = shown;
      drawn.rightTuft = rest;
    }
  }
  return { y: at.y, ...drawn };
}

/** The cord's finish at its answer: an end knot fraying into one thread for each answer (at most six, then a tuft),
 *  10 to 22 px long; at the foot they hang on down, at the cord's top (an answer read back in time) they hang beside
 *  the cord, splayed outward. */
function endMarks(
  cord: Cord,
  at: { x: number; y: number; width: number; down: boolean },
  where: { cord: number; scale: number; reach: number },
  out: Mark[],
): CordParts["ends"] {
  const n = cord.answers.length;
  const shown = Math.min(n, MOST_THREADS);
  const knot = { half: 1.05 * at.width, along: 0.9 * at.width };
  const rootY = at.y + (at.down ? knot.along * 0.6 : 0);
  for (let i = 0; i < shown; i++) {
    const [least, most] = THREAD.end;
    const length = (least + (most - least) * hash01(`${cord.identifier}|answer|${cord.answers[i] ?? ""}`)) * where.scale;
    const side = at.down ? (i - (shown - 1) / 2 < 0 ? -1 : 1) : i % 2 === 0 ? 1 : -1;
    const angle = at.down
      ? Math.abs(i - (shown - 1) / 2) * 0.3
      : 0.5 + 0.14 * Math.floor(i / 2);
    const root = { x: at.x + (at.down ? (i - (shown - 1) / 2) * 0.7 : side * knot.half * 0.7), y: rootY };
    const points = hangingThread(root, side, angle, length, where.reach);
    threadMarks(
      points,
      {
        hue: HUE.plyA,
        dyeHue: HUE.plyA,
        dyed: 0,
        alpha: 1,
        flags: FLAG.tie | FLAG.stretch,
        root: root.y,
        length,
        tag: [THREAD_TAG.answer, i],
      },
      where.cord,
      out,
    );
  }
  if (n > MOST_THREADS)
    tuftMarks(
      { x: at.x, y: rootY + 1 },
      0,
      HUE.plyA,
      { cord: where.cord, flags: FLAG.tie | FLAG.stretch, root: rootY + 1, tag: -1 },
      out,
    );
  if (n > 0)
    out.push(
      mark({
        type: TYPE.end,
        x0: at.x,
        y0: at.y - knot.along,
        x1: at.x,
        y1: at.y + knot.along,
        half: knot.half,
        cord: where.cord,
        flags: FLAG.tie,
        hues: [HUE.plyA, HUE.plyB, HUE.ink],
        extra: [at.width, 0, 0, 0],
      }),
    );
  return { y: at.y, threads: shown, tuft: Math.max(0, n - shown) };
}

/** One cord's marks, in the order they are drawn: its leader, its rope, its whipping and knots with their threads,
 *  its end, its ring; its hitch on the primary cord comes after the primary cord (`hitches`). */
function cordMarks(
  model: Cords,
  layout: CordsLayout,
  i: number,
  out: Mark[],
  hitches: Mark[],
): CordParts {
  const j = layout.chosen[i] ?? 0;
  const cord = model.cords[j] ?? model.cords[0];
  if (!cord) throw new Error("no cord to draw");
  const x = layout.x[i] ?? 0;
  const tie = layout.ties[i] ?? layout.primary.top;
  const y = (r: number) => yOf(layout, model, r);
  const scale = Math.min(1, Math.max(0.55, layout.spacing / 28));
  const reach = Math.max(4, 0.32 * layout.spacing);
  const stretches = stretchesOf(cord);
  const widthAt = (release: number) => {
    const w = stretches
      .filter((s) => s.from <= release + 1e-9 && s.to >= release - 1e-9)
      .map((s) => ropeWidth(s.plies));
    return w.length ? Math.max(...w) : ROPE.widths[0];
  };
  const parts: CordParts = {
    model: j,
    knots: [],
    sleeves: [],
    subsidiaries: [],
    ends: { y: y(cord.to), threads: 0, tuft: 0 },
    stretches: [],
    ring: { y: y(cord.from) },
    tie,
    foot: 0,
  };
  const top = y(cord.lo);
  const bottom = y(cord.hi);
  const ringR = widthAt(cord.from) / 2 + 1.5;
  // The leader: a thin yarn from the hitch down to where the journey begins.
  const topMark = cord.from === cord.lo ? ringR : 0.8 * widthAt(cord.lo);
  if (top - topMark - tie > 3)
    out.push(
      mark({
        type: TYPE.line,
        x0: x,
        y0: tie + 2,
        x1: x,
        y1: top - topMark + 0.5,
        half: 0.5,
        cord: i,
        hues: [HUE.context, HUE.context, HUE.context],
      }),
    );
  const { tangent } = primarySlope(layout, x);
  hitches.push(
    mark({
      type: TYPE.hitch,
      x0: x - 4 * tangent[0],
      y0: tie - 4 * tangent[1],
      x1: x + 4 * tangent[0],
      y1: tie + 4 * tangent[1],
      half: ROPE.primary / 2 + 1.6,
      cord: i,
      flags: FLAG.tie,
      hues: [HUE.context, HUE.context, HUE.context],
    }),
  );
  // The rope, stretch by stretch: its lay counted from the scale's first release, so one turn is one release (or two,
  // or five) on every cord alike.
  for (const s of stretches) {
    const width = ropeWidth(s.plies);
    parts.stretches.push({ y0: y(s.from), y1: y(s.to), plies: s.plies, width });
    ropeAlong(
      [
        [x, y(s.from)],
        [x, y(s.to)],
      ],
      { plies: s.plies, width, pitch: layout.pitch, lay: y(s.from) - layout.y0, hues: s.hues },
      i,
      0,
      out,
    );
  }
  for (const sleeve of cord.sleeves) {
    const [a, b] = sleeveSpan(sleeve, cord, y);
    const width = widthAt((sleeve.from + sleeve.to) / 2);
    parts.sleeves.push({ y0: a, y1: b });
    out.push(
      mark({
        type: TYPE.whip,
        x0: x,
        y0: a,
        x1: x,
        y1: b,
        half: width / 2 + 0.8,
        cord: i,
        flags: FLAG.tie,
        hues: [HUE.external, HUE.external, HUE.external],
        extra: [width, 0, 0, 0],
      }),
    );
  }
  cord.knots.forEach((knot, n) => {
    const ky = y(knot.at);
    const width = widthAt(knot.at);
    const size = knotSize(knot.kind, width, layout.k);
    parts.knots.push({ kind: knot.kind, y: ky, release: knot.at });
    if (knot.kind === KNOT.fan)
      parts.subsidiaries.push(
        subsidiaryMarks(
          { x, y: ky, half: size.half, along: size.along },
          { merges: knot.merges, splits: knot.splits },
          { cord: i, knot: n, seed: `${cord.identifier}|${String(n)}`, reach, scale },
          out,
        ),
      );
    const hue = KNOT_HUE[knot.kind];
    out.push(
      mark({
        type: KNOT_TYPE[knot.kind],
        x0: x,
        y0: ky - size.along,
        x1: x,
        y1: ky + size.along,
        half: size.half,
        cord: i,
        flags: FLAG.tie,
        hues: [HUE.plyA, hue, HUE.ink],
        extra: [width, 0, 0, 0],
      }),
    );
  });
  // The answers' end, and the foot: where the answers are not at the foot (a journey read back in time), the cord's
  // foot is seized.
  const down = cord.to === cord.hi;
  parts.ends = endMarks(cord, { x, y: y(cord.to), width: widthAt(cord.to), down }, { cord: i, scale, reach }, out);
  out.push(
    mark({
      type: TYPE.ring,
      x0: x,
      y0: y(cord.from) - ringR - 1.5,
      x1: x,
      y1: y(cord.from) + ringR + 1.5,
      half: ringR + 1.5,
      cord: i,
      flags: FLAG.tie,
      hues: [HUE.ink, HUE.ink, HUE.ink],
      extra: [widthAt(cord.from), ringR, 0, 0],
    }),
  );
  if (!down) {
    const width = widthAt(cord.hi);
    out.push(
      mark({
        type: TYPE.seize,
        x0: x,
        y0: bottom + ringR + 0.6,
        x1: x,
        y1: bottom + ringR + 4.2,
        half: width / 2 + 0.6,
        cord: i,
        flags: FLAG.tie,
        hues: [HUE.ink, HUE.ink, HUE.ink],
        extra: [width, 0, 0, 0],
      }),
    );
  }
  return parts;
}

/** The primary cord's direction at `x` (a unit vector along it, left to right). */
function primarySlope(layout: CordsLayout, x: number): { tangent: [number, number] } {
  const dy = primaryAt(layout, x + 1) - primaryAt(layout, x - 1);
  const d = Math.hypot(2, dy);
  return { tangent: [2 / d, dy / d] };
}

/** Every mark of the cords at rest, in the order they are drawn: the scale, each cord (left to right), the primary
 *  cord over the leaders' tops, the hitches over it; the pen last. */
export function cordsGeometry(model: Cords, layout: CordsLayout): CordsGeometry {
  const marks: Mark[] = [];
  const hitches: Mark[] = [];
  scaleMarks(model, layout, marks);
  const parts = layout.chosen.map((_, i) => cordMarks(model, layout, i, marks, hitches));
  primaryMarks(layout, marks);
  marks.push(...hitches);
  marks.push(mark({ type: TYPE.pen, x0: 0, y0: -12, x1: 0, y1: 12, half: 12, flags: FLAG.flat }));
  parts.forEach((p, i) => {
    let foot = p.tie;
    for (const m of marks) if (m.cord === i) foot = Math.max(foot, m.y0, m.y1);
    p.foot = foot;
  });
  return { marks, parts };
}

/** How a cord moves at a moment: its tie and foot (CSS px), its offset across at the foot (the air), its lean (the
 *  pointer's breath, full from `leanY` down), its ink (1 full, 0.7 at rest, 0.55 beside a lifted cord), how far it
 *  has dropped (`front`, CSS px: nothing below it is drawn), the stretch of its end threads (CSS px), its shadow's
 *  lift and blur (1, or 1.8 and 1.5 where the pointer lifts it) and its glow (the dark theme: the visit's cord). */
export interface CordMotion {
  tie: number;
  foot: number;
  sway: number;
  lean: number;
  leanY: number;
  ink: number;
  front: number;
  stretch: number;
  lift: number;
  blur: number;
  glow: number;
  /** How far it swings toward the viewer (-1 to 1): its shadow falls farther as it comes nearer. */
  toward: number;
}

/** The offset across of a cord's point at height `y` (CSS px): the air's, growing with the square of the distance from
 *  the tie (full at the foot), and the pointer's lean, growing from the tie to the pointer's height and full below.
 *  Nothing moves a point up or down. */
export function offsetAt(m: CordMotion, y: number): number {
  const length = Math.max(1, m.foot - m.tie);
  const q = Math.min(1, Math.max(0, (y - m.tie) / length));
  const r = Math.min(1, Math.max(0, (y - m.tie) / Math.max(1, m.leanY - m.tie)));
  return m.sway * q * q + m.lean * r * (2 - r);
}

/** The shadow's depth at height `y` of a cord: 0.3 at its tie, 1 at its foot. */
export function depthAt(m: Pick<CordMotion, "tie" | "foot" | "toward">, y: number): number {
  const q = Math.min(1, Math.max(0, (y - m.tie) / Math.max(1, m.foot - m.tie)));
  return (0.3 + 0.7 * q) * (1 + 0.12 * m.toward * q);
}

/** The shadow on the light paper: the geometry in ink at 10 %, 4 px of blur beyond its edge, offset down and right by
 *  (6, 4) px times its depth. Its strength at `distance` px outside a mark's edge (0 inside to 0.10 at most). */
export const SHADOW = { offset: [6, 4] as const, blur: 4, ink: 0.1, lift: 1.8, liftBlur: 1.5 } as const;

export function shadowAt(distance: number, blur: number = SHADOW.blur): number {
  if (distance <= 0) return SHADOW.ink;
  const t = Math.min(1, distance / blur);
  return SHADOW.ink * (1 - t * t * (3 - 2 * t));
}

/** The arrival, then life: the primary cord drawn left to right (600 ms); the cords drop from it one after another
 *  (2.0 s in all), each overshooting by 3 % of its length (in its loose end threads) and settling, a knot tied as the
 *  front passes it; then the pen runs the visit's cord once. */
export const ARRIVAL = { primary: 0.6, start: 0.45, all: 2.0, drop: 0.85, over: 0.03, pen: 0.15 } as const;

/** When the drops are over (s). */
export const DROPPED = ARRIVAL.start + ARRIVAL.all;

/** The air: its phase at t = 0 (radians), how many of its waves span the cords at once, and the salt of each cord's
 *  own small lag behind the wave (a hash of its id: gusts are never quite even). */
export interface Air {
  phase: number;
  waves: number;
  salt: number;
}

/** The air at t = 0: of 128 phases a turn, one to six waves across the cords (in quarters) and 16 salts, the one at
 *  which neighbouring cords differ most in their lean, so that the still (the wave at t = 0) is gently unparallel. */
export function stillAir(layout: CordsLayout, geometry: CordsGeometry, model: Cords): Air {
  let best: Air = { phase: 0, waves: 2, salt: 0 };
  let score = -1;
  for (let salt = 0; salt < 16; salt++)
    for (let w = 0; w < 21; w++) {
      const waves = 1 + w * 0.25;
      const swing = swingsOf(layout, geometry, model, { waves, salt });
      for (let s = 0; s < 128; s++) {
        const phase = (s / 128) * 2 * Math.PI;
        let least = swing.length < 2 ? 1 : Infinity;
        let previous = 0;
        swing.forEach((v, i) => {
          const angle = Math.atan2(v.amplitude * Math.sin(phase - v.lag), v.length);
          if (i > 0) least = Math.min(least, Math.abs(angle - previous));
          previous = angle;
        });
        if (least > score) {
          score = least;
          best = { phase, waves, salt };
        }
      }
    }
  return best;
}

/** Each cord's swing: its length from tie to foot, the most its foot moves (lighter cords more) and its lag behind
 *  the wave (the wave crosses the cords from left to right, `waves` of it across them at once; each cord a little
 *  early or late by a hash of its id). */
export function swingsOf(
  layout: CordsLayout,
  geometry: CordsGeometry,
  model: Cords,
  air: Pick<Air, "waves" | "salt">,
) {
  const left = layout.x[0] ?? 0;
  const width = Math.max(1, (layout.x[layout.x.length - 1] ?? left) - left);
  return geometry.parts.map((p, i) => {
    const length = Math.max(1, p.foot - p.tie);
    const cord = model.cords[p.model];
    const knots = cord?.knots.length ?? 0;
    const own = hash01(`${cord?.identifier ?? ""}|air|${String(air.salt)}`) - 0.5;
    return {
      length,
      amplitude: swayMost(layout, length) / (1 + knots / SWAY.heavy),
      lag: (((layout.x[i] ?? left) - left) / width) * air.waves * 2 * Math.PI + own * 0.35 * 2 * Math.PI,
    };
  });
}

/** The lean of each cord away from the pointer (CSS px, across), the cord nearest it (its index among the cords
 *  drawn) excepted: at most 10 px, nothing beyond 80 px, never past the room. */
export function leansAt(layout: CordsLayout, point: { x: number; y: number } | null, nearest: number): number[] {
  return layout.x.map((x, i) => {
    if (!point || i === nearest) return 0;
    const dx = x - point.x;
    const d = Math.abs(dx) / LEAN.reach;
    if (d >= 1) return 0;
    const lean = Math.sign(dx || 1) * LEAN.most * (1 - d * d) ** 2;
    return Math.max(layout.room.left + 6 - x, Math.min(layout.reach - 6 - x, lean));
  });
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The cords' motion at `seconds` (`still`: at rest, the wave at t = 0, everything drawn): per cord drawn its motion;
 *  how far the primary cord is drawn (CSS px of x) and the scale's alpha. */
export function cordsMotion(
  model: Cords,
  layout: CordsLayout,
  geometry: CordsGeometry,
  at: {
    seconds: number;
    still: boolean;
    air: Air;
    visit: number;
    lifted: number;
    leans: readonly number[];
    pointerY: number;
  },
): { cords: CordMotion[]; primaryX: number; scale: number } {
  const swings = swingsOf(layout, geometry, model, at.air);
  const n = layout.chosen.length;
  const stagger = n > 1 ? (ARRIVAL.all - ARRIVAL.drop) / (n - 1) : 0;
  const t = at.still ? 0 : at.seconds;
  const cords = geometry.parts.map((p, i): CordMotion => {
    const w = swings[i] ?? { amplitude: 0, lag: 0, length: 1 };
    const wave = (2 * Math.PI * t) / SWAY.period + at.air.phase - w.lag;
    const begin = ARRIVAL.start + stagger * i;
    const f = at.still ? 1 : Math.max(0, Math.min(1, (at.seconds - begin) / ARRIVAL.drop));
    // A drop: falling (faster as it goes), then its end threads overshoot by 3 % of its length and settle.
    const front = f >= 1 ? 1e6 : p.tie + (p.foot + 4 - p.tie) * f ** 1.7;
    const since = at.seconds - begin - ARRIVAL.drop;
    const room = Math.max(0, layout.room.bottom - p.foot - 1);
    const over = Math.min(ARRIVAL.over * (p.foot - p.tie), room);
    const stretch =
      at.still || since < 0 || since > 0.9 ? 0 : over * Math.sin((Math.PI * since) / 0.24) * Math.exp(-since / 0.22);
    const lifted = at.lifted === i;
    const focus = lifted || (at.lifted < 0 && i === at.visit);
    return {
      tie: p.tie,
      foot: p.foot,
      sway: w.amplitude * Math.sin(wave),
      lean: at.leans[i] ?? 0,
      leanY: at.pointerY,
      ink: focus ? 1 : at.lifted >= 0 ? 0.55 : 0.7,
      front,
      stretch: Math.max(-4, stretch),
      lift: lifted ? SHADOW.lift : 1,
      blur: lifted ? SHADOW.liftBlur : 1,
      glow: focus ? 1 : 0,
      toward: Math.cos(wave),
    };
  });
  const primaryX = at.still
    ? Infinity
    : layout.primary.left - 12 + (layout.primary.end + 24 - layout.primary.left) * smooth(0, ARRIVAL.primary, at.seconds);
  return { cords, primaryX, scale: at.still ? 1 : smooth(0, ARRIVAL.primary, at.seconds) };
}

/** The pen on the visit's cord: once, after the cords have dropped, from the id asked for to its answer at the pen's
 *  pace (900 px a second, between 700 ms and 1.6 s); its y (CSS px, at rest), how strong it is, and the ring it leaves
 *  at the answer (its radius and alpha). Null while it is not drawn. */
export function penAt(
  model: Cords,
  layout: CordsLayout,
  visit: number,
  seconds: number,
  timing: { duration: (px: number) => number; ringMs: number },
): { y: number; from: number; to: number; strength: number; ring: number; ringAlpha: number } | null {
  const cord = model.cords[layout.chosen[visit] ?? -1];
  if (!cord) return null;
  const from = yOf(layout, model, cord.from);
  const to = yOf(layout, model, cord.to);
  const length = Math.abs(to - from);
  const start = DROPPED + ARRIVAL.pen;
  const duration = timing.duration(length) / 1000;
  const ring = timing.ringMs / 1000;
  const into = seconds - start;
  if (into < 0 || into > duration + ring) return null;
  const f = Math.min(1, into / duration);
  const after = Math.max(0, into - duration) / ring;
  return {
    y: from + (to - from) * f,
    from,
    to,
    strength: into <= duration ? Math.min(1, into / 0.08) : Math.max(0, 1 - after * 3),
    ring: into > duration ? 3.5 + 9 * after : 0,
    ringAlpha: into > duration ? 1 - after : 0,
  };
}

/** The box of every mark at rest (CSS px), each with its own extent. */
export function geometryBox(geometry: CordsGeometry): { left: number; top: number; right: number; bottom: number } {
  const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  for (const m of geometry.marks) {
    if (m.type === TYPE.pen) continue;
    for (const [x, y] of [
      [m.x0, m.y0],
      [m.x1, m.y1],
    ] as const) {
      box.left = Math.min(box.left, x - m.half);
      box.right = Math.max(box.right, x + m.half);
      box.top = Math.min(box.top, y - m.half);
      box.bottom = Math.max(box.bottom, y + m.half);
    }
  }
  return box;
}
