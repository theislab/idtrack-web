// The path of a history on a 2D canvas over the disc (lib/hero/course.ts says where it goes and when the pen passes):
// drawn anew at every frame as far as the pen has come, so that a moment is the same however it was come to, by the page
// or by the pen's own thread (./pen.ts). At rest nothing is drawn.
import { PATH, type Course, type Spot, type Strand } from "../../lib/hero/course";
import type { Size } from "../../lib/hero/rings";
import { css, type Inks } from "../figure/canvas";

/** The strokes of the path at a size of the disc: its line, the ground that parts the rings under it, a
 *  mark's outline, the dash of a successor by transcripts and the dot of an inferred
 *  link (lib/life/marks.ts), a change of name across it. */
const STROKES: Record<Size, { line: number; casing: number; edge: number; dash: number[]; dot: number; post: number }> =
  {
    small: { line: 1.5, casing: 5, edge: 1.25, dash: [4, 2.5], dot: 3.2, post: 4.5 },
    page: { line: 3, casing: 7, edge: 1.5, dash: [7, 4], dot: 5, post: 8 },
    large: { line: 3, casing: 7, edge: 1.5, dash: [7, 4], dot: 5, post: 10 },
  };

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** The part of a strand the pen has passed, as the context's path; false where there is none. */
function trace(ctx: Context, { x, y, at }: Strand, pen: number): boolean {
  if (pen <= (at[0] ?? 0)) return false;
  ctx.beginPath();
  ctx.moveTo(x[0] ?? 0, y[0] ?? 0);
  for (let i = 1; i < x.length; i++) {
    const [a = 0, b = 0, x1 = 0, y1 = 0] = [at[i - 1], at[i], x[i], y[i]];
    if (b > pen) {
      const [x0 = 0, y0 = 0] = [x[i - 1], y[i - 1]];
      const share = (pen - a) / (b - a);
      ctx.lineTo(x0 + (x1 - x0) * share, y0 + (y1 - y0) * share);
      break;
    }
    ctx.lineTo(x1, y1);
  }
  return true;
}

/** How much of a mark stands: it comes over so many px of the way once the pen has passed it. */
const COMES = 14;
const shown = (spot: Spot, pen: number): number => Math.max(0, Math.min(1, (pen - spot.at) / COMES));

/** The pen's place at which everything of a path stands. */
export const wholeOf = (course: Course): number => course.length + COMES;

/** Draw a path as far as the pen has come (`Course.length`, CSS px of its way), about the canvas's origin. */
function drawPath(ctx: Context, course: Course, pen: number, size: Size, inks: Inks): void {
  const s = STROKES[size];
  const { mark } = PATH[size];
  const [paper, history, event] = [css(inks.paper), css(inks.history), css(inks.event)];
  ctx.lineJoin = "round";
  ctx.lineCap = "butt";
  for (const strand of course.strands) {
    if (!trace(ctx, strand, pen)) continue;
    ctx.lineWidth = s.casing;
    ctx.strokeStyle = paper;
    ctx.stroke();
  }
  for (const strand of course.strands) {
    if (!trace(ctx, strand, pen)) continue;
    ctx.lineWidth = s.line;
    ctx.strokeStyle = history;
    if (strand.by === "transcripts") ctx.setLineDash(s.dash);
    else if (strand.by === "inferred") {
      ctx.setLineDash([0.1, s.dot]);
      ctx.lineCap = "round";
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineCap = "butt";
  }
  /** A stroke across the path. */
  const across = (spot: Spot, half: number, width: number, ink: string) => {
    const alpha = shown(spot, pen);
    if (!alpha) return;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = width;
    ctx.strokeStyle = ink;
    ctx.beginPath();
    const [dx, dy] = [half * Math.cos(spot.angle), half * Math.sin(spot.angle)];
    ctx.moveTo(spot.x - dx, spot.y - dy);
    ctx.lineTo(spot.x + dx, spot.y + dy);
    ctx.stroke();
    ctx.globalAlpha = 1;
  };
  for (const v of course.versions) across(v, s.line, s.edge, paper);
  for (const r of course.renames) across(r, s.post, s.edge, history);
  const disc = (spot: Spot, radius: number, fill: string, stroke: string) => {
    const alpha = shown(spot, pen);
    if (!alpha) return;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(spot.x, spot.y, radius, 0, 2 * Math.PI);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = s.edge;
    ctx.strokeStyle = stroke;
    ctx.stroke();
    ctx.globalAlpha = 1;
  };
  for (const e of course.events) disc(e, mark, event, paper);
  disc(course.start, mark, paper, history);
  for (const end of course.ends) {
    const alpha = shown(end, pen);
    if (!alpha) continue;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(end.x, end.y);
    ctx.rotate(end.angle);
    ctx.fillStyle = end.text === null ? paper : history;
    ctx.strokeStyle = end.text === null ? history : paper;
    ctx.lineWidth = s.edge;
    ctx.beginPath();
    ctx.rect(-mark, -mark, 2 * mark, 2 * mark);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

/** A path to be drawn about the middle of a square canvas: the canvas's side in device pixels, how many of them a CSS
 *  px is, the disc's size and the theme's inks. */
export interface PathDrawing {
  course: Course;
  width: number;
  dpr: number;
  size: Size;
  inks: Inks;
}

/** Take away what a path's canvas shows. */
export function clearPath(canvas: HTMLCanvasElement | OffscreenCanvas): Context | null {
  const ctx: Context | null = canvas.getContext("2d");
  ctx?.setTransform(1, 0, 0, 1, 0, 0);
  ctx?.clearRect(0, 0, canvas.width, canvas.height);
  return ctx;
}

/** Draw a path in its canvas as far as the pen has come. */
export function paintPath(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  { course, width, dpr, size, inks }: PathDrawing,
  pen: number,
): void {
  if (canvas.width !== width || canvas.height !== width) {
    canvas.width = width;
    canvas.height = width;
  }
  const ctx = clearPath(canvas);
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, width / 2, width / 2);
  drawPath(ctx, course, pen, size, inks);
}
