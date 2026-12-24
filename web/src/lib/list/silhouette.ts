// The silhouette of a long list (DESIGN.md, "The list"): every name that appeared or ended, a hairline each at the releases it
// was found at, in the order of the plate's rows. The names that stand at every release date nothing, so they are one
// line with their number. Where the list has more names than the drawing has room for hairlines, a line of a pixel says
// for each release how many of its names were found there. Pure: rectangles by their strength, which the page fills in one
// pass (components/batch/Silhouette.tsx).
import type { ReleaseScale } from "../../components/figure/releases";
import { standOf, type PlateName, type Span } from "./plate";

/** The most a silhouette is high, px: over the rows of an answer, the first of which stand in the window with it; and in
 *  a drawing that has no rows under it. */
export const OVER_ROWS = 120;
export const ALONE = 360;
/** The pitch of its hairlines: as much as there is room for. */
const WIDEST = 6;
const LEAST = 2;
/** The shares of the ink of a line that stands for several names, from few of them to all. */
export const SHARES = [0.12, 0.2, 0.28, 0.36, 0.45] as const;
const STRENGTHS = SHARES.length;
/** The share of the whole of them. */
export const ALL = SHARES[4];

/** Releases `first` to `last`, `height` px from `y`. */
interface Rect {
  first: number;
  last: number;
  y: number;
  height: number;
}

export interface Silhouette {
  /** The rectangles of each strength, from 1 to `STRENGTHS` (the whole of the ink). */
  rects: Rect[][];
  height: number;
  /** The names drawn, those that stand at every release, and those that no release has. */
  drawn: number;
  always: number;
  never: number;
}

/** `names` in the order they are drawn in, at most `most` px high. */
export function silhouetteOf(names: readonly PlateName[], releases: readonly number[], most = ALONE): Silhouette {
  const span: Span = { first: releases[0] ?? 0, last: releases.at(-1) ?? 0 };
  const count = { ended: 0, stands: 0, always: 0, never: 0, undated: 0 };
  const drawn = names.filter((name) => {
    const stand = standOf(name, span);
    count[stand]++;
    return stand === "ended" || stand === "stands";
  });
  const rects: Rect[][] = Array.from({ length: STRENGTHS }, () => []);
  const told = { rects, drawn: drawn.length, always: count.always, never: count.never };
  const pitch = Math.min(WIDEST, Math.floor(most / Math.max(1, drawn.length)));
  if (pitch >= LEAST) {
    drawn.forEach(({ found }, i) => {
      for (const [first, last] of found ?? [])
        rects[STRENGTHS - 1]?.push({ first, last, y: i * pitch, height: pitch - 1 });
    });
    return { ...told, height: drawn.length * pitch };
  }
  const height = Math.min(most, drawn.length);
  const index = new Map(releases.map((release, i) => [release, i]));
  let next = 0;
  for (let y = 0; y < height; y++) {
    const end = Math.round(((y + 1) * drawn.length) / height);
    const of = end - next;
    const found = new Float64Array(releases.length + 1);
    for (; next < end; next++)
      for (const [first, last] of drawn[next]?.found ?? []) {
        const [a, b] = [index.get(first), index.get(last)];
        if (a === undefined || b === undefined) continue;
        found[a] = (found[a] ?? 0) + 1;
        found[b + 1] = (found[b + 1] ?? 0) - 1;
      }
    let [n, from, strength] = [0, 0, 0];
    for (let i = 0; i <= releases.length; i++) {
      n += found[i] ?? 0;
      const now = i === releases.length ? 0 : Math.ceil((n / of) * STRENGTHS);
      if (now === strength) continue;
      if (strength) rects[strength - 1]?.push({ first: releases[from] ?? 0, last: releases[i - 1] ?? 0, y, height: 1 });
      [from, strength] = [i, now];
    }
  }
  return { ...told, height };
}

/** Rectangles as one path on the plate's scale. */
export const pathOf = (rects: readonly Rect[], { x, step }: Pick<ReleaseScale, "x" | "step">): string =>
  rects
    .map(({ first, last, y, height }) => {
      const left = x(first) - step / 2;
      const width = x(last) + step / 2 - left;
      return `M${left.toFixed(1)} ${String(y)}h${width.toFixed(1)}v${String(height)}h${(-width).toFixed(1)}z`;
    })
    .join("");
