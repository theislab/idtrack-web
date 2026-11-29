// The release rule of a path drawing (DESIGN.md, "The path drawing", the elastic rule): one function gives x for
// every place along time, for one path or for several on one rule. Releases keep their order and their numbers; a
// release is marked where something drawn stands at it or on one of its two boundaries; between two marks, with one
// release kept on each side, a run of six or more releases at which nothing is drawn is folded into a break of fixed
// width (its two sides written, its count where it is wide); the busy releases share the rest at one pitch, at most
// the scale's largest, the width left over going to the breaks. Where the plain linear scale already gives every
// release its room and no run is quiet, the rule is linear. The pitch may fall from the scale's smallest to the least
// (`floor`; releases whose marks need more are widened by their weight); under the least, runs of three, then two
// releases are folded too; a rule still too tight is laid out at the least pitch, wider than its frame (`tight`). The miniature has the simplest form of it: one slot a marked place, the walk's sequence and no
// scale.
import type { Place } from "./lineage";

export interface ElasticParams {
  /** The smallest and the largest pitch of a busy release, px. */
  pMin: number;
  pMax: number;
  /** A break's width, px. */
  brk: number;
}

export const ROW_RULE: ElasticParams = { pMin: 14, pMax: 36, brk: 20 };
export const FULL_RULE: ElasticParams = { pMin: 28, pMax: 72, brk: 40 };
/** A full drawing on a phone runs down the page, where its height is the reader's to scroll: a busy release 28 px, a
 *  break 28 px, and a run of four quiet releases already folded (`DOWN_QUIET`). */
export const DOWN_RULE: ElasticParams = { pMin: 28, pMax: 28, brk: 28 };
export const DOWN_QUIET = 4;

/** The least pitch of a busy release at any scale, whatever its marks: a parting curve stays a curve. */
export const PITCH_FLOOR = { row: 7, full: 12 } as const;

/** A run of releases folded into a break: releases `a` to `b`, drawn over [x0, x1]. */
export interface Fold {
  a: number;
  b: number;
  x0: number;
  x1: number;
  count: number;
}

/** A busy release's column. */
export interface Column {
  r: number;
  x0: number;
  x1: number;
}

export interface Elastic {
  first: number;
  last: number;
  /** The rule's extent: the left edge of the first release's column to the right edge of the last's. */
  x0: number;
  x1: number;
  /** The x of a place (a release at `at` of its column; between two releases, the boundary). */
  x: (r: number, at?: number) => number;
  pitch: number;
  columns: Column[];
  folds: Fold[];
  /** The rule is linear (nothing folded). */
  linear: boolean;
  /** The rule does not fit its frame at its smallest pitch: it is laid out wider (x1 beyond the frame's end). */
  tight: boolean;
}

/** The releases a set of places marks: a release where something stands at it, both releases of a boundary. */
export function markedReleases(places: readonly Place[]): Set<number> {
  const out = new Set<number>();
  for (const p of places) {
    if (p.at >= 0.5) {
      out.add(p.r);
      out.add(p.r + 1);
    } else if (p.at <= -0.5) {
      out.add(p.r - 1);
      out.add(p.r);
    } else out.add(p.r);
  }
  return out;
}

/** The quiet runs between marked releases with one release kept on each side: each run of `quiet` or more. */
function quietRuns(first: number, last: number, marked: Set<number>, quiet: number): [number, number][] {
  const m = [...marked].filter((r) => r >= first && r <= last).sort((a, b) => a - b);
  if (!m.length) return [];
  const edges = [m[0] === first ? first : first - 2, ...m, m[m.length - 1] === last ? last : last + 2];
  const runs: [number, number][] = [];
  for (let i = 0; i + 1 < edges.length; i++) {
    const lo = Math.max(first, (edges[i] ?? 0) + 2);
    const hi = Math.min(last, (edges[i + 1] ?? 0) - 2);
    if (hi - lo + 1 >= quiet) runs.push([lo, hi]);
  }
  return runs;
}

/** The elastic rule over releases `first` to `last` in [x0, x1] (the columns' outer edges), for the places marked. A
 *  release's column may be wider than the pitch (`weight`: a release that holds several marks, or an end mark beside a
 *  framed knot). */
export function elastic({
  first,
  last,
  marked,
  x0,
  x1,
  params,
  weight = () => 1,
  floor,
  stretch = true,
  quiet = 6,
}: {
  first: number;
  last: number;
  marked: Set<number>;
  x0: number;
  x1: number;
  params: ElasticParams;
  weight?: (r: number) => number;
  /** The least pitch at all (else the scale's smallest): below the scale's smallest the rule folds shorter runs first,
   *  below this it is laid out wider than its frame. */
  floor?: number;
  /** The rule fills [x0, x1] (false: x1 is the most it may take, a drawing down a phone's page at its own length). */
  stretch?: boolean;
  /** The shortest quiet run folded at once (six releases; a drawing down a phone's page four). */
  quiet?: number;
}): Elastic {
  const pMin = params.pMin;
  const least = Math.min(pMin, floor ?? pMin);
  const width = Math.max(1, x1 - x0);
  const releases: number[] = [];
  for (let r = first; r <= last; r++) releases.push(r);
  const weights = new Map(releases.map((r) => [r, Math.max(1, weight(r))]));
  const sum = (rs: readonly number[]) => rs.reduce((n, r) => n + (weights.get(r) ?? 1), 0);
  const solve = (runs: [number, number][]) => {
    const folded = new Set<number>();
    for (const [a, b] of runs) for (let r = a; r <= b; r++) folded.add(r);
    const busy = sum(releases.filter((r) => !folded.has(r)));
    const n = runs.length;
    let p = busy > 0 ? (width - n * params.brk) / busy : params.pMax;
    let brk = params.brk;
    if (p > params.pMax && (n || !stretch)) {
      p = params.pMax;
      brk = stretch ? (width - busy * p) / n : params.brk;
    }
    return { runs, folded, p, brk };
  };
  let pick = solve([]);
  let linear = true;
  const quietFirst = quietRuns(first, last, marked, quiet);
  if (quietFirst.length || pick.p < pMin) {
    linear = false;
    // Runs of six or more fold first; shorter runs fold only where the pitch would fall under the least (a rule cut
    // into many short breaks reads worse than a busy one a little denser).
    for (const q of [quiet, 3, 2]) {
      pick = solve(quietRuns(first, last, marked, q));
      if (pick.p >= least) break;
    }
  }
  const tight = pick.p < least;
  const p = tight ? least : pick.p;
  const brk = tight ? params.brk : pick.brk;
  // Lay the columns and the folds out from x0.
  const columns: Column[] = [];
  const folds: Fold[] = [];
  const left = new Map<number, number>();
  let x = x0;
  let r = first;
  while (r <= last) {
    const run = pick.runs.find(([a]) => a === r);
    if (run) {
      folds.push({ a: run[0], b: run[1], x0: x, x1: x + brk, count: run[1] - run[0] + 1 });
      x += brk;
      r = run[1] + 1;
      continue;
    }
    const w = (weights.get(r) ?? 1) * p;
    columns.push({ r, x0: x, x1: x + w });
    left.set(r, x);
    x += w;
    r += 1;
  }
  const end = x;
  const place = (release: number, at = 0): number => {
    const col = columns.find((c) => c.r === release);
    if (col) return col.x0 + (at + 0.5) * (col.x1 - col.x0);
    const fold = folds.find((f) => release >= f.a && release <= f.b);
    if (fold) return fold.x0 + ((release + at + 0.5 - fold.a) / fold.count) * (fold.x1 - fold.x0);
    return release < first ? x0 : end;
  };
  return { first, last, x0, x1: end, x: place, pitch: p, columns, folds, linear: linear && !pick.runs.length, tight };
}

/** The miniature's rule: each distinct place a slot of one width (the box's width over the slots: the drawing fills
 *  its box), in the order of time. Returns the x of each place and the slot's width; null where a slot would be under
 *  9 px. */
/** The least slot of a miniature, px: its marks (6 to 7 px across with a rim of the ground) stand apart. */
export const MINI_SLOT = 9;

export function slots(
  places: readonly Place[],
  x0: number,
  x1: number,
): { x: (p: Place) => number; slot: number } | null {
  const keyOf = (p: Place) => p.r + p.at;
  const distinct = [...new Set(places.map(keyOf))].sort((a, b) => a - b);
  const n = distinct.length;
  const slot = n > 1 ? (x1 - x0) / (n - 1) : 0;
  if (n > 1 && slot < MINI_SLOT) return null;
  const index = new Map(distinct.map((k, i) => [k, i]));
  return { x: (p) => x0 + (index.get(keyOf(p)) ?? 0) * slot, slot };
}
