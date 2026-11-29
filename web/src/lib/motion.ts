// The timing of the site's motion that a script runs (DESIGN.md, "How the page behaves"): the pen's pace along a path
// and the bounds of a draw, the same numbers as the tokens of tokens.css (`--pen-pace`, `--dur-draw-min`,
// `--dur-draw-max`; tests/hand.test.ts holds them equal), and the moments of a draw. A draw is timed from the length
// of the path it follows, so a long walk is felt as long: 900 px a second, never under 700 ms, never over 1.6 s.

/** The pen's pace along a path, in px a second. */
export const PEN_PACE = 900;
/** The bounds of a draw's length, in ms. */
export const DRAW_MIN_MS = 700;
export const DRAW_MAX_MS = 1600;
/** The context (bands, rule, relatives) appears first, over this long. */
export const CONTEXT_MS = 200;
/** A knot ties as the pen passes it: from 0.6 of its size, over this long. */
export const KNOT_MS = 160;
/** A label appears this long after its mark is drawn. */
export const LABEL_DELAY_MS = 120;
/** At the end, one ring widens and fades over this long. */
export const RING_MS = 400;
/** Behind the pen this many px of the thread are drawn heavier (wet ink), drying as the pen moves on. */
export const WET_PX = 36;

/** How long the pen takes along a path of `length` px. */
export function drawDuration(length: number): number {
  if (!(length > 0)) return DRAW_MIN_MS;
  return Math.min(DRAW_MAX_MS, Math.max(DRAW_MIN_MS, (length / PEN_PACE) * 1000));
}

/** The moments of one draw, in ms from its start: the context's end (the pen sets off), the pen's arrival at the
 *  path's end, the ring's end (the whole draw); and when the pen passes a point `distance` px along the path. */
export interface PenTiming {
  setOff: number;
  arrive: number;
  end: number;
  draw: number;
  at: (distance: number) => number;
}

export function penTiming(length: number): PenTiming {
  const draw = drawDuration(length);
  const setOff = CONTEXT_MS;
  const arrive = setOff + draw;
  return {
    setOff,
    arrive,
    end: arrive + RING_MS,
    draw,
    at: (distance) => setOff + (length > 0 ? Math.min(1, Math.max(0, distance / length)) : 1) * draw,
  };
}

/** Whether the reader asked for less motion (a browser has matchMedia; a test's DOM may not). */
export function reducedMotion(): boolean {
  const media = (window as { matchMedia?: Window["matchMedia"] }).matchMedia;
  return typeof media === "function" && media.call(window, "(prefers-reduced-motion: reduce)").matches;
}

/** Whether the system's colours are forced (the pen is not drawn: every mark stands finished). */
export function forcedColors(): boolean {
  const media = (window as { matchMedia?: Window["matchMedia"] }).matchMedia;
  return typeof media === "function" && media.call(window, "(forced-colors: active)").matches;
}
