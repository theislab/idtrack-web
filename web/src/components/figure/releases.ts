// The scale every figure shares (DESIGN.md, "The rule"). Every release of a graph is one column of equal width, in
// ascending order, so that a graph whose releases had a gap would still draw each release once.

// ---- The axis ------------------------------------------------------------------------------------------------------

interface Axis {
  /** Every release of the graph, ascending. */
  releases: number[];
  /** The place of each release on the axis. */
  index: Map<number, number>;
}

function axisOf(releases: readonly number[]): Axis {
  const sorted = [...new Set(releases)].sort((a, b) => a - b);
  return { releases: sorted, index: new Map(sorted.map((r, i) => [r, i])) };
}

/** The place of a release on the axis as a real number: the index of a release of the axis, between two neighbours
 *  for a release between them (a step's middle, a column's edge), one column per release beyond the ends. */
function position(axis: Axis, release: number): number {
  const { releases } = axis;
  const n = releases.length;
  const first = releases[0];
  const last = releases[n - 1];
  if (first === undefined || last === undefined) return 0;
  const exact = axis.index.get(release);
  if (exact !== undefined) return exact;
  if (release <= first) return release - first;
  if (release >= last) return n - 1 + (release - last);
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if ((releases[mid] ?? 0) <= release) lo = mid;
    else hi = mid;
  }
  const a = releases[lo] ?? first;
  const b = releases[hi] ?? last;
  return lo + (release - a) / (b - a || 1);
}

// ---- The scale in pixels -------------------------------------------------------------------------------------------

export interface ReleaseScale {
  first: number;
  last: number;
  x0: number;
  x1: number;
  /** The centre of a release's column (r), its left edge (r - 0.5) or its right edge (r + 0.5); between releases,
   *  in proportion. */
  x: (release: number) => number;
  /** Pixels per release. */
  step: number;
  releases: readonly number[];
}

/** The scale of a graph's releases over [x0, x1]: each release one equal column. */
export function releaseScale(releases: readonly number[], x0: number, x1: number): ReleaseScale {
  const axis = axisOf(releases.length ? releases : [0]);
  const n = axis.releases.length;
  const step = (x1 - x0) / Math.max(1, n);
  return {
    first: axis.releases[0] ?? 0,
    last: axis.releases[n - 1] ?? 0,
    x0,
    x1,
    step,
    releases: axis.releases,
    x: (release: number) => x0 + (position(axis, release) + 0.5) * step,
  };
}

/** Which releases may carry a label, for the room a release has: every 5th, every 10th or every 20th. */
export function labelEvery(step: number): number {
  if (step >= 7) return 5;
  if (step >= 3.2) return 10;
  return 20;
}
