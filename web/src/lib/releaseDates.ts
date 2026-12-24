// The months in which Ensembl published its releases, as the api serves them (`GET /api/v1/releases`: IDTrack's
// table, the same for every graph), and the one way the pages write them. A release number is the datum; its date is
// quiet secondary text or one gesture away: `May 2012` for a date, `2012` on an axis, `Dec 2007 – Sep 2025` for a span.
// No date is ever typed here: every one is the api's `year` and `month`, and a release the api does not date has none
// (the page then writes the number alone).
import type { ReleaseDate, ReleasesResponse } from "../api/types";
import { LONG_MONTHS } from "./months.ts";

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

/** A date with its month in full: `May 2012`, `September 2025`. */
export function longMonthYear(date: Pick<ReleaseDate, "year" | "month">): string {
  const month = LONG_MONTHS[date.month - 1];
  return month === undefined ? monthYear(date) : `${month} ${String(date.year)}`;
}

/** A year, or a month of it. */
export interface Period {
  year: number;
  month: number | null;
}

/** The years a text may name: Ensembl's first release is of 2000. */
const YEAR = /^20\d\d$/;

/** A year or a month as a person writes it (`2016`, `2016-05`, `05/2016`, `May 2016`, `Sept 2016`), or null. */
export function readPeriod(text: string): Period | null {
  const parts = text
    .trim()
    .toLowerCase()
    .split(/[\s./-]+/);
  const year = parts.find((p) => YEAR.test(p));
  if (!year || parts.length > 2) return null;
  if (parts.length === 1) return { year: Number(year), month: null };
  const other = parts[0] === year ? (parts[1] ?? "") : (parts[0] ?? "");
  if (/^\d{1,2}$/.test(other)) {
    const month = Number(other);
    return month >= 1 && month <= 12 ? { year: Number(year), month } : null;
  }
  const named = other.length >= 3 ? LONG_MONTHS.findIndex((m) => m.toLowerCase().startsWith(other)) : -1;
  return named < 0
    ? other === "sept"
      ? { year: Number(year), month: 9 }
      : null
    : { year: Number(year), month: named + 1 };
}

/** A release in a sentence for a paper's methods: `74 (December 2013)`, the month in full; the number alone where the
 *  api dates no such release. */
export function releaseInMethods(dates: ReleaseDates, release: number): string {
  const date = dates.get(release);
  const month = date ? LONG_MONTHS[date.month - 1] : undefined;
  return date && month ? `${String(release)} (${longMonthYear(date)})` : String(release);
}

/** The releases of a graph (`releases`, any order) that Ensembl published in a calendar year, ascending. */
export function releasesOfYear(dates: ReleaseDates, releases: readonly number[], year: number): number[] {
  return releases.filter((release) => dates.get(release)?.year === year).sort((a, b) => a - b);
}

/** A year in a release field (typed, or sent in an address): what IDTrack's table says of it. */
export interface TypedYear {
  year: number;
  /** Every release Ensembl published in the year, ascending (the table's, of every graph). */
  published: number[];
  /** Those of them the graph holds, ascending (none where the year lies outside the graph or in a gap of it). */
  held: number[];
  /** The graph's first release. */
  first: number;
}

/** A value of a release field read as a year: four digits that are no release of the graph and name a year in which
 *  Ensembl published releases, by IDTrack's table (else null, also while the table is not read). Such a value is never
 *  sent: the field offers the year's releases the graph holds, each a press, and chooses none. */
export function typedYear(dates: ReleaseDates, releases: readonly number[], typed: string): TypedYear | null {
  const text = typed.trim();
  if (!/^\d{4}$/.test(text) || releases.length === 0) return null;
  const year = Number(text);
  if (releases.includes(year)) return null;
  const published = [...dates.values()]
    .filter((date) => date.year === year)
    .map((date) => date.release)
    .sort((a, b) => a - b);
  if (!published.length) return null;
  return { year, published, held: releasesOfYear(dates, releases, year), first: Math.min(...releases) };
}

/** A moment the api sends in ISO 8601 (UTC: "2026-11-22T18:27:50Z") as a reader reads it, to the minute: "22 Nov 2026,
 *  18:27 UTC"; a text of another form is returned as sent. */
export function momentWords(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(?:Z|\+00:00)$/.exec(iso);
  const month = m ? MONTHS[Number(m[2]) - 1] : undefined;
  if (!m || !month) return iso;
  return `${String(Number(m[3]))} ${month} ${m[1] ?? ""}, ${m[4] ?? ""}:${m[5] ?? ""} UTC`;
}
