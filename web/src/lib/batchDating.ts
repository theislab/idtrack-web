// The releases a list was written at, as IDTrack's dating of the list reads them (`POST …/dating`, IDTrack's
// `date_list`; its answer's `dating` is `ListDate.to_dict()`): the range of releases the list's identifiers fit alike,
// the assembly that serves it, the years, whether the range dates the list (`datable`), what it rests on, the margin,
// the best release outside the range, the band of each kind of identifier, and IDTrack's sentence. Read from the api's
// answer alone: nothing here judges a list. A list is read at its range by sending the range as `from_release`
// (`74-75`): the range, not `infer`, since a list asked in several requests would be dated request by request.
import { createContext, use } from "react";
import type { BatchRequest, ConversionResult, ListDate } from "../api/types";
import type { BatchSource } from "./batchExport";
import { rangeArgumentText, sameRange } from "./batchTable";
import { rangeText, type ReleaseRange } from "./values";

export type { ListDate };

/** A list read at the range its dating gave it: the range and what the dating said of it (the exports record it). */
export interface ListDating {
  range: ReleaseRange;
  /** IDTrack's sentence of the dating. */
  sentence: string;
  datable: boolean;
  found: number;
  distinct: number;
  request_id: string | null;
}

/** The dating to read a list at, where its dating gives a range; null where it gives none. */
export function listDatingOf(dating: ListDate, requestId: string | null): ListDating | null {
  if (!dating.range) return null;
  return {
    range: dating.range,
    sentence: dating.sentence,
    datable: dating.datable,
    found: dating.found,
    distinct: dating.distinct,
    request_id: requestId,
  };
}

/** The range as `from_release` takes it: a release as a whole number, a range as `first-last`. */
export function rangeArgument(range: ReleaseRange): number | string {
  return range.first === range.last ? range.first : rangeArgumentText(range);
}

/** The range `from_release` names (a release, or `first-last`), or null for none, `infer` or anything else. */
export function rangeOfArgument(value: number | string | null | undefined): ReleaseRange | null {
  if (typeof value === "number") return { first: value, last: value };
  const text = (value ?? "").trim();
  const one = /^(\d+)$/.exec(text);
  if (one) return { first: Number(one[1]), last: Number(one[1]) };
  const two = /^(\d+)\s*[-–]\s*(\d+)$/.exec(text);
  return two ? { first: Number(two[1]), last: Number(two[2]) } : null;
}

/** IDTrack's sentence at the head of a line: its first letter a capital, a full stop after it. */
export function sentenceLine(sentence: string): string {
  const text = sentence.charAt(0).toUpperCase() + sentence.slice(1);
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

/** The distinct identifiers the dating finds at one release at least, of every kind (each kind's `identifiers`). */
export function foundAnywhere(dating: ListDate): number {
  return Object.values(dating.by_kind).reduce((n, kind) => n + kind.identifiers, 0);
}

/** The releases of a band as runs of consecutive releases in words ("64–68", "48–54, 76"). */
export function bandWords(band: readonly unknown[]): string {
  const sorted = band.filter((r): r is number => typeof r === "number").sort((a, b) => a - b);
  const runs: [number, number][] = [];
  for (const r of sorted) {
    const last = runs[runs.length - 1];
    if (last && r === last[1] + 1) last[1] = r;
    else runs.push([r, r]);
  }
  return runs.map(([a, b]) => (a === b ? String(a) : `${String(a)}–${String(b)}`)).join(", ");
}

/** A kind's counts per release as a map (its releases are whole numbers: the kinds are dated by release). */
export function countsOf(kind: ListDate["by_kind"][string]): Map<number, number> {
  const counts = new Map<number, number>();
  for (const [release, n] of kind.counts) if (typeof release === "number") counts.set(release, n);
  return counts;
}

/** The dating the answer in view was read at, where its range is the one the list's dating gave (null where the
 *  release was given otherwise, or none): the rows say "from the list", not "as given". */
export const ListRangeContext = createContext<ListDating | null>(null);

/** The dating that gave `range` to the answer in view, where it did. */
export function useListRange(range: ReleaseRange | null): ListDating | null {
  const dated = use(ListRangeContext);
  return dated !== null && range !== null && sameRange(dated.range, range) ? dated : null;
}

/** How a list read at its dated range came to it, in words, for a sentence: "the range IDTrack's dating of the list
 *  gave it (74–75)". */
export function fromListWords(dated: ListDating): string {
  return `the range IDTrack's dating of the list gave it, ${rangeText(dated.range)}`;
}

/** A list of at least this many distinct identifiers converted without a release is also dated. */
const DATED_FROM = 10;

/** What the line can do: read the list at its dated range, or each identifier by the default reading again; and the
 *  answers before the list was read at its range (to say what changed). */
export interface ListLineActions {
  onReadAt: (dated: ListDating) => void;
  onReadEach: () => void;
  before: readonly ConversionResult[] | null;
}

export type ListLineMode = "trace" | "elsewhere" | "dating" | null;

/** Which line the answer holds (decided from the answer alone, so its place is held from the first frame). */
export function listLineMode(
  request: Required<BatchRequest>,
  results: readonly ConversionResult[],
  source: BatchSource | null,
): ListLineMode {
  const asked = rangeOfArgument(request.from_release);
  if (asked !== null && source?.dated && sameRange(source.dated.range, asked)) return "trace";
  const notFound = results.filter((r) => r.status === "not_found").length;
  if (results.length && notFound * 2 >= results.length) return "elsewhere";
  if (request.from_release === null && new Set(request.identifiers).size >= DATED_FROM) return "dating";
  return null;
}
