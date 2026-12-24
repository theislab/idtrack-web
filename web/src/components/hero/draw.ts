// The disc of the home's picture on a 2D canvas: the marks of lib/hero/rings.ts and nothing else. A mark once drawn
// stands, so the entrance only adds: a frame draws what has grown since the frame before it (a few hundred strokes at
// most), and at rest nothing is drawn at all. The finished drawing is then made once more as a whole, in the order a
// still has, so that what stands does not depend on how it came.
import {
  lineOf,
  marksAt,
  radiusOf,
  ringTime,
  RUNS,
  runOf,
  strokesOf,
  type Disc,
  type RingsModel,
  type Run,
} from "../../lib/hero/rings";
import { css, devicePixels, type Inks } from "../figure/canvas";

/** The ink of each run. */
function inkOf(inks: Inks, run: Run): string {
  return css(run === "created" ? inks.ink : run === "retired" ? inks.context : inks.event);
}

export interface DiscDrawing {
  /** The disc's marks in a square canvas of `side` CSS px about its centre, whole. */
  still(model: RingsModel, disc: Disc, side: number, inks: Inks): void;
  /** The same `t` seconds into the entrance, added to what the last call drew (`still` begins it anew). */
  grow(model: RingsModel, disc: Disc, side: number, inks: Inks, t: number): void;
}

export function drawingOn(canvas: HTMLCanvasElement): DiscDrawing {
  const ctx = canvas.getContext("2d");
  /** What the entrance has drawn: the rings standing, and of each ring's runs the marks. */
  let rings = 0;
  let marks: Record<Run, number>[] = [];
  let runs: Record<Run, Float32Array>[] = [];

  const begin = (model: RingsModel, disc: Disc, side: number) => {
    const { dpr, width } = devicePixels(side, side);
    if (canvas.width !== width || canvas.height !== width) {
      canvas.width = width;
      canvas.height = width;
    }
    ctx?.setTransform(1, 0, 0, 1, 0, 0);
    ctx?.clearRect(0, 0, width, width);
    ctx?.setTransform(dpr, 0, 0, dpr, width / 2, width / 2);
    rings = 0;
    marks = model.rings.map(() => ({ fans: 0, retired: 0, created: 0 }));
    runs = model.rings.map((_, k) => ({
      fans: runOf(model, disc, k, "fans"),
      retired: runOf(model, disc, k, "retired"),
      created: runOf(model, disc, k, "created"),
    }));
  };

  const line = (model: RingsModel, disc: Disc, k: number, inks: Inks) => {
    if (!ctx) return;
    const kind = lineOf(model, k);
    const { width, alpha } = strokesOf(disc, inks.dark).lines[kind];
    ctx.globalAlpha = alpha;
    ctx.lineWidth = width;
    ctx.strokeStyle = css(kind === "assembly" ? inks.handoff : inks.ink);
    ctx.beginPath();
    ctx.arc(0, 0, radiusOf(disc, k), 0, 2 * Math.PI);
    ctx.stroke();
  };

  const run = (disc: Disc, k: number, kind: Run, inks: Inks, from: number, to: number) => {
    const segments = runs[k]?.[kind];
    if (!ctx || !segments || to <= from) return;
    const { width, alpha } = strokesOf(disc, inks.dark).runs[kind];
    ctx.globalAlpha = alpha;
    ctx.lineWidth = width;
    ctx.strokeStyle = inkOf(inks, kind);
    ctx.beginPath();
    for (let i = 4 * from; i < 4 * to; i += 4) {
      ctx.moveTo(segments[i] ?? 0, segments[i + 1] ?? 0);
      ctx.lineTo(segments[i + 2] ?? 0, segments[i + 3] ?? 0);
    }
    ctx.stroke();
  };

  return {
    still(model, disc, side, inks) {
      begin(model, disc, side);
      model.rings.forEach((_, k) => {
        line(model, disc, k, inks);
      });
      for (const kind of RUNS)
        model.rings.forEach((_, k) => {
          run(disc, k, kind, inks, 0, (runs[k]?.[kind].length ?? 0) / 4);
        });
      // The entrance, asked again after this, begins from an empty canvas.
      marks = [];
    },
    grow(model, disc, side, inks, t) {
      if (!marks.length) begin(model, disc, side);
      const n = model.rings.length;
      for (; rings < n && ringTime(rings, n) <= t; rings++) {
        // The first and the last ring stand already: they are the outline under this canvas (RingsOutline.tsx).
        if (lineOf(model, rings) === "end") continue;
        // A ring's line lies under the marks already drawn that reach across it, as in the still.
        if (ctx) ctx.globalCompositeOperation = "destination-over";
        line(model, disc, rings, inks);
        if (ctx) ctx.globalCompositeOperation = "source-over";
      }
      for (let k = 0; k < rings; k++) {
        const drawn = marks[k];
        if (!drawn) continue;
        const grown = marksAt(disc, ringTime(k, n), t);
        for (const kind of RUNS) {
          const to = Math.min((runs[k]?.[kind].length ?? 0) / 4, grown);
          run(disc, k, kind, inks, drawn[kind], to);
          drawn[kind] = Math.max(drawn[kind], to);
        }
      }
    },
  };
}
