// The site's motion that a script runs (DESIGN.md, "How the page behaves"): the pace of the masthead's waiting line, and
// whether anything may move at all: the reader's wish for less motion, and a forced palette, under which every mark
// stands finished.

/** The pace of a line that runs, in px a second (tokens.css, `--pen-pace`; tests/hand.test.ts holds them equal). */
export const PEN_PACE = 900;
/** Behind its head this many px of the line are drawn heavier, drying as it moves on. */
export const WET_PX = 36;

/** Whether the reader asked for less motion (a browser has matchMedia; a test's DOM may not). */
export function reducedMotion(): boolean {
  const media = (window as { matchMedia?: Window["matchMedia"] }).matchMedia;
  return typeof media === "function" && media.call(window, "(prefers-reduced-motion: reduce)").matches;
}

/** Whether the system's colours are forced (every mark stands finished). */
export function forcedColors(): boolean {
  const media = (window as { matchMedia?: Window["matchMedia"] }).matchMedia;
  return typeof media === "function" && media.call(window, "(forced-colors: active)").matches;
}
