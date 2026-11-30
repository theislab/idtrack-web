// The renderer of the lineage fields of the inner pages (an organism's strip and History field, Explore's fields of
// the graphs, the 404's ended thread): one drawing on a 2D canvas, the same in both themes and at every device pixel
// ratio. What it draws is the layout of lib/explore/lineageLayout.ts and nothing else, seen square on (`FieldFrame`, one
// map, the same for the drawing, the pointer and the words placed over it):
// - each gene id a level hairline of the context's ink on its own row for its whole life, one device pixel on a whole
//   device row, a CSS pixel short of each boundary inside the field (where one id ends and another begins on a row, a
//   gap of two); where the field holds more rows than it has room for, one row in `k` is drawn (`lineSampling`: rows a
//   pitch of 4 CSS pixels or more apart, the same rows at every device pixel ratio), so that the field is an even hatch
//   of real ids with the paper between them, never a grey mass;
// - each split or merge of Ensembl's mapping (a fan) its curves in the same ink, opaque, so that curves on one another
//   never add up, and one knot: a disc of the event hue where they meet (on the id they leave, at its release; on the
//   id they reach, at its), with a ring of the ground;
// - an id continued by one other id on its row: a tick of the history hue on the boundary between them (where the
//   other could not take its row, a curve in the lines' ink); a release gap narrower than 8 CSS px draws no curve (its
//   knot alone marks a fan), and of the curves of one gap none runs within the line pitch of one drawn before it;
// - a new version: a tick of the history hue, only where the lines drawn are 6 CSS pixels apart or more.
// No hue lies anywhere but at a knot or a tick; nothing is a wash or a veil. Drawn once to a canvas of its own, then
// shown from the left along time once (at once under reduced motion) and held: a field given no size (its tab hidden)
// or the same size and place keeps its drawing. For print the drawing is made again at once in dark ink on white.
import { EDGE_FLOATS, idAt, type LineageLayout } from "../../lib/explore/lineageLayout";
import { groupedInteger } from "../../lib/numbers";
import { devicePixels, type Inks, type Picture, type Point, type Rgb } from "../figure/canvas";

/** One end of the field: its x and the y of its top and bottom edges, in CSS pixels of the canvas. */
interface FieldEdge {
  x: number;
  top: number;
  bottom: number;
}

/** Where the field lies: its first release's end and its last's, each vertical; between them the releases lie evenly
 *  and the field's edges run straight from one end to the other. */
export interface FieldFrame {
  far: FieldEdge;
  near: FieldEdge;
}

/** The placing of points of the field (x from 0 at the first release to 1 at the last, y from -0.5 to 0.5 across) in
 *  CSS pixels. */
export function placer(frame: FieldFrame): (x: number, y: number) => { x: number; y: number } {
  return (u, y) => {
    const top = frame.far.top + (frame.near.top - frame.far.top) * u;
    const bottom = frame.far.bottom + (frame.near.bottom - frame.far.bottom) * u;
    return { x: frame.far.x + (frame.near.x - frame.far.x) * u, y: top + (bottom - top) * (y + 0.5) };
  };
}

/** A point of the field (fractions) in CSS pixels. */
export function placeOf(frame: FieldFrame, x: number, y: number): { x: number; y: number } {
  return placer(frame)(x, y);
}

/** The inverse of `placeOf`: fractions of the field for a point in CSS pixels. */
export function fieldAt(frame: FieldFrame, px: number, py: number): { x: number; y: number } {
  const u = (px - frame.far.x) / (frame.near.x - frame.far.x || 1);
  const top = frame.far.top + (frame.near.top - frame.far.top) * u;
  const bottom = frame.far.bottom + (frame.near.bottom - frame.far.bottom) * u;
  return { x: u, y: (py - top) / (bottom - top || 1) - 0.5 };
}

/** A field seen square on: its releases from `left` to `right`, its lines between `top` and `bottom` (CSS px). */
export function flatFrame(left: number, right: number, top: number, bottom: number): FieldFrame {
  return { far: { x: left, top, bottom }, near: { x: right, top, bottom } };
}

/** The CSS pixels between two lines drawn, at least: the same rows at every device pixel ratio, the ratio changing the
 *  hairline's sharpness and nothing else. */
const LINE_PITCH = 4;
/** The CSS pixels between two lines drawn from which each new version is marked. */
const VERSION_PITCH = 6;
/** A version's or a continuation's tick: its height in CSS pixels at most. */
const TICK = 5;
/** The CSS pixels a release gap needs for its curves to be drawn (under it a fan is its knot alone). */
const CURVE_ROOM = 8;

/** One in how many of a layout's rows a frame draws (`LINE_PITCH`): the rows per 4 CSS pixels of the field's height,
 *  rounded up (1: every row). */
export function lineSampling(layout: LineageLayout, frame: FieldFrame): number {
  const height = frame.near.bottom - frame.near.top;
  return Math.max(1, Math.ceil((layout.widest * LINE_PITCH) / Math.max(1, height)));
}

/** Whether two rows' y (CSS px) stand closer than the pitch (rows exactly a pitch apart are not). */
const near = (a: number, b: number, pitch: number) => Math.abs(a - b) < pitch - 1e-6;

/** The CSS pixels between two neighbouring rows drawn of a frame. */
export function rowPitch(layout: LineageLayout, frame: FieldFrame): number {
  return (lineSampling(layout, frame) * (frame.near.bottom - frame.near.top)) / Math.max(1, layout.widest);
}

/** The rule of the lines drawn, in words, for a figure's notes. */
export const LINES_DRAWN = `Each gene id keeps one row for its whole life; where a figure has room for fewer rows than it holds, one row in so many is drawn, the rows ${String(LINE_PITCH)} pixels or more apart, and with each row every id that holds it.`;

/** The device px where a field's row is drawn: the top of the one device row its hairline fills. */
const rowTop = (y: number, dpr: number) => Math.round(y * dpr - 0.5);

/** A fan of Ensembl's mapping: its hub (the one id the curves leave or reach), the release gap (its earlier release's
 *  index) and its other ids. */
interface Fan {
  hub: number;
  gap: number;
  out: boolean;
  others: number[];
}

/** Every fan of a layout: an id whose history edges across one release gap go to two ids or more (out), or come from
 *  two or more (in); its edges are those the layout marks as a fan's (`edgeRole`). */
function fansOf(layout: LineageLayout): Fan[] {
  const outs = new Map<string, Fan>();
  const ins = new Map<string, Fan>();
  for (let e = 0; e < layout.edgeGap.length; e++) {
    if (!layout.edgeRole[e]) continue;
    const a = layout.edgeIds[2 * e] ?? 0;
    const b = layout.edgeIds[2 * e + 1] ?? 0;
    const gap = layout.edgeGap[e] ?? 0;
    const out = outs.get(`${String(a)}|${String(gap)}`) ?? { hub: a, gap, out: true, others: [] };
    out.others.push(b);
    outs.set(`${String(a)}|${String(gap)}`, out);
    const into = ins.get(`${String(b)}|${String(gap)}`) ?? { hub: b, gap, out: false, others: [] };
    into.others.push(a);
    ins.set(`${String(b)}|${String(gap)}`, into);
  }
  return [...outs.values(), ...ins.values()].filter((f) => f.others.length > 1);
}

/** The fans a frame draws: those whose hub's row is drawn, and of those in one gap, the largest first, each whose knot
 *  stands clear of every knot kept before it (its disc and ring apart, `knotRadius`), so that knots never touch. */
function fansDrawn(layout: LineageLayout, frame: FieldFrame, knot: number): Fan[] {
  const every = lineSampling(layout, frame);
  const place = placer(frame);
  const apart = 2 * (knot + 1) + 1;
  const kept = new Map<number, number[]>();
  const out: Fan[] = [];
  const fans = fansOf(layout)
    .filter((f) => (layout.rows[f.hub] ?? -1) >= 0 && (layout.rows[f.hub] ?? 0) % every === 0)
    .sort((p, q) => q.others.length - p.others.length || p.hub - q.hub);
  for (const fan of fans) {
    const y = place(0, rowY(layout, fan.hub)).y;
    const ys = kept.get(fan.gap) ?? [];
    if (ys.some((v) => Math.abs(v - y) < apart)) continue;
    ys.push(y);
    kept.set(fan.gap, ys);
    out.push(fan);
  }
  return out;
}

/** What a frame draws of a layout, to be said in a figure's claim and Key: the ids drawn of the ids given, one row in
 *  how many (`lineSampling`), and the fans drawn of the fans. */
export interface FieldCounts {
  shown: number;
  drawn: number;
  every: number;
  fans: number;
  fansDrawn: number;
  /** The ticks of the history hue drawn: each continuation on its row, each new version where the rows allow it. */
  ticks: number;
}

/** The ticks of the history hue a frame draws (`drawLayer`): each id continued by another on its row whose row is
 *  drawn, and, where the rows drawn stand `VERSION_PITCH` CSS px apart or more, each new version of an id drawn. */
export function ticksDrawn(layout: LineageLayout, frame: FieldFrame): number {
  const every = lineSampling(layout, frame);
  const drawnRow = (i: number) => (layout.rows[i] ?? -1) >= 0 && (layout.rows[i] ?? 0) % every === 0;
  let ticks = 0;
  for (let e = 0; e < layout.edgeGap.length; e++) {
    const a = layout.edgeIds[2 * e] ?? 0;
    const b = layout.edgeIds[2 * e + 1] ?? 0;
    if (!layout.edgeRole[e] && drawnRow(b) && layout.rows[a] === layout.rows[b]) ticks++;
  }
  if (rowPitch(layout, frame) >= VERSION_PITCH)
    for (let d = 0; d < layout.dots.length / 2; d++) if (drawnRow(layout.dotOwners[d] ?? -1)) ticks++;
  return ticks;
}

/** The counts of what a frame draws of a layout (`FieldCounts`), with knots of `knot` CSS px (`KNOT` by default). */
export function fieldCounts(layout: LineageLayout, frame: FieldFrame, knot = KNOT): FieldCounts {
  const every = lineSampling(layout, frame);
  let drawn = 0;
  for (let i = 0; i < layout.shown; i++)
    if ((layout.rows[i] ?? -1) >= 0 && (layout.rows[i] ?? 0) % every === 0) drawn++;
  return {
    shown: layout.shown,
    drawn,
    every,
    fans: fansOf(layout).length,
    fansDrawn: fansDrawn(layout, frame, knot).length,
    ticks: ticksDrawn(layout, frame),
  };
}

/** A gap between two releases whose fans are not all drawn: its releases, its fans and those drawn. */
export interface SampledGap {
  from: number;
  to: number;
  fans: number;
  drawn: number;
}

/** The gaps of a frame whose fans are not all drawn (`fansDrawn`). */
export function sampledGaps(layout: LineageLayout, frame: FieldFrame, knot = KNOT): SampledGap[] {
  const key = (f: Fan) => `${String(f.hub)}|${String(f.gap)}|${String(f.out)}`;
  const shown = new Set(fansDrawn(layout, frame, knot).map(key));
  const byGap = new Map<number, SampledGap>();
  for (const fan of fansOf(layout)) {
    const gap = byGap.get(fan.gap) ?? {
      from: layout.releases[fan.gap] ?? 0,
      to: layout.releases[fan.gap + 1] ?? 0,
      fans: 0,
      drawn: 0,
    };
    gap.fans++;
    if (shown.has(key(fan))) gap.drawn++;
    byGap.set(fan.gap, gap);
  }
  return [...byGap.values()].filter((g) => g.drawn < g.fans).sort((p, q) => p.from - q.from);
}

/** The words of a sampled gap: how many fans it holds and how many are drawn. */
export function sampledWords(gap: SampledGap): string {
  return `${groupedInteger(gap.drawn)} of ${groupedInteger(gap.fans)} fans at ${String(gap.from)} to ${String(gap.to)} drawn, the largest whose knots stand clear of one another on the rows drawn`;
}

/** The light theme's inks: the strip of the 404 and the inks of a print. */
const LIGHT_INKS: Inks = {
  ink: [0.05, 0.07, 0.09],
  context: [0.5, 0.52, 0.55],
  accent: [0.12, 0.31, 0.82],
  paper: [0.98, 0.98, 0.97],
  history: [0.18, 0.37, 0.82],
  event: [0.76, 0.29, 0],
  handoff: [0.75, 0.22, 0.6],
  external: [0, 0.5, 0.36],
  dark: false,
};

/** The inks of a printed plate: the light theme's on white paper, the lines a dark grey (a hairline of the screen's
 *  grey prints too faint to read). */
const PRINT_INKS: Inks = { ...LIGHT_INKS, context: [0.3, 0.32, 0.35], paper: [1, 1, 1] };

const css = (rgb: Rgb) => `rgb(${rgb.map((v) => Math.round(v * 255)).join(" ")})`;

/** How a layer is drawn: ids drawn as the strongest thread (3 px of ink with 1 px of the ground on each side), and the
 *  radius of a knot's disc (CSS px). */
interface LayerHow {
  strong: ReadonlySet<number>;
  knot: number;
  ticks: boolean;
}

/** The x (CSS px) of a release's centre and the half width of a release, in a frame. */
function releaseGrid(layout: LineageLayout, frame: FieldFrame) {
  const n = layout.releases.length;
  const place = placer(frame);
  const x = (k: number) => place(n > 1 ? k / (n - 1) : 0.5, 0).x;
  const half = n > 1 ? (x(1) - x(0)) / 2 : (frame.near.x - frame.far.x) / 2;
  return { n, place, x, half, left: Math.min(frame.far.x, frame.near.x), right: Math.max(frame.far.x, frame.near.x) };
}

/** The x (CSS px) where a thread drawn in a frame begins and ends over its runs: from the left of its first release's
 *  place to the right of its last's, within the field (a thread ends at the right edge of its last release). */
export function threadEnds(layout: LineageLayout, frame: FieldFrame, release: number): { left: number; right: number } {
  const { x, half, left, right } = releaseGrid(layout, frame);
  const k = layout.releases.indexOf(release);
  return { left: Math.max(left, x(k) - half), right: Math.min(right, x(k) + half) };
}

/** The curves of a layer: each fan's and each continuation into an id of another row, in the context's ink, opaque,
 *  one CSS px wide; none in a release gap narrower than `CURVE_ROOM`, and of one gap none whose two ends both stand
 *  within the row pitch of a curve drawn before it. Returns the continuations on their own rows (boundary x and row y,
 *  CSS px), whose ticks the layer draws. */
function drawCurves(
  context: CanvasRenderingContext2D,
  layout: LineageLayout,
  frame: FieldFrame,
  dpr: number,
  inks: Inks,
): [number, number][] {
  context.strokeStyle = css(inks.context);
  context.lineWidth = 1;
  const curve = new Path2D();
  const ticks: [number, number][] = [];
  const { n, x } = releaseGrid(layout, frame);
  const place = placer(frame);
  const every = lineSampling(layout, frame);
  const pitch = rowPitch(layout, frame);
  const drawnRow = (i: number) => (layout.rows[i] ?? -1) >= 0 && (layout.rows[i] ?? 0) % every === 0;
  const yOf = (i: number) => place(0, rowY(layout, i)).y;
  // The curves drawn of each gap, by their two ends' y (CSS px): a curve within the pitch of one of them is not drawn.
  const kept = new Map<number, [number, number][]>();
  for (let e = 0; e < layout.edgeGap.length; e++) {
    const a = layout.edgeIds[2 * e] ?? 0;
    const b = layout.edgeIds[2 * e + 1] ?? 0;
    const ka = layout.edgeGap[e] ?? 0;
    const kb = Math.round((layout.edges[e * EDGE_FLOATS + 2] ?? 0) * Math.max(1, n - 1));
    const ya = yOf(a);
    const yb = yOf(b);
    const boundary = (x(ka) + x(kb)) / 2;
    // A continuation on its row: the history tick on the boundary, in the gap between the two lines.
    if (!layout.edgeRole[e] && drawnRow(b) && Math.abs(ya - yb) < 1e-6) ticks.push([boundary, yb]);
    if (Math.abs(ya - yb) < 1e-6 || !drawnRow(a) || !drawnRow(b)) continue;
    if (Math.abs(x(kb) - x(ka)) < CURVE_ROOM) continue;
    const ends = kept.get(ka) ?? [];
    if (ends.some(([p, q]) => near(p, ya, pitch) && near(q, yb, pitch))) continue;
    ends.push([ya, yb]);
    kept.set(ka, ends);
    const x0 = x(ka) * dpr;
    const x1 = x(kb) * dpr;
    const y0 = rowTop(ya, dpr) + 0.5;
    const y1 = rowTop(yb, dpr) + 0.5;
    curve.moveTo(x0, y0);
    curve.bezierCurveTo((x0 + x1) / 2, y0, (x0 + x1) / 2, y1, x1, y1);
  }
  context.stroke(curve);
  return ticks;
}

/** One layer of a field drawn on a 2D context in device px (its transform the identity). */
function drawLayer(
  context: CanvasRenderingContext2D,
  layout: LineageLayout,
  frame: FieldFrame,
  dpr: number,
  inks: Inks,
  how: LayerHow,
) {
  const { n, place, x, half, left, right } = releaseGrid(layout, frame);
  const every = lineSampling(layout, frame);
  const pitch = rowPitch(layout, frame);
  const drawnRow = (i: number) => (layout.rows[i] ?? -1) >= 0 && (layout.rows[i] ?? 0) % every === 0;
  const yOf = (i: number) => place(0, rowY(layout, i)).y;
  // A line stops a CSS pixel short of a boundary inside the field, so that where one id ends and another begins on
  // its row a gap of two pixels says so (a continuation's tick stands in it).
  const inset = Math.max(1, Math.round(dpr));
  const line = (i: number) => {
    const top = rowTop(yOf(i), dpr);
    for (const [a, b] of runsAt(layout, i)) {
      const x0 = Math.round(Math.max(left, x(a) - half) * dpr) + (a > 0 ? inset : 0);
      const x1 = Math.round(Math.min(right, x(b) + half) * dpr) - (b < n - 1 ? inset : 0);
      if (x1 > x0) context.fillRect(x0, top, x1 - x0, 1);
    }
  };
  // The lines drawn, in the context's ink.
  context.fillStyle = css(inks.context);
  for (let i = 0; i < layout.shown; i++) if (drawnRow(i) && !how.strong.has(i)) line(i);
  // The curves, in the same ink, opaque; the continuations on their rows, for their ticks.
  const ticks = drawCurves(context, layout, frame, dpr, inks);
  // The strongest threads, over the others: 3 px of ink with 1 px of the ground on each side.
  for (const i of how.strong) {
    const top = rowTop(yOf(i), dpr);
    for (const [a, b] of runsAt(layout, i)) {
      const x0 = Math.round(Math.max(left, x(a) - half) * dpr);
      const x1 = Math.round(Math.min(right, x(b) + half) * dpr);
      context.fillStyle = css(inks.paper);
      context.fillRect(x0, top - Math.round(2 * dpr), x1 - x0, Math.round(5 * dpr));
      context.fillStyle = css(inks.ink);
      context.fillRect(x0, top - Math.round(dpr), x1 - x0, Math.round(3 * dpr));
    }
  }
  // The ticks of the history hue: each continuation on its boundary, each new version where the lines are far apart.
  if (!how.ticks) ticks.length = 0;
  const tick = Math.round(Math.max(2, Math.min(TICK, Math.floor(pitch) - 1)) * dpr);
  const full = Math.round(TICK * dpr);
  const width = Math.max(1, Math.round(dpr));
  context.fillStyle = css(inks.history);
  for (const [bx, by] of ticks)
    context.fillRect(Math.round(bx * dpr - width / 2), rowTop(by, dpr) - Math.floor(tick / 2), width, tick);
  if (how.ticks && pitch >= VERSION_PITCH)
    for (let d = 0; d < layout.dots.length / 2; d++) {
      const owner = layout.dotOwners[d] ?? -1;
      if (!drawnRow(owner)) continue;
      const p = place(layout.dots[2 * d] ?? 0, layout.dots[2 * d + 1] ?? 0);
      context.fillRect(Math.round(p.x * dpr - width / 2), rowTop(p.y, dpr) - Math.floor(full / 2), width, full);
    }
  // The knots: one disc of the event hue for each fan drawn, where its curves meet (on the id they leave, at its
  // release; on the id they reach, at its), with a ring of the ground.
  const radius = how.knot * dpr;
  for (const fan of fansDrawn(layout, frame, how.knot)) {
    const cx = x(fan.out ? fan.gap : fan.gap + 1) * dpr;
    const cy = rowTop(yOf(fan.hub), dpr) + 0.5;
    context.fillStyle = css(inks.paper);
    context.beginPath();
    context.arc(cx, cy, radius + dpr, 0, 2 * Math.PI);
    context.fill();
    context.fillStyle = css(inks.event);
    context.beginPath();
    context.arc(cx, cy, radius, 0, 2 * Math.PI);
    context.fill();
  }
}

/** The y fraction of an id's row (its rows never move; used for an id whose first release is not the graph's). */
function rowY(layout: LineageLayout, i: number): number {
  return ((layout.rows[i] ?? 0) + 0.5) / Math.max(1, layout.widest) - 0.5;
}

/** An id's runs of active releases, as release indices. */
function runsAt(layout: LineageLayout, i: number): [number, number][] {
  const out: [number, number][] = [];
  const index = new Map(layout.releases.map((r, k) => [r, k]));
  for (let r = layout.runStart[i] ?? 0; r < (layout.runStart[i + 1] ?? 0); r += 2) {
    const a = index.get(layout.runs[r] ?? Number.NaN);
    const b = index.get(layout.runs[r + 1] ?? Number.NaN);
    if (a !== undefined && b !== undefined) out.push([a, b]);
  }
  return out;
}

/** The rows of a family drawn when it is lifted: the id lifted, and of its relatives each whose row stands at least
 *  the frame's row pitch from every row kept before it (`rowPitch`), so that relatives on neighbouring rows never pile
 *  into a bar. */
export function liftRows(layout: LineageLayout, frame: FieldFrame, id: number): number[] {
  const first = layout.familyOf[2 * id] ?? id;
  const last = layout.familyOf[2 * id + 1] ?? id;
  const pitch = rowPitch(layout, frame);
  const place = placer(frame);
  const kept: number[] = [place(0, rowY(layout, id)).y];
  const out = [id];
  for (let i = first; i <= last; i++) {
    if (i === id) continue;
    const y = place(0, rowY(layout, i)).y;
    // An id on a kept row itself follows that row's id in time (a row holds one id at a release): it is kept too.
    if (kept.some((v) => Math.abs(v - y) > 1e-6 && near(v, y, pitch))) continue;
    kept.push(y);
    out.push(i);
  }
  return out;
}

/** The family of a lifted id drawn over a field: its relatives (`liftRows`) hairlines of the lines' weight in ink, one
 *  device row each, and the id lifted the strongest thread (3 px of ink with 1 px of the ground on each side). */
function drawLift(
  context: CanvasRenderingContext2D,
  layout: LineageLayout,
  frame: FieldFrame,
  dpr: number,
  inks: Inks,
  id: number,
) {
  const { place, x, half, left, right } = releaseGrid(layout, frame);
  for (const i of liftRows(layout, frame, id)) {
    const top = rowTop(place(0, rowY(layout, i)).y, dpr);
    for (const [a, b] of runsAt(layout, i)) {
      const x0 = Math.round(Math.max(left, x(a) - half) * dpr);
      const x1 = Math.round(Math.min(right, x(b) + half) * dpr);
      if (x1 <= x0) continue;
      if (i === id) {
        context.fillStyle = css(inks.paper);
        context.fillRect(x0, top - Math.round(2 * dpr), x1 - x0, Math.round(5 * dpr));
        context.fillStyle = css(inks.ink);
        context.fillRect(x0, top - Math.round(dpr), x1 - x0, Math.round(3 * dpr));
      } else {
        context.fillStyle = css(inks.ink);
        context.fillRect(x0, top, x1 - x0, 1);
      }
    }
  }
}

/** A canvas sized for a field: its backing store `width` × `height` device px, its box `w` × `h` CSS px whatever the
 *  page's style says, so that the box is never the backing store's size and a hairline is one device pixel. */
function sizeCanvas(canvas: HTMLCanvasElement, w: number, h: number, width: number, height: number): void {
  canvas.width = width;
  canvas.height = height;
  canvas.style.width = `${String(w)}px`;
  canvas.style.height = `${String(h)}px`;
}

/** Where a field's layers stand: each layer's frame (in the order of the layers), and the frame of the time axis they
 *  share, along which the reveal runs (for one layer, its own frame). */
export interface FieldPlace {
  frames: readonly FieldFrame[];
  axis: FieldFrame;
}

/** How a field is to be drawn: under reduced motion (at once); ids drawn as the strongest thread (a layer's, for one
 *  layer); the radius of a knot (CSS px); what is told when its first pixels are on its canvas, and when its canvas
 *  changes. */
export interface FieldOptions {
  reduced: boolean;
  strong?: readonly number[];
  knot?: number;
  /** Whether the ticks of the history hue are drawn (a figure whose Key names none draws none). */
  ticks?: boolean;
  painted?: () => void;
  changed?: () => void;
}

/** The lineage field's picture (`Picture` of `figure/canvas.ts`). `setPointer` takes the id whose family is lifted. */
export type Field = Picture<FieldFrame>;

/** The fields of several graphs in one canvas (Explore's graphs), each a band on one release axis (`bandsPlace`). */
export type Bands = Picture<FieldPlace>;

/** The reveal of a field along time, once (a figure without a path draws along time in 900 ms). */
const REVEAL_MS = 900;
/** The knot's radius on a field (CSS px), and on a band of Explore's graphs. */
export const KNOT = 2;
export const BAND_KNOT = 1.5;

/** A field: one layer in one frame (an organism's History field). */
export function createField(canvas: HTMLCanvasElement, layout: LineageLayout, options: FieldOptions): Field {
  return fieldPicture<FieldFrame>(canvas, [layout], options, (f) => ({ frames: [f], axis: f }));
}

/** The fields of several graphs, each a band of one canvas on one release axis; one picture, one reveal. */
export function createBands(
  canvas: HTMLCanvasElement,
  layouts: readonly LineageLayout[],
  options: FieldOptions,
): Bands {
  return fieldPicture<FieldPlace>(canvas, layouts, { knot: BAND_KNOT, ...options }, (place) => place);
}

/** A strip of a field (an organism's strip, the 404's ended thread), any height. */
export type Strip = Field;

export function createStrip(canvas: HTMLCanvasElement, layout: LineageLayout, options: FieldOptions): Strip {
  return createField(canvas, layout, options);
}

/** The horizontal shift that takes place `a` to place `b` (0 the same to within `tolerance`; null not a shift). */
function shiftOf(a: FieldPlace, b: FieldPlace, tolerance: number): boolean {
  const frames = [a.axis, ...a.frames];
  const others = [b.axis, ...b.frames];
  if (frames.length !== others.length) return false;
  const near = (p: number, q: number) => Math.abs(p - q) < tolerance;
  return frames.every((f, i) => {
    const g = others[i];
    return (
      g !== undefined &&
      near(g.far.x, f.far.x) &&
      near(g.near.x, f.near.x) &&
      near(g.far.top, f.far.top) &&
      near(g.far.bottom, f.far.bottom) &&
      near(g.near.top, f.near.top) &&
      near(g.near.bottom, f.near.bottom)
    );
  });
}

/** The picture of layers on a 2D canvas: drawn to a canvas of its own, shown along time once, held. */
function fieldPicture<P>(
  canvas: HTMLCanvasElement,
  layers: readonly LineageLayout[],
  options: FieldOptions,
  placeOf: (place: P) => FieldPlace,
): Picture<P> {
  const context = canvas.getContext("2d");
  const held = document.createElement("canvas");
  const strong = new Set(options.strong ?? []);
  let size: { w: number; h: number; place: FieldPlace } | null = null;
  let inks: Inks = LIGHT_INKS;
  let inked = false;
  let lift = -1;
  let job = 0;
  let ended = false;
  let told = false;
  let revealed = options.reduced;
  let painted = 0;
  const media = typeof window.matchMedia === "function" ? window.matchMedia("print") : null;
  let printing = false;
  const stop = () => {
    if (job) cancelAnimationFrame(job);
    job = 0;
  };
  /** The drawing made again on the canvas of its own, at this size, in these inks. */
  function draw(): { width: number; height: number; dpr: number } | null {
    if (!size) return null;
    const { dpr, width, height } = devicePixels(size.w, size.h);
    const print = printing || (media?.matches ?? false);
    held.width = width;
    held.height = height;
    const into = held.getContext("2d");
    if (!into) return null;
    layers.forEach((layout, i) => {
      const frame = size?.place.frames[i];
      if (frame)
        drawLayer(into, layout, frame, dpr, print ? PRINT_INKS : inks, {
          strong: layers.length === 1 ? strong : new Set(),
          knot: options.knot ?? KNOT,
          ticks: options.ticks ?? true,
        });
    });
    return { width, height, dpr };
  }
  /** The drawing held shown on the page's canvas up to `share` of the time axis, the lifted family over it. */
  function show(share: number) {
    if (!context || !size) return;
    const { dpr, width, height } = devicePixels(size.w, size.h);
    if (canvas.width !== width || canvas.height !== height) sizeCanvas(canvas, size.w, size.h, width, height);
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, width, height);
    const axis = size.place.axis;
    const to = share >= 1 ? width : Math.round((axis.far.x + (axis.near.x - axis.far.x) * share) * dpr);
    if (to > 0) context.drawImage(held, 0, 0, to, height, 0, 0, to, height);
    if (lift >= 0 && share >= 1) {
      const layer = Math.floor(lift / LIFT_STRIDE);
      const layout = layers[layer];
      const frame = size.place.frames[layer];
      if (layout && frame) drawLift(context, layout, frame, dpr, inks, lift % LIFT_STRIDE);
    }
    if (!told) {
      told = true;
      options.painted?.();
    }
  }
  function paint() {
    if (!context || ended || !size) return;
    stop();
    const made = draw();
    if (!made) return;
    if (canvas.width !== made.width || canvas.height !== made.height)
      sizeCanvas(canvas, size.w, size.h, made.width, made.height);
    const print = printing || (media?.matches ?? false);
    if (revealed || print) {
      show(1);
      return;
    }
    let began = -1;
    const step = (now: number) => {
      job = 0;
      if (ended) return;
      if (began < 0) began = now;
      const share = Math.min(1, (now - began) / REVEAL_MS);
      show(1 - (1 - share) ** 3);
      if (share < 1) job = requestAnimationFrame(step);
      else revealed = true;
    };
    job = requestAnimationFrame(step);
  }
  const toPrint = () => {
    printing = true;
    paint();
  };
  const fromPrint = () => {
    printing = false;
    paint();
  };
  const onMedia = (event: MediaQueryListEvent) => {
    if (event.matches) toPrint();
    else fromPrint();
  };
  window.addEventListener("beforeprint", toPrint);
  window.addEventListener("afterprint", fromPrint);
  media?.addEventListener("change", onMedia);
  return {
    mode: "canvas2d",
    element: canvas,
    moving: false,
    resize(w, h, p) {
      // A field given no size (its tab hidden) is not drawn: the drawing it holds stays for its return.
      if (w < 1 || h < 1) return;
      const place = placeOf(p);
      // The same backing store and the same place to within half a device pixel: nothing the drawing could show.
      const now = devicePixels(w, h);
      const was = size ? devicePixels(size.w, size.h) : null;
      const same =
        size !== null &&
        was?.width === now.width &&
        was.height === now.height &&
        shiftOf(size.place, place, 0.5 / now.dpr);
      size = { w, h, place };
      if (!same) paint();
    },
    setColours(c) {
      if (inked && JSON.stringify(c) === JSON.stringify(inks)) return;
      inks = c;
      inked = true;
      paint();
    },
    setPointer(_p, id) {
      if (options.reduced || id === lift) return id;
      lift = id;
      if (revealed) show(1);
      return id;
    },
    setRunning: () => undefined,
    stats: () => ({ frames: painted, meanFrameMs: 0, meanDrawMs: 0 }),
    work: () => null,
    drawAt: () => undefined,
    destroy() {
      ended = true;
      stop();
      painted++;
      window.removeEventListener("beforeprint", toPrint);
      window.removeEventListener("afterprint", fromPrint);
      media?.removeEventListener("change", onMedia);
    },
  };
}

/** Whether a graph's releases are consecutive numbers, as Ensembl numbers its releases and as the layout spaces
 *  them (evenly). */
function consecutive(releases: readonly number[]): boolean {
  return releases.every((r, k) => k === 0 || r === (releases[k - 1] ?? r) + 1);
}

/** The places of bands on one release axis (`createBands`): the axis runs from release `first` at `left` to `last` at
 *  `right` (CSS px); each band from its graph's first release to its last, between its own `top` and `bottom`, so that
 *  a graph that begins later begins further right. A graph whose releases are not consecutive could not be set on
 *  the shared axis truly; it is refused (an error), never drawn misplaced. */
export function bandsPlace(
  axis: { left: number; right: number; first: number; last: number },
  bands: readonly { releases: readonly number[]; top: number; bottom: number }[],
): FieldPlace {
  const span = Math.max(1, axis.last - axis.first);
  const xOf = (release: number) => axis.left + ((axis.right - axis.left) * (release - axis.first)) / span;
  const frames = bands.map((band) => {
    if (!consecutive(band.releases)) throw new Error("A graph's releases are not consecutive.");
    const first = band.releases[0] ?? axis.first;
    const last = band.releases[band.releases.length - 1] ?? first;
    return flatFrame(xOf(first), xOf(last), band.top, band.bottom);
  });
  const tops = bands.map((b) => b.top);
  const bottoms = bands.map((b) => b.bottom);
  return { frames, axis: flatFrame(axis.left, axis.right, Math.min(0, ...tops), Math.max(0, ...bottoms)) };
}

/** The id of a layout under a point (CSS px) of its frame, or -1: the field's own picking (`idAt`). */
export function pickAt(layout: LineageLayout, frame: FieldFrame, p: Point): number {
  const at = fieldAt(frame, p.x, p.y);
  const inside = at.x >= 0 && at.x <= 1 && Math.abs(at.y) <= 0.5;
  return inside ? idAt(layout, at.x, at.y) : -1;
}

/** The band and the id under a point of bands (null: none). */
export function bandAt(
  place: FieldPlace,
  layouts: readonly LineageLayout[],
  p: Point,
): { band: number; id: number } | null {
  for (let band = 0; band < layouts.length; band++) {
    const frame = place.frames[band];
    const layout = layouts[band];
    if (!frame || !layout || p.y < frame.far.top || p.y > frame.far.bottom) continue;
    const id = pickAt(layout, frame, p);
    return id >= 0 ? { band, id } : null;
  }
  return null;
}

/** What `Bands.setPointer` takes to lift a band's id (its family drawn in full ink). */
const LIFT_STRIDE = 1 << 20;
export const bandLift = (band: number, id: number): number => band * LIFT_STRIDE + id;
