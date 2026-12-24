// The strip of the 404's ended thread: the layout of lib/site/lineageLayout.ts on a 2D canvas, the same in both themes
// and at every device pixel ratio:
// - each gene id a level hairline of the context's ink on its own row for its whole life, one device pixel on a whole
//   device row, a CSS pixel short of each boundary inside the strip (where one id ends and another begins on a row, a
//   gap of two); where the strip holds more rows than it has room for, one row in `k` is drawn (`lineSampling`: rows a
//   pitch of 4 CSS pixels or more apart, the same rows at every device pixel ratio);
// - each split or merge of Ensembl's mapping (a fan) its curves in the same ink, opaque, so that curves on one another
//   never add up, and one knot: a disc of the event hue where they meet (on the id they leave, at its release; on the
//   id they reach, at its), with a ring of the ground; an id continued by one other on another row a curve alone. A
//   release gap narrower than 8 CSS px draws neither, and of the curves of one gap none runs within the line pitch of
//   one drawn before it;
// - one thread the strongest, over the others: 3 px of ink with 1 px of the ground on each side.
// For print it is drawn again at once in dark ink on white.
import type { LineageLayout } from "../lib/site/lineageLayout";
import { devicePixels, type Inks, type Rgb } from "./figure/canvas";

/** Where the strip lies in its canvas, CSS px: its first release at `left`, its last at `right`, its rows between
 *  `top` and `bottom`. */
export interface StripFrame {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** The CSS pixels between two lines drawn, at least: the same rows at every device pixel ratio, the ratio changing the
 *  hairline's sharpness and nothing else. */
const LINE_PITCH = 4;
/** The knot's radius (CSS px). */
const KNOT = 2;
/** The CSS pixels a release gap needs for its curves (and a fan's knot) to be drawn. */
const CURVE_ROOM = 8;

/** The y (CSS px) of an id's row. */
export function rowY(layout: LineageLayout, frame: StripFrame, id: number): number {
  return frame.top + ((frame.bottom - frame.top) * ((layout.rows[id] ?? 0) + 0.5)) / layout.widest;
}

/** The x (CSS px) of a release's centre, by its index, and the half width of a release. */
function releaseGrid(layout: LineageLayout, { left, right }: StripFrame) {
  const n = layout.releases.length;
  const x = (k: number) => left + (right - left) * (n > 1 ? k / (n - 1) : 0.5);
  return { n, x, half: (right - left) / (n > 1 ? 2 * (n - 1) : 2) };
}

/** The x (CSS px) of the left and the right edge of a release's place, within the strip: a thread ends at the right
 *  edge of its last release. */
export function threadEnds(layout: LineageLayout, frame: StripFrame, release: number): { left: number; right: number } {
  const { x, half } = releaseGrid(layout, frame);
  const k = layout.releases.indexOf(release);
  return { left: Math.max(frame.left, x(k) - half), right: Math.min(frame.right, x(k) + half) };
}

/** One in how many of a layout's rows a frame draws (`LINE_PITCH`): the rows per 4 CSS pixels of the strip's height,
 *  rounded up (1: every row). */
export function lineSampling(layout: LineageLayout, { top, bottom }: StripFrame): number {
  return Math.max(1, Math.ceil((layout.widest * LINE_PITCH) / Math.max(1, bottom - top)));
}

/** The device px where a row is drawn: the top of the one device row its hairline fills. */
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
 *  two or more (in). */
function fansOf(layout: LineageLayout): Fan[] {
  const fans = new Map<string, Fan>();
  const add = (hub: number, other: number, gap: number, out: boolean) => {
    const key = `${String(out)}|${String(hub)}|${String(gap)}`;
    const fan = fans.get(key) ?? { hub, gap, out, others: [] };
    fan.others.push(other);
    fans.set(key, fan);
  };
  for (const { source, target, from, fan } of layout.edges) {
    if (!fan) continue;
    add(source, target, from, true);
    add(target, source, from, false);
  }
  return [...fans.values()].filter((f) => f.others.length > 1);
}

/** The fans a frame draws, whole or not at all: those whose hub's row and at least one other id's row are drawn, in a
 *  release gap wide enough for their curves (`CURVE_ROOM`), so that a knot always stands where curves meet; and of
 *  those in one gap, the largest first, each whose knot stands clear of every knot kept before it (its disc and ring
 *  apart, `KNOT`), so that knots never touch. */
function fansDrawn(layout: LineageLayout, frame: StripFrame, drawnRow: (id: number) => boolean): Fan[] {
  const { half } = releaseGrid(layout, frame);
  if (2 * half < CURVE_ROOM) return [];
  const apart = 2 * (KNOT + 1) + 1;
  const kept = new Map<number, number[]>();
  return fansOf(layout)
    .filter((f) => drawnRow(f.hub) && f.others.some(drawnRow))
    .sort((p, q) => q.others.length - p.others.length || p.hub - q.hub)
    .filter((fan) => {
      const y = rowY(layout, frame, fan.hub);
      const ys = kept.get(fan.gap) ?? [];
      if (ys.some((v) => Math.abs(v - y) < apart)) return false;
      kept.set(fan.gap, [...ys, y]);
      return true;
    });
}

/** The inks before the page has given its own. */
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

/** The curves between ids of two rows, in the context's ink, opaque, one device px wide; none in a release gap narrower
 *  than `CURVE_ROOM`, and of one gap none whose two ends both stand within the row pitch of a curve drawn before it. */
function drawCurves(
  context: CanvasRenderingContext2D,
  layout: LineageLayout,
  frame: StripFrame,
  dpr: number,
  drawnRow: (id: number) => boolean,
) {
  const { x } = releaseGrid(layout, frame);
  const pitch = (lineSampling(layout, frame) * (frame.bottom - frame.top)) / layout.widest;
  const near = (a: number, b: number) => Math.abs(a - b) < pitch - 1e-6;
  const curve = new Path2D();
  // The curves drawn of each gap, by their two ends' y.
  const kept = new Map<number, [number, number][]>();
  for (const { source, target, from, to } of layout.edges) {
    const ya = rowY(layout, frame, source);
    const yb = rowY(layout, frame, target);
    if (layout.rows[source] === layout.rows[target] || !drawnRow(source) || !drawnRow(target)) continue;
    if (Math.abs(x(to) - x(from)) < CURVE_ROOM) continue;
    const ends = kept.get(from) ?? [];
    if (ends.some(([p, q]) => near(p, ya) && near(q, yb))) continue;
    kept.set(from, [...ends, [ya, yb]]);
    const x0 = x(from) * dpr;
    const x1 = x(to) * dpr;
    const y0 = rowTop(ya, dpr) + 0.5;
    const y1 = rowTop(yb, dpr) + 0.5;
    curve.moveTo(x0, y0);
    curve.bezierCurveTo((x0 + x1) / 2, y0, (x0 + x1) / 2, y1, x1, y1);
  }
  context.lineWidth = 1;
  context.stroke(curve);
}

/** The strip drawn on a 2D context in device px (its transform the identity). */
function drawStrip(
  context: CanvasRenderingContext2D,
  layout: LineageLayout,
  frame: StripFrame,
  dpr: number,
  inks: Inks,
  strong: number,
) {
  const { n, x, half } = releaseGrid(layout, frame);
  const every = lineSampling(layout, frame);
  const drawnRow = (id: number) => (layout.rows[id] ?? -1) >= 0 && (layout.rows[id] ?? 0) % every === 0;
  const from = (k: number) => Math.round(Math.max(frame.left, x(k) - half) * dpr);
  const to = (k: number) => Math.round(Math.min(frame.right, x(k) + half) * dpr);
  // A line stops a CSS pixel short of a boundary inside the strip, so that where one id ends and another begins on its
  // row a gap of two pixels says so.
  const inset = Math.max(1, Math.round(dpr));
  context.fillStyle = css(inks.context);
  context.strokeStyle = css(inks.context);
  layout.runs.forEach((runs, id) => {
    if (!drawnRow(id) || id === strong) return;
    const top = rowTop(rowY(layout, frame, id), dpr);
    for (const [a, b] of runs) {
      const x0 = from(a) + (a > 0 ? inset : 0);
      const x1 = to(b) - (b < n - 1 ? inset : 0);
      if (x1 > x0) context.fillRect(x0, top, x1 - x0, 1);
    }
  });
  drawCurves(context, layout, frame, dpr, drawnRow);
  const top = rowTop(rowY(layout, frame, strong), dpr);
  for (const [a, b] of layout.runs[strong] ?? []) {
    context.fillStyle = css(inks.paper);
    context.fillRect(from(a), top - Math.round(2 * dpr), to(b) - from(a), Math.round(5 * dpr));
    context.fillStyle = css(inks.ink);
    context.fillRect(from(a), top - Math.round(dpr), to(b) - from(a), Math.round(3 * dpr));
  }
  for (const fan of fansDrawn(layout, frame, drawnRow)) {
    const cx = x(fan.out ? fan.gap : fan.gap + 1) * dpr;
    const cy = rowTop(rowY(layout, frame, fan.hub), dpr) + 0.5;
    const disc = (ink: Rgb, radius: number) => {
      context.fillStyle = css(ink);
      context.beginPath();
      context.arc(cx, cy, radius, 0, 2 * Math.PI);
      context.fill();
    };
    disc(inks.paper, (KNOT + 1) * dpr);
    disc(inks.event, KNOT * dpr);
  }
}

/** The strip on its canvas: drawn once it has a size and its inks, again at once at a change of either. */
export interface Strip {
  resize(width: number, height: number, frame: StripFrame): void;
  setColours(inks: Inks): void;
  destroy(): void;
}

/** Whether two frames are the same place, to within `tolerance` CSS px. */
const samePlace = (a: StripFrame, b: StripFrame, tolerance: number) =>
  (["left", "right", "top", "bottom"] as const).every((side) => Math.abs(a[side] - b[side]) < tolerance);

/** The strip of `layout` with the thread `strong` the strongest; `painted` is told when it is first drawn. */
export function createStrip(
  canvas: HTMLCanvasElement,
  layout: LineageLayout,
  { strong, painted }: { strong: number; painted: () => void },
): Strip {
  const context = canvas.getContext("2d");
  const media = typeof window.matchMedia === "function" ? window.matchMedia("print") : null;
  let size: { w: number; h: number; frame: StripFrame } | null = null;
  let inks: Inks = LIGHT_INKS;
  let printing = false;
  let told = false;
  function paint() {
    if (!context || !size) return;
    const { dpr, width, height } = devicePixels(size.w, size.h);
    // Its box is its size in CSS px whatever the page's style says, so that a hairline is one device pixel.
    canvas.width = width;
    canvas.height = height;
    canvas.style.width = `${String(size.w)}px`;
    canvas.style.height = `${String(size.h)}px`;
    drawStrip(context, layout, size.frame, dpr, printing || media?.matches ? PRINT_INKS : inks, strong);
    if (told) return;
    told = true;
    painted();
  }
  const print = (on: boolean) => () => {
    printing = on;
    paint();
  };
  const toPrint = print(true);
  const fromPrint = print(false);
  const onMedia = (event: MediaQueryListEvent) => {
    print(event.matches)();
  };
  window.addEventListener("beforeprint", toPrint);
  window.addEventListener("afterprint", fromPrint);
  media?.addEventListener("change", onMedia);
  return {
    resize(w, h, frame) {
      if (w < 1 || h < 1) return;
      const now = devicePixels(w, h);
      // The same backing store and the same place to within half a device pixel: nothing the drawing could show.
      const same =
        size !== null &&
        canvas.width === now.width &&
        canvas.height === now.height &&
        samePlace(size.frame, frame, 0.5 / now.dpr);
      size = { w, h, frame };
      if (!same) paint();
    },
    setColours(c) {
      inks = c;
      paint();
    },
    destroy() {
      window.removeEventListener("beforeprint", toPrint);
      window.removeEventListener("afterprint", fromPrint);
      media?.removeEventListener("change", onMedia);
    },
  };
}
