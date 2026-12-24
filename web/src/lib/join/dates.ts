// The dates of two lists: where each was read, and how their page writes it: beside a release ("75 (Feb 2014)", "74 to 75
// (Dec 2013 to Feb 2014)"), as the head of a list, and in why the plate has no rule of releases.
import { rangeOfArgument } from "../list/date";
import { dateOf, longMonthYear, monthYear, type ReleaseDates } from "../releaseDates";
import type { ReleaseRange } from "../values";
import type { Banks } from "./bridge";
import type { JoinRead, Side } from "./pairs";

/** Where a list was read: the release or range (null: each identifier where the data holds it), and IDTrack's sentence
 *  of its dating, where the list was asked itself. */
export interface ListReading {
  range: ReleaseRange | null;
  dating: string | null;
}

export function listReading(summary: JoinRead, side: Side): ListReading {
  const read = summary.sides[side];
  return { range: rangeOfArgument(read?.read_at ?? null), dating: read?.dating ?? null };
}

export function rangeWithDates({ first, last }: ReleaseRange, dates: ReleaseDates): string {
  const releases = first === last ? String(first) : `${String(first)} to ${String(last)}`;
  const [from, to] = [dateOf(dates, first), dateOf(dates, last)];
  if (!from || !to) return releases;
  const [a, b] = [monthYear(from), monthYear(to)];
  return `${releases} (${a === b ? a : `${a} to ${b}`})`;
}

/** Where a list stands on the plate: at the releases it was read at; where it is read as at the release both are
 *  converted to, at that one if it fits it, and else at the releases it fits. */
export interface Bank {
  range: ReleaseRange | null;
  /** Its names are read at the range; that is the target release, which it fits; or it only fits the range. */
  by: "read" | "target" | "fits";
}

/** `fits`: the releases its dating found (null: not known). */
export function bankOf(read: ReleaseRange | null, fits: ReleaseRange | null, to: number): Bank {
  if (read) return { range: read, by: "read" };
  if (fits && fits.first <= to && to <= fits.last) return { range: { first: to, last: to }, by: "target" };
  return { range: fits, by: "fits" };
}

/** The releases a list was read at, as its files and its sentence say it; null: each name as at the target release, also
 *  where the list fits that one, since an old name that is a synonym by then fits it too. */
export const readOf = ({ range, by }: Bank): ReleaseRange | null => (by === "read" ? range : null);

const releasesOf = ({ first, last }: ReleaseRange) =>
  first === last ? `release ${String(first)}` : `releases ${String(first)} to ${String(last)}`;

/** That a list is read as its identifiers are used at the target, `last` the graph's last release. */
export const readAsToday = (to: number, last: number): string =>
  to === last ? "read as today" : `read as at release ${String(to)}`;

/** A list's date as the head of its side: the month in full, a range's from the one to the other, and where it is read;
 *  the releases themselves where Ensembl's dates are not known. `to`: the target release; `last`: the graph's last. */
export function headDate(
  { range, by }: Bank,
  dates: ReleaseDates,
  { to, last }: { to: number; last: number },
): { words: string; read: string } {
  const asToday = readAsToday(to, last);
  if (!range) return { words: "No date", read: asToday };
  if (by === "target") return { words: to === last ? "Fits today" : `Fits release ${String(to)}`, read: asToday };
  const read = by === "fits" ? asToday : `read at ${releasesOf(range)}`;
  const [from, until] = [dateOf(dates, range.first), dateOf(dates, range.last)];
  if (!from || !until) return { words: releasesOf(range).replace(/^r/, "R"), read: by === "fits" ? read : "" };
  const [a, b] = [monthYear(from), monthYear(until)];
  return { words: a === b ? longMonthYear(from) : `${a} to ${b}`, read };
}

/** Why no release is drawn between two lists that stand on it as they are given. */
export function noRuleWords({ at }: Banks): string {
  const { a, b } = { a: at.a.range, b: at.b.range };
  if (!a && !b) return "Neither list has a date, so there is no time between them to draw.";
  if (!a || !b) return `List ${a ? "B" : "A"} has no date, so there is no time between the lists to draw.`;
  if (b.last < a.first) return "List B is the earlier one, so in the answer it is at the left.";
  if (a.first === a.last && b.first === b.last)
    return `Both lists ${readOf(at.a) && readOf(at.b) ? "are read at" : "fit"} release ${String(a.first)}, so there is no time between them to draw.`;
  const shared = { first: Math.max(a.first, b.first), last: Math.min(a.last, b.last) };
  return `Both lists fit ${releasesOf(shared)}, so there is no sure time between them to draw.`;
}
