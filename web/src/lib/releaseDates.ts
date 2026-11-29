// The months in which Ensembl published its releases, as the api serves them (`GET /api/v1/releases`: IDTrack's
// table, the same for every graph), and the one way the pages write them. A release number is the datum; its date is
// quiet secondary text or one gesture away: `May 2012` for a date, `2012` on an axis, `Dec 2007 – Sep 2025` for a span.
// No date is ever typed here: every one is the api's `year` and `month`, and a release the api does not date has none
// (the page then writes the number alone).
import type { ReleaseDate, ReleasesResponse } from "../api/types";

export type { ReleaseDate, ReleasesResponse };

/** The dates by release, as the api lists them. */
export type ReleaseDates = ReadonlyMap<number, ReleaseDate>;

/** No dates (while they load, or where they could not be read). */
export const NO_DATES: ReleaseDates = new Map();

/** The months as Ensembl's archive pages name them (`May 2012`, `Sep 2025`). */
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

/** The dates of the api's answer, by release. */
export function datesOf(answer: ReleasesResponse): ReleaseDates {
  return new Map(answer.releases.map((date) => [date.release, date]));
}

/** A release's date, or null where the api states none. */
export function dateOf(dates: ReleaseDates, release: number): ReleaseDate | null {
  return dates.get(release) ?? null;
}

/** A date in words: `May 2012`. A month outside 1 to 12 (an answer of another form) is written as the api sent it. */
export function monthYear(date: Pick<ReleaseDate, "year" | "month">): string {
  const month = MONTHS[date.month - 1];
  return month === undefined ? `${String(date.year)}-${String(date.month)}` : `${month} ${String(date.year)}`;
}

/** The year Ensembl published a release, or null where the api states no date. */
export function yearOf(dates: ReleaseDates, release: number): number | null {
  return dates.get(release)?.year ?? null;
}

/** The releases of a graph (`releases`, any order) that Ensembl published in a calendar year, ascending. */
export function releasesOfYear(dates: ReleaseDates, releases: readonly number[], year: number): number[] {
  return releases.filter((release) => dates.get(release)?.year === year).sort((a, b) => a - b);
}

/** The span of a graph's releases, from the first release's date to the last one's: `Dec 2007 – Sep 2025`; one date
 *  where both are of the same month; null where either end has no date (a span is never begun or ended at another
 *  release than the graph's own first and last). */
export function spanOf(dates: ReleaseDates, releases: readonly number[]): string | null {
  if (releases.length === 0) return null;
  const first = dates.get(Math.min(...releases));
  const last = dates.get(Math.max(...releases));
  if (!first || !last) return null;
  const [from, to] = [monthYear(first), monthYear(last)];
  return from === to ? from : `${from} – ${to}`;
}

/** One label of the row of years under an axis of releases: the year, at the first release published in it. */
export interface YearMark {
  release: number;
  year: number;
}

/** The row of years for an axis of releases (`releases`, in the axis's order): each year once, at the first release of
 *  the axis published in it; a release without a date gives no label. Where the labels go and which fit is the
 *  figure's (the label placer measures them); this is what there is to place. */
export function yearRow(dates: ReleaseDates, releases: readonly number[]): YearMark[] {
  const seen = new Set<number>();
  const row: YearMark[] = [];
  for (const release of releases) {
    const year = dates.get(release)?.year;
    if (year === undefined || seen.has(year)) continue;
    seen.add(year);
    row.push({ release, year });
  }
  return row;
}
