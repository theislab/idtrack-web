// Which journey of the showcase the home's picture follows: a draw at random once a page load (the browser's
// `crypto.getRandomValues`), then the next one each time the home is drawn again in that page load. Nothing is kept in
// the browser: a visit is chosen, not counted. The journey followed is held in memory for the page load, so that the
// visit's story is met again beyond the home (the command palette lists it first among the cases, "this visit").
import type { ConversionResult } from "../../api/types";

let start: number | null = null;
let drawn = 0;

/** A number at random, drawn once a page load. */
function draw(): number {
  if (start !== null) return start;
  const value = new Uint32Array(1);
  try {
    crypto.getRandomValues(value);
  } catch {
    value[0] = Math.floor(Math.random() * 2 ** 32);
  }
  start = value[0] ?? 0;
  return start;
}

/** The number of this drawing of the home (each call the next): the page load's draw, then one more each time. */
export function nextVisit(): number {
  const n = draw() + drawn;
  drawn++;
  return n;
}

/** The journey a drawing follows among `count` (0 to count − 1). */
export function visitIndex(visit: number, count: number): number {
  return count > 0 ? visit % count : 0;
}

/** The journey the home's picture followed last in this page load, with its graph; in memory only. */
let followed: { organism: string; result: ConversionResult } | null = null;

/** Hold the journey the home's picture follows (its answer), for the rest of the page load. */
export function holdVisitJourney(organism: string, result: ConversionResult): void {
  followed = { organism, result };
}

/** The answer of the journey the home's picture followed in this page load in `organism`'s graph, or null. */
export function visitJourneyOf(organism: string | null): ConversionResult | null {
  return followed?.organism === organism ? followed.result : null;
}
