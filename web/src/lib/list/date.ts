// When a list was written, as IDTrack finds it from the list's own names (`POST …/dating`): the releases its names fit
// alike, and whether the list is read there. That last is the server's to say, by one rule for every list (`read_at`, its
// reason in `reading`): nothing here judges a list.
import type { DatingResponse } from "../../api/types";
import { longMonthYear, type ReleaseDates } from "../releaseDates";
import type { ReleaseRange } from "../values";

/** Releases one after another, the first and the last of them. */
export type Run = readonly [first: number, last: number];

/** The runs of releases of each name a dating found, by the name as the list gives it. */
export type Found = ReadonlyMap<string, readonly Run[]>;

/** Of a dating asked with `each_identifier`: names that IDTrack reads as one share their releases. */
export function foundOf({ each_identifier }: Pick<DatingResponse, "each_identifier">): Found {
  const found = new Map<string, readonly Run[]>();
  for (const { identifiers, releases } of each_identifier ?? []) {
    const runs = releases.map(([first = 0, last = first]): Run => [first, last]);
    for (const id of identifiers) found.set(id, runs);
  }
  return found;
}

/** A list of fewer different names than this is not dated: it says too little. */
export const DATED_FROM = 10;

/** At most `count` of a list, taken evenly from all of it, so that a list in the order of its genes is dated from every
 *  chromosome's. */
export function evenly(list: readonly string[], count: number): string[] {
  if (list.length <= count) return [...list];
  return Array.from({ length: count }, (_, i) => list[Math.floor((i * list.length) / count)] ?? "");
}

/** The range `from_release` names (a release, or `first-last`), or null for none, `infer` or anything else. */
export function rangeOfArgument(value: number | string | null | undefined): ReleaseRange | null {
  const [, first, last] = /^\s*(\d+)(?:\s*[-–]\s*(\d+))?\s*$/.exec(String(value ?? "")) ?? [];
  return first === undefined ? null : { first: Number(first), last: Number(last ?? first) };
}

/** The range as `from_release` takes it: a release as a whole number, a range as `first-last`. */
export function rangeArgument({ first, last }: ReleaseRange): number | string {
  return first === last ? first : `${String(first)}-${String(last)}`;
}

export interface ListDate {
  range: ReleaseRange | null;
  /** The assembly that every release of the range is on, where one is. */
  assembly: string | null;
  /** The value of `from_release` the list is read with (`74-75`), or null: each name is read as today. */
  readAt: string | null;
  /** The range dates the list. */
  datable: boolean;
  /** IDTrack's own sentence. */
  sentence: string;
  /** The names dated, where the list is longer than the server dates (an even sample). */
  sampled: number | null;
  /** Every name of the list is found at the data's last release. */
  allInUse: boolean;
  requestId: string | null;
}

/** `asked` of the list's `all` names were dated; `last`: the data's last release. */
export function listDateOf(
  answer: DatingResponse,
  { asked, all, last, requestId = null }: { asked: number; all: number; last: number; requestId?: string | null },
): ListDate {
  const { dating, read_at } = answer;
  const found = [...foundOf(answer).values()];
  return {
    range: dating.range,
    assembly: dating.assembly,
    readAt: read_at,
    datable: dating.datable,
    sentence: dating.sentence,
    sampled: asked < all ? asked : null,
    allInUse: asked === all && found.length === all && found.every((runs) => runs.at(-1)?.[1] === last),
    requestId,
  };
}

/** IDTrack's sentence at the head of a line: its first letter a capital, a full stop after it. */
export function sentenceLine(sentence: string): string {
  const text = sentence.charAt(0).toUpperCase() + sentence.slice(1);
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

/** The releases of a range in words: "Ensembl 75", "Ensembl 74 or 75", "Ensembl 56 to 89". */
export function releasesWords({ first, last }: ReleaseRange): string {
  if (first === last) return `Ensembl ${String(first)}`;
  return `Ensembl ${String(first)} ${last === first + 1 ? "or" : "to"} ${String(last)}`;
}

/** The months of a range: "December 2013 to February 2014"; null where the releases are not dated. */
export function monthsWords({ first, last }: ReleaseRange, dates: ReleaseDates): string | null {
  const [a, b] = [dates.get(first), dates.get(last)];
  if (!a || !b) return null;
  const [from, to] = [longMonthYear(a), longMonthYear(b)];
  return from === to ? from : `${from} to ${to}`;
}

/** The years of a range as a title says them: "2014", "2014 to 2017"; the releases themselves where they are not dated. */
export function yearsWords({ first, last }: ReleaseRange, dates: ReleaseDates): string {
  const [a, b] = [dates.get(first)?.year, dates.get(last)?.year];
  if (a === undefined || b === undefined)
    return first === last ? `release ${String(first)}` : `releases ${String(first)} to ${String(last)}`;
  return a === b ? String(a) : `${String(a)} to ${String(b)}`;
}

/** The releases a list fits where it is not read there and could be: each name is read as at the target release, `to`,
 *  which is none of them. Null where the list is read at them, or already fits the target. */
export const otherRange = ({ range, readAt }: Pick<ListDate, "range" | "readAt">, to: number): ReleaseRange | null =>
  range && readAt === null && (to < range.first || range.last < to) ? range : null;

/** The releases of an old list whose date they do not tell: they end before the data's last one, `last`, and are too
 *  many, or of two assemblies. */
const oldRange = ({ range, datable, readAt }: ListDate, last: number): ReleaseRange | null =>
  range && readAt === null && !datable && range.last < last ? range : null;

/** What the title of a list says of its date, as soon as one is found: "A list from 2014.", read there; "Names of 2007 to
 *  2008.", read as today; "An old list." where its releases do not tell the date. Empty for a list of today. */
export function datedWords(date: ListDate, dates: ReleaseDates, noun: Noun, last: number): string {
  const { range, readAt } = date;
  if (!range) return "";
  if (readAt !== null) return `A list from ${yearsWords(range, dates)}.`;
  if (oldRange(date, last)) return "An old list.";
  return range.last < last
    ? `${noun.many.charAt(0).toUpperCase()}${noun.many.slice(1)} of ${yearsWords(range, dates)}.`
    : "";
}

/** The releases a list fits with their months: "Ensembl 48 or 49 (December 2007 to March 2008)". */
function rangeWords(range: ReleaseRange, dates: ReleaseDates): string {
  const months = monthsWords(range, dates);
  return `${releasesWords(range)}${months ? ` (${months})` : ""}`;
}

/** What a list fits, after its name: "fit Ensembl 48 or 49 (December 2007 to March 2008)", or, of an old list, "fit
 *  releases up to May 2017". */
export function fitsWords(date: ListDate & { range: ReleaseRange }, dates: ReleaseDates, last: number): string {
  return oldRange(date, last) ? upTo(date.range, dates) : `fit ${rangeWords(date.range, dates)}`;
}

/** The month of a release, "May 2017", or its number where it is not dated. */
const monthWords = (release: number, dates: ReleaseDates): string => {
  const month = dates.get(release);
  return month ? longMonthYear(month) : String(release);
};

/** How far an old list's names reach: "fit releases up to May 2017". */
const upTo = ({ last }: ReleaseRange, dates: ReleaseDates) => `fit releases up to ${monthWords(last, dates)}`;

/** A span of releases with the words over it, and fewer where the plate is narrower than these. */
export type Said = ReleaseRange & { words: string; brief?: string };

/** What stands over the rule of a list's plate: a band where the list is read, with its months; or, where it is read as
 *  today, a bracket over the releases it fits. */
export function spansOf(
  read: ReleaseRange | null,
  date: ListDate | null,
  dates: ReleaseDates,
  noun: Noun,
  last: number,
): { band: Said | null; fits: Said | null } {
  if (read) {
    const months = monthsWords(read, dates);
    return { band: { ...read, words: months ?? releasesWords(read), brief: yearsWords(read, dates) }, fits: null };
  }
  if (!date?.range) return { band: null, fits: null };
  const old = oldRange(date, last);
  if (old)
    return {
      band: null,
      fits: { ...old, words: `These ${noun.many} ${upTo(old, dates)}`, brief: `up to ${monthWords(old.last, dates)}` },
    };
  const years = yearsWords(date.range, dates);
  return { band: null, fits: { ...date.range, words: `These ${noun.many} fit ${years}`, brief: years } };
}

/** What a list's date says as soon as it is found: when it was written, and how it will be read. */
export function dateWords(
  date: ListDate,
  dates: ReleaseDates,
  noun: Noun,
  { to, last }: { to: number; last: number },
): { found: string; read: string } {
  const { range, allInUse, assembly } = date;
  const read = `Each ${noun.one} is read ${to === last ? "as it means today" : `with its meaning at release ${String(to)}`}.`;
  if (!range) return { found: `No release has any of these ${noun.many}.`, read };
  if (date.readAt !== null)
    return {
      found: `Its ${noun.many} fit ${rangeWords(range, dates)} best.`,
      read: thenWords(noun, assembly),
    };
  if (allInUse) return { found: `Up to date: every ${noun.one} is in use today.`, read };
  if (range.last >= last) return { found: `Its ${noun.many} fit releases up to today.`, read };
  const fits = fitsWords({ ...date, range }, dates, last);
  return { found: oldRange(date, last) ? `An old list: its ${noun.many} ${fits}.` : `Its ${noun.many} ${fits}.`, read };
}

/** How a list is read at its date, and why: a list of IDs is, and one of names where Ensembl's own annotation wrote it. */
export function thenWords({ one }: Noun, assembly: string | null): string {
  const read = `is read as it was then${assembly ? `, on ${assembly}` : ""}.`;
  if (one === "name") return `Some of these names occur only in Ensembl’s own annotation, so each ${read}`;
  return one === "ID" ? `Each ID ${read}` : `Each ${read}`;
}

/** What a list holds, as its sentences call it. */
export interface Noun {
  one: string;
  many: string;
}
