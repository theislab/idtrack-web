// The cords' marks at rest, in CSS px of the hero, shared by the WebGL2 renderer and the still on a 2D canvas
// (components/hero/cords.ts): ropes (the plies of each cord, twisted: a shaded cylinder whose diagonal strands take
// the inks of the plies that run there), polylines (the line the cords hang from, the release scale, the assembly
// hairlines, each cord's leader and core, the threads of its splits and merges) and sprites (knots, grains, rings, the
// loops the cords hang by). Each mark says which cord it belongs to (-1: the scale and the line), so that the
// renderers sway, lean, light and dim it as a whole, and in which pass it is drawn.
import { KNOT, MOST_THREADS, yOf, type Cord, type Cords, type CordsLayout, type KnotKind } from "./cordsModel";

/** The inks of the marks, indices into the renderers' palette. */
export const HUE = {
  plyA: 0,
  plyB: 1,
  history: 2,
  event: 3,
  handoff: 4,
  external: 5,
  quiet: 6,
  paper: 7,
  ink: 8,
} as const;

/** The passes, in the order they are drawn. */
export const PASS = {
  scale: 0,
  leader: 1,
  core: 2,
  thread: 3,
} as const;

/** A polyline's flags: dotted; the line the cords hang from (it is drawn out from the scale as the picture begins). */
export const FLAG = { dotted: 1, line: 4 } as const;

export interface Polyline {
  points: number[];
  width: number;
  hue: number;
  alpha: number;
  cord: number;
  pass: number;
  flags: number;
}

/** A sprite's shape. */
export const SHAPE = { knot: 0, grain: 1, query: 2, answer: 3, loop: 4, end: 5, light: 6 } as const;

export interface Sprite {
  x: number;
  y: number;
  /** Half its length along the cord, and half its width (a ring: its radius, twice). */
  a: number;
  b: number;
  shape: number;
  hue: number;
  alpha: number;
  cord: number;
}

/** A piece of a cord's rope: from `y0` to `y1` at `x`, `width` across (before its cord's focus), twisted of `hues.length`
 *  plies (one to three), each a strand of its ink. */
export interface Rope {
  x: number;
  y0: number;
  y1: number;
  width: number;
  hues: number[];
  alpha: number;
  cord: number;
}

export interface CordsGeometry {
  lines: Polyline[];
  ropes: Rope[];
  sprites: Sprite[];
  /** Each cord's foot (CSS px, the lowest of its marks) and its length from the line. */
  feet: number[];
}

/** How much wider a cord in focus is drawn (the visit's cord, or the one the pointer lifts). */
export const FOCUS_GROW = 1.4;
/** The length of a rope's piece at most (CSS px): short enough for the pointer to bend the cord. */
const PIECE = 12;

const KNOT_HUE: Record<KnotKind, number> = {
  [KNOT.change]: HUE.history,
  [KNOT.fan]: HUE.event,
  [KNOT.handoff]: HUE.handoff,
  [KNOT.version]: HUE.history,
};
const KNOT_SIZE: Record<KnotKind, number> = {
  [KNOT.change]: 0.9,
  [KNOT.fan]: 1.2,
  [KNOT.handoff]: 1.0,
  [KNOT.version]: 0,
};

/** The scale, the hairline of each assembly change and the line the cords hang from. */
function staticMarks(model: Cords, layout: CordsLayout, lines: Polyline[]): void {
  const y = (r: number) => yOf(layout, model, r);
  const mark = (points: number[], width: number, hue: number, alpha: number, flags = 0) =>
    lines.push({ points, width, hue, alpha, cord: -1, pass: PASS.scale, flags });
  const s = layout.scale;
  mark([s, y(model.first), s, y(model.last)], 0.8, HUE.quiet, 0.7);
  for (const r of [model.first, model.last]) mark([s - 7, y(r), s, y(r)], 0.8, HUE.quiet, 0.8);
  for (const r of model.ticks) mark([s - 4, y(r), s, y(r)], 0.8, HUE.quiet, 0.7);
  for (const c of model.changes) mark([s - 7, y(c - 0.5), layout.end, y(c - 0.5)], 0.8, HUE.handoff, 0.45);
  // The line the cords hang from: a fine twine.
  mark([s, layout.line, layout.end, layout.line], 1.4, HUE.ink, 0.9, FLAG.line);
}

/** A cord's rope: its plies' releases cut where the plies that run change, each stretch twisted of the plies that run
 *  there (by their slots), in pieces of at most 12 px; where no ply runs, only the cord's core is drawn. */
function ropeMarks(cord: Cord, j: number, x: number, layout: CordsLayout, y: (r: number) => number, ropes: Rope[]) {
  const cuts = [...new Set(cord.plies.flatMap((p) => [p.from, p.to]))].sort((a, b) => a - b);
  for (let i = 0; i + 1 < cuts.length; i++) {
    const a = cuts[i] ?? 0;
    const b = cuts[i + 1] ?? 0;
    const running = cord.plies.filter((p) => p.from <= a && p.to >= b).sort((p, q) => p.slot - q.slot);
    if (!running.length) continue;
    const hues = running.slice(0, 3).map((p) => (p.tone ? HUE.plyB : HUE.plyA));
    const y0 = y(a);
    const y1 = y(b);
    const n = Math.max(1, Math.ceil((y1 - y0) / PIECE));
    for (let k = 0; k < n; k++)
      ropes.push({
        x,
        y0: y0 + ((y1 - y0) * k) / n,
        y1: y0 + ((y1 - y0) * (k + 1)) / n,
        width: layout.rope,
        hues,
        alpha: 1,
        cord: j,
      });
  }
}

/** A knot's threads: one for each other id Ensembl's mapping passed the earlier id to (below, toward later releases)
 *  or merged into the later one (above, from earlier ones), at most six, alternately right and left and each a little
 *  farther out; beyond six, a tuft of fine hairs between them. Each leaves the knot sideways and turns along the cord,
 *  as a thread hangs, a grain at its end. */
function threadMarks(
  at: { x: number; y: number; cord: number; scale: number },
  count: number,
  down: boolean,
  out: CordsGeometry,
): void {
  const { x, y, cord: j, scale } = at;
  const dir = down ? 1 : -1;
  const shown = Math.min(count, MOST_THREADS);
  for (let i = 0; i < shown; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const m = Math.floor(i / 2);
    const dx = side * (3.2 + 2.4 * m) * scale;
    const dy = dir * (13 + 2.5 * m) * scale;
    const points: number[] = [];
    for (let k = 0; k <= 10; k++) {
      const t = k / 10;
      // A cubic: out from the knot first, then along the cord.
      const c1 = [x + dx * 0.9, y + dy * 0.12];
      const c2 = [x + dx, y + dy * 0.45];
      const w = [(1 - t) ** 3, 3 * (1 - t) ** 2 * t, 3 * (1 - t) * t * t, t ** 3];
      points.push(
        (w[0] ?? 0) * x + (w[1] ?? 0) * (c1[0] ?? 0) + (w[2] ?? 0) * (c2[0] ?? 0) + (w[3] ?? 0) * (x + dx),
        (w[0] ?? 0) * y + (w[1] ?? 0) * (c1[1] ?? 0) + (w[2] ?? 0) * (c2[1] ?? 0) + (w[3] ?? 0) * (y + dy),
      );
    }
    out.lines.push({ points, width: 0.75, hue: HUE.event, alpha: 0.8, cord: j, pass: PASS.thread, flags: 0 });
    out.sprites.push({ x: x + dx, y: y + dy, a: 1, b: 1, shape: SHAPE.end, hue: HUE.event, alpha: 0.9, cord: j });
  }
  if (count > MOST_THREADS)
    for (let h = 0; h < 7; h++) {
      const dx = ((h - 3) / 3) * 2.2 * scale;
      out.lines.push({
        points: [x, y, x + dx * 0.6, y + dir * 6 * scale, x + dx, y + dir * (10 + (h % 3)) * scale],
        width: 0.45,
        hue: HUE.event,
        alpha: 0.55,
        cord: j,
        pass: PASS.thread,
        flags: 0,
      });
    }
}

/** A length of the external hue: a stretch of the cord twisted of that ink, a little wider than the rope. */
function sleeveMarks(x: number, ya: number, yb: number, j: number, layout: CordsLayout, ropes: Rope[]): void {
  const n = Math.max(1, Math.ceil((yb - ya) / PIECE));
  for (let k = 0; k < n; k++)
    ropes.push({
      x,
      y0: ya + ((yb - ya) * k) / n,
      y1: ya + ((yb - ya) * (k + 1)) / n,
      width: layout.rope + 1,
      hues: [HUE.external, HUE.external],
      alpha: 1,
      cord: j,
    });
}

/** Where a length of the external hue lies (CSS px): over its releases, at least 8 px; anchored at a cord's end, it
 *  runs inward from it. */
function sleeveSpan(sleeve: Cord["sleeves"][number], cord: Cord, y: (r: number) => number): [number, number] {
  const least = 8;
  if (sleeve.end) {
    const at = sleeve.end === "query" ? cord.from : cord.to;
    const inward = at === cord.hi ? -1 : 1;
    const length = Math.max(least, Math.abs(y(sleeve.to) - y(sleeve.from)));
    const a = y(at);
    return inward > 0 ? [a, a + length] : [a - length, a];
  }
  const mid = (y(sleeve.from) + y(sleeve.to)) / 2;
  const half = Math.max(least / 2, Math.abs(y(sleeve.to) - y(sleeve.from)) / 2 + 2);
  return [mid - half, mid + half];
}

/** The rings at a cord's ends: an open ring on the id asked for; a ring about a bead on the answer, and where there
 *  are several answers one more ring about it for each, at most six; beyond six, a tuft of fine hairs beyond the cord's
 *  end. */
function ringMarks(
  cord: Cord,
  j: number,
  x: number,
  layout: CordsLayout,
  y: (r: number) => number,
  out: CordsGeometry,
) {
  const r = Math.max(3, layout.knot * 1.1);
  out.sprites.push({ x, y: y(cord.from), a: r, b: r, shape: SHAPE.query, hue: HUE.ink, alpha: 1, cord: j });
  const n = cord.answers.length;
  if (!n) return;
  const end = y(cord.to);
  const shown = Math.min(n, MOST_THREADS);
  const apart = shown > 1 ? Math.min(2.4, Math.max(1.4, (0.45 * layout.spacing - r) / (shown - 1))) : 0;
  out.sprites.push({ x, y: end, a: r, b: r, shape: SHAPE.answer, hue: HUE.ink, alpha: 1, cord: j });
  for (let i = 1; i < shown; i++) {
    const ring = r + i * apart;
    out.sprites.push({ x, y: end, a: ring, b: ring, shape: SHAPE.loop, hue: HUE.ink, alpha: 0.9, cord: j });
  }
  if (n > MOST_THREADS) {
    const outer = r + (shown - 1) * apart;
    const dir = cord.to === cord.hi && cord.to !== cord.lo ? 1 : -1;
    for (let h = 0; h < 7; h++) {
      const angle = ((h - 3) / 3) * 0.7;
      const [sx, sy] = [Math.sin(angle), dir * Math.cos(angle)];
      out.lines.push({
        points: [x + sx * (outer + 1), end + sy * (outer + 1), x + sx * (outer + 5), end + sy * (outer + 5)],
        width: 0.45,
        hue: HUE.ink,
        alpha: 0.6,
        cord: j,
        pass: PASS.thread,
        flags: 0,
      });
    }
  }
}

/** One cord's marks. */
function cordMarks(model: Cords, layout: CordsLayout, cord: Cord, j: number, out: CordsGeometry): void {
  const x = layout.x[j] ?? 0;
  const y = (r: number) => yOf(layout, model, r);
  const top = y(cord.lo);
  const bottom = y(cord.hi);
  // The loop the cord hangs by, and a dotted leader down to where its releases begin.
  out.sprites.push({ x, y: layout.line + 2, a: 2, b: 2, shape: SHAPE.loop, hue: HUE.ink, alpha: 0.9, cord: j });
  if (top - layout.line > 10)
    out.lines.push({
      points: [x, layout.line + 5, x, top - 3],
      width: 0.9,
      hue: HUE.quiet,
      alpha: 0.75,
      cord: j,
      pass: PASS.leader,
      flags: FLAG.dotted,
    });
  out.lines.push({
    points: [x, top, x, bottom],
    width: 0.7,
    hue: HUE.quiet,
    alpha: 0.55,
    cord: j,
    pass: PASS.core,
    flags: 0,
  });
  ropeMarks(cord, j, x, layout, y, out.ropes);
  for (const sleeve of cord.sleeves) {
    const [a, b] = sleeveSpan(sleeve, cord, y);
    sleeveMarks(x, a, b, j, layout, out.ropes);
  }
  const scale = Math.min(1.15, Math.max(0.6, layout.spacing / 28));
  for (const knot of cord.knots) {
    const ky = y(knot.at);
    if (knot.kind === KNOT.version) {
      out.sprites.push({ x, y: ky, a: 1.5, b: 1.5, shape: SHAPE.grain, hue: HUE.history, alpha: 1, cord: j });
      continue;
    }
    const b = Math.max(layout.knot * KNOT_SIZE[knot.kind] * 0.8, 0.5 * layout.rope + 1.8);
    const a = Math.max(layout.knot * KNOT_SIZE[knot.kind], b * 1.15);
    out.sprites.push({ x, y: ky, a, b, shape: SHAPE.knot, hue: KNOT_HUE[knot.kind], alpha: 1, cord: j });
    if (knot.kind === KNOT.fan) {
      if (knot.splits) threadMarks({ x, y: ky + a * 0.5, cord: j, scale }, knot.splits, true, out);
      if (knot.merges) threadMarks({ x, y: ky - a * 0.5, cord: j, scale }, knot.merges, false, out);
    }
  }
  ringMarks(cord, j, x, layout, y, out);
}

/** Every mark of the cords at rest, each pass in order. */
export function cordsGeometry(model: Cords, layout: CordsLayout): CordsGeometry {
  const out: CordsGeometry = { lines: [], ropes: [], sprites: [], feet: [] };
  staticMarks(model, layout, out.lines);
  model.cords.forEach((cord, j) => {
    cordMarks(model, layout, cord, j, out);
  });
  out.lines.sort((a, b) => a.pass - b.pass);
  out.feet = model.cords.map((_, j) => {
    let foot = layout.line;
    for (const l of out.lines)
      if (l.cord === j) for (let i = 1; i < l.points.length; i += 2) foot = Math.max(foot, l.points[i] ?? 0);
    for (const s of out.sprites) if (s.cord === j) foot = Math.max(foot, s.y + s.a);
    for (const r of out.ropes) if (r.cord === j) foot = Math.max(foot, r.y1);
    return foot;
  });
  return out;
}

/** The box of every mark (CSS px), with each sprite's and line's own extent. */
export function geometryBox(geometry: CordsGeometry): { left: number; top: number; right: number; bottom: number } {
  const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  for (const l of geometry.lines)
    for (let i = 0; i + 1 < l.points.length; i += 2) {
      const x = l.points[i] ?? 0;
      const y = l.points[i + 1] ?? 0;
      box.left = Math.min(box.left, x - l.width / 2);
      box.right = Math.max(box.right, x + l.width / 2);
      box.top = Math.min(box.top, y - l.width / 2);
      box.bottom = Math.max(box.bottom, y + l.width / 2);
    }
  for (const r of geometry.ropes) {
    box.left = Math.min(box.left, r.x - r.width);
    box.right = Math.max(box.right, r.x + r.width);
    box.top = Math.min(box.top, r.y0);
    box.bottom = Math.max(box.bottom, r.y1);
  }
  for (const s of geometry.sprites) {
    const r = Math.max(s.a, s.b) + 1;
    box.left = Math.min(box.left, s.x - r);
    box.right = Math.max(box.right, s.x + r);
    box.top = Math.min(box.top, s.y - r);
    box.bottom = Math.max(box.bottom, s.y + r);
  }
  return box;
}
