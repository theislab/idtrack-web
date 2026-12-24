// The pen of the home's path on a thread of its own (./pen.ts): at every frame the path as far as the pen has come.
import type { PenAsk } from "./pen";
import { clearPath, paintPath } from "./path";

let canvas: OffscreenCanvas | null = null;
let frame = 0;

self.addEventListener("message", ({ data: ask }: MessageEvent<PenAsk>) => {
  cancelAnimationFrame(frame);
  if (ask.ask === "take") canvas = ask.canvas;
  else if (ask.ask === "clear") {
    if (canvas) clearPath(canvas);
  } else {
    const { drawing, begins, lasts, whole } = ask;
    const step = () => {
      if (!canvas) return;
      const share = Math.min(1, (performance.timeOrigin + performance.now() - begins) / lasts);
      if (share > 0) paintPath(canvas, drawing, share * whole);
      if (share < 1) frame = requestAnimationFrame(step);
    };
    step();
  }
});
