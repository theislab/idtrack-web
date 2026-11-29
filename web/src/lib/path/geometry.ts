// The small geometry of the path drawing (lib/path/layout.ts): the one curve that parts a thread from one lane to the
// next, boxes and their overlaps, and lines on whole device pixels. Pure: the layout and its tests share it.

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export type Point = [number, number];

/** Two decimals: what a drawing writes into its paths. */
export const f = (n: number): string => String(Math.round(n * 100) / 100);

/** The parting curve between (x0, y0) and (x1, y1): one cubic, level at both ends, through its middle. */
export function curve(x0: number, y0: number, x1: number, y1: number): string {
  const m = (x0 + x1) / 2;
  return `C${f(m)},${f(y0)} ${f(m)},${f(y1)} ${f(x1)},${f(y1)}`;
}

/** Points along the parting curve (for the boxes a line covers). */
export function curvePoints(x0: number, y0: number, x1: number, y1: number, n = 12): Point[] {
  const m = (x0 + x1) / 2;
  const out: Point[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    const x = u * u * u * x0 + 3 * u * u * t * m + 3 * u * t * t * m + t * t * t * x1;
    const y = u * u * u * y0 + 3 * u * u * t * y0 + 3 * u * t * t * y1 + t * t * t * y1;
    out.push([x, y]);
  }
  return out;
}

/** The angle of the parting curve at its middle (radians; 0 level). */
export function curveAngle(width: number, rise: number): number {
  if (!(Math.abs(width) > 0)) return rise === 0 ? 0 : Math.sign(rise) * (Math.PI / 2);
  return Math.atan2(2 * rise, Math.abs(width));
}

export function overlaps(a: Box, b: Box, gap = 0): boolean {
  return a.x0 < b.x1 + gap && b.x0 < a.x1 + gap && a.y0 < b.y1 + gap && b.y0 < a.y1 + gap;
}

export function grow(b: Box, by: number): Box {
  return { x0: b.x0 - by, y0: b.y0 - by, x1: b.x1 + by, y1: b.y1 + by };
}

export function boxAround(x: number, y: number, rx: number, ry = rx): Box {
  return { x0: x - rx, y0: y - ry, x1: x + rx, y1: y + ry };
}

const bounds = new WeakMap<readonly Point[], Box>();

/** The box of a polyline (kept: a line is asked about many boxes). */
function boundsOf(points: readonly Point[]): Box {
  const known = bounds.get(points);
  if (known) return known;
  const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const [x, y] of points) {
    b.x0 = Math.min(b.x0, x);
    b.y0 = Math.min(b.y0, y);
    b.x1 = Math.max(b.x1, x);
    b.y1 = Math.max(b.y1, y);
  }
  bounds.set(points, b);
  return b;
}

/** Whether a polyline of a stroke `width` touches a box. */
export function lineTouches(points: readonly Point[], width: number, box: Box): boolean {
  const half = width / 2;
  if (!overlaps(grow(boundsOf(points), half), box)) return false;
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (!a || !b) continue;
    const seg = {
      x0: Math.min(a[0], b[0]) - half,
      y0: Math.min(a[1], b[1]) - half,
      x1: Math.max(a[0], b[0]) + half,
      y1: Math.max(a[1], b[1]) + half,
    };
    if (!overlaps(seg, box)) continue;
    // A segment's box can touch a box its line misses (a slanted line past a corner): sample the segment finely.
    const n = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.5));
    for (let k = 0; k <= n; k++) {
      const x = a[0] + ((b[0] - a[0]) * k) / n;
      const y = a[1] + ((b[1] - a[1]) * k) / n;
      if (x + half > box.x0 && x - half < box.x1 && y + half > box.y0 && y - half < box.y1) return true;
    }
  }
  return false;
}

/** A level or upright line's centre placed so that both its edges fall on device pixels: a width of an odd number of
 *  device pixels on a half pixel, an even one on a whole pixel. */
export function snap(v: number, width: number, dpr: number): number {
  const device = Math.max(1, Math.round(width * dpr));
  return device % 2 === 1 ? (Math.floor(v * dpr) + 0.5) / dpr : Math.round(v * dpr) / dpr;
}

/** A stroke's width on whole device pixels (at least one): the three weights stay three. */
export function deviceWidth(width: number, dpr: number): number {
  return Math.max(1, Math.round(width * dpr)) / dpr;
}
