// The histories the home follows one after another: the first is that of the gene the picture is drawn with; then come
// those chosen to open with (scripts/histories/by_hand/), for they are what most visitors see, then all the others, each
// part in an order drawn anew in each page load, none twice before all were shown. What was shown, what comes next and
// whether the visitor stopped them is kept here for as long as the page is loaded, so the home goes on where it was
// left. Nothing of it is kept in the browser.
import type { Form, History } from "./histories";

/** The times of the histories (seconds). One comes every `beat`, whatever its path is like, so that they go by evenly. */
export const TIMES = {
  beat: 2,
  /** The new path sets off: the old one has gone, and the identifier stands. */
  setsOff: 0.2,
  /** The time in which the pen would pass every release of the graph, and the most it takes over a way with turns. */
  outwards: 0.8,
  longest: 1,
  /** One that was held stands a moment more, once it is let go. */
  letGo: 0.4,
};

/** How long the pen takes over a way of a length, on a disc whose rings are so far across. */
export const drawnIn = (length: number, across: number): number =>
  Math.min(TIMES.longest, (TIMES.outwards * length) / Math.max(1, across));

/** What a drawing of a history looks like at a glance: its ends, its turns and whether it begins as several. */
const shapeOf = ({ lanes, turns }: History): string =>
  [lanes.filter((l) => l.answer).length, turns.length, lanes.length - turns.length].join(" ");

/** Whether nothing of its path turns: a gene renamed, an ID that ended. */
const calm = (history: History): boolean => history.turns.length === 0 && history.lanes.length === 1;

/** An order of histories after those shown: every kind of identifier is among the first of them, no two neighbours look alike,
 *  and those whose path never turns stand apart from each other. `draw`: a number at random from 0 to 1. */
function orderOf(histories: readonly History[], shown: readonly History[], draw: () => number): History[] {
  const left = [...histories];
  for (let i = left.length - 1; i > 0; i--) {
    const k = Math.floor(draw() * (i + 1));
    const [a, b] = [left[i], left[k]];
    if (a && b) [left[i], left[k]] = [b, a];
  }
  const order = [...shown];
  const had = new Set<Form>(shown.map((h) => h.form));
  const owed = new Set<Form>(left.map((h) => h.form).filter((form) => !had.has(form)));
  while (left.length) {
    const shapes = new Map<string, number>();
    for (const h of left) shapes.set(shapeOf(h), (shapes.get(shapeOf(h)) ?? 0) + 1);
    const [most, count] = [...shapes].reduce((a, b) => (b[1] > a[1] ? b : a));
    const [before, ...earlier] = order.slice(-3).reverse();
    const apart = (h: History) => !before || shapeOf(h) !== shapeOf(before);
    const rested = (h: History) => !calm(h) || ![before, ...earlier].some((e) => e && calm(e));
    // A shape that more than half of those left have comes now, or two of it would meet at the end.
    const due = (h: History) => 2 * count <= left.length || shapeOf(h) === most;
    // Kinds owed that come in that shape alone can take every other place only: once they are half of those owed, they
    // come before the kinds that can wait.
    const bound = [...owed].filter((form) => left.every((h) => h.form !== form || shapeOf(h) === most));
    const pressed = 2 * bound.length >= owed.size ? bound : [];
    const wishes = [
      (h: History) => apart(h) && rested(h) && pressed.includes(h.form),
      (h: History) => due(h) && apart(h) && rested(h) && owed.has(h.form),
      (h: History) => apart(h) && rested(h) && owed.has(h.form),
      // Those that never turn need three others between two: they come in time to have them.
      (h: History) => due(h) && apart(h) && rested(h) && calm(h) && 4 * left.filter(calm).length >= left.length,
      (h: History) => due(h) && apart(h) && rested(h),
      (h: History) => due(h) && apart(h),
      apart,
      () => true,
    ];
    const at = wishes.map((wish) => left.findIndex(wish)).find((i) => i >= 0) ?? 0;
    const [next] = left.splice(at, 1);
    if (!next) break;
    order.push(next);
    owed.delete(next.form);
  }
  return order.slice(shown.length);
}

/** What the home shows of a graph's histories in this page load. */
export interface Tour {
  now: History;
  coming: History[];
  /** Those it opens with, the first of them always first, and the others (null: not read yet, or the graph has none). */
  opening: readonly History[];
  others: readonly History[] | null;
}

const tours = new Map<string, Tour>();
let stopped = false;

/** The tour of a graph, begun with a history where it was not begun. */
export function tourOf(organism: string, first: History): Tour {
  const known = tours.get(organism);
  if (known) return known;
  const begun: Tour = { now: first, coming: [], opening: [], others: null };
  tours.set(organism, begun);
  return begun;
}

/** Give a tour its histories, of which it opens with the `first` ones. That of the gene it began with is not among them
 *  twice. */
export function widen(tour: Tour, histories: readonly History[], first: number): void {
  const begun = tour.now;
  const other = (h: History) => h.identifier !== begun.identifier;
  tour.opening = histories.slice(0, first).filter(other);
  tour.others = [begun, ...histories.slice(first).filter(other)];
}

/** Go on to the next history of a tour that `fits` its disc: null where there is no other. */
export function goOn(tour: Tour, fits: (history: History) => boolean, draw: () => number): History | null {
  if (!tour.others) return null;
  if (!tour.coming.some(fits)) {
    const left = (part: readonly History[]) => part.filter((h) => h !== tour.now && fits(h));
    const [begins, ...more] = left(tour.opening);
    const opening = begins ? [begins, ...orderOf(more, [tour.now, begins], draw)] : [];
    tour.coming = [...opening, ...orderOf(left(tour.others), [tour.now, ...opening], draw)];
  }
  const at = tour.coming.findIndex(fits);
  const [next] = at < 0 ? [] : tour.coming.splice(at, 1);
  if (!next) return null;
  tour.now = next;
  return next;
}

/** Whether the visitor stopped the histories in this page load. */
export const isStopped = (): boolean => stopped;
export function setStopped(to: boolean): void {
  stopped = to;
}
