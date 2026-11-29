// The row of years of one axis of releases (DESIGN.md, "Release dates"): each year once, at the first release of the
// axis published in it, the first and last only on a phone's axis; none while the dates are not read. A figure passes
// it to its release rule (`ReleaseTicks`' `years`) and makes the rule's room for it (`YEAR_ROW`).
import { useMemo } from "react";
import { yearRow, yearsShown, type YearMark } from "./releaseDates";
import { useReleaseDates } from "./releaseDatesContext";

/** The height a release rule's row of years takes under the release numbers, in pixels. */
export const YEAR_ROW = 15;

const NONE: readonly YearMark[] = [];

export function useYearRow(releases: readonly number[], width: number): readonly YearMark[] {
  const { dates } = useReleaseDates();
  return useMemo(() => {
    if (dates.size === 0) return NONE;
    const shown = yearsShown(yearRow(dates, releases), width);
    return shown.length ? shown : NONE;
  }, [dates, releases, width]);
}
