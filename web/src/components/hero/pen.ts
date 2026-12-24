// The pen that draws a path while the page rests: a canvas over the sheets which a worker draws (./penWorker.ts). A
// canvas the page draws itself is handed over by the page's thread at every frame, on a phone most of what the
// histories would cost; what stands is drawn by the page, once, on the sheet's own canvas.
import { startWorker } from "../../lib/workers";
import type { PathDrawing } from "./path";
import workerAddress from "./penWorker.ts?worker&url";

/** What the pen is asked: to take its canvas, to draw a path, to take away what it drew. */
export type PenAsk =
  | { ask: "take"; canvas: OffscreenCanvas }
  | {
      ask: "draw";
      drawing: PathDrawing;
      /** When it sets off (ms since 1970, the one clock that the page and its workers share), and how long it takes. */
      begins: number;
      lasts: number;
      /** The pen's place at which everything stands. */
      whole: number;
    }
  | { ask: "clear" };

export interface Pen {
  /** Draw a path in the box of its sheet, setting off `waits` ms from now. */
  draw: (place: string, drawing: PathDrawing, whole: number, waits: number, lasts: number) => void;
  clear: () => void;
  close: () => void;
}

/** Do each thing at its time (ms from now); what is returned leaves undone what is still to come. */
export function inTime(things: readonly (readonly [number, () => void])[]): () => void {
  const timers = things.map(([ms, thing]) => window.setTimeout(thing, ms));
  return () => {
    for (const timer of timers) window.clearTimeout(timer);
  };
}

/** A pen over the sheets of the histories, of which `last` is the upper; null where the browser cannot give a canvas to a worker. `failed`: its worker did
 *  not start, so that nothing is drawn by it. */
export function penOver(last: HTMLElement, failed: () => void): Pen | null {
  const canvas = document.createElement("canvas");
  if (typeof canvas.transferControlToOffscreen !== "function") return null;
  let worker: Worker;
  try {
    worker = startWorker(workerAddress);
  } catch {
    return null;
  }
  const tell = (ask: PenAsk, moved: Transferable[] = []) => {
    worker.postMessage(ask, moved);
  };
  worker.addEventListener("error", (event) => {
    event.preventDefault();
    failed();
  });
  canvas.className = "rings__pen";
  canvas.setAttribute("aria-hidden", "true");
  const taken = canvas.transferControlToOffscreen();
  tell({ ask: "take", canvas: taken }, [taken]);
  last.after(canvas);
  return {
    draw: (place, drawing, whole, waits, lasts) => {
      canvas.style.cssText = place;
      tell({ ask: "draw", drawing, begins: performance.timeOrigin + performance.now() + waits, lasts, whole });
    },
    clear: () => {
      tell({ ask: "clear" });
    },
    close: () => {
      worker.terminate();
      canvas.remove();
    },
  };
}
