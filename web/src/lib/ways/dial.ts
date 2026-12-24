// The dial of releases as numbers (components/ways/Dial.tsx): the place of a release on it, the release at a place, and
// which releases are named under its axis. Each release is a column of equal width, as on every rule of the site. Pure.

/** The place of the release of an index, the middle of its column, as a share of the axis. */
export const placeOf = (index: number, count: number): number => (index + 0.5) / count;

/** The index of the release whose column holds a place; beyond an end, the release at that end. */
export const indexAt = (share: number, count: number): number =>
  Math.max(0, Math.min(count - 1, Math.floor(share * count)));

/** How many releases two names under the axis stand apart at least: on an axis that has the room for every fifth, and
 *  on one that has it for every tenth alone. */
export const APART = { wide: 4, narrow: 8 } as const;

/** A release that may be named under the axis, and where: on every axis, or on a wide one alone. */
export interface Named {
  release: number;
  index: number;
  /** At an end its name ends there too, so that it never stands out over what lies beside the dial. */
  end: "first" | "last" | null;
  narrow: boolean;
}

/** The releases named under the axis: the first, the last, and between them the fives (the tens where it is narrow),
 *  each with room to its neighbours. */
export function namedOn(releases: readonly number[]): Named[] {
  const last = releases.length - 1;
  return releases.flatMap((release, index): Named[] => {
    if (index === 0) return [{ release, index, end: "first", narrow: true }];
    if (index === last) return [{ release, index, end: "last", narrow: true }];
    const fromEnd = Math.min(index, last - index);
    if (release % 5 !== 0 || fromEnd < APART.wide) return [];
    return [{ release, index, end: null, narrow: release % 10 === 0 && fromEnd >= APART.narrow }];
  });
}
