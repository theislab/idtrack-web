// The form of a join (`POST …/join`): each list as it is read from its text (lib/list/read.ts) with its column of
// counts, where it will stand on the plate, what a join by equal names pairs of the two, and the request. Nothing here
// reads, ranks or words an answer of IDTrack.
import type { JoinRequest } from "../../api/types";
import { rangeArgument, rangeOfArgument, type ListDate } from "../list/date";
import { LIST_MAX } from "../list/file";
import { decimalsOf, numbersOf } from "../list/numeric";
import type { Chosen } from "../list/outcome";
import type { ListChoice, ListReading } from "../list/read";
import type { ReleaseRange } from "../values";
import type { Dating } from "../list/useListDate";
import { plural } from "../numbers";
import { waitsForWords, type Waiting } from "../recovery";
import type { ReleaseDates } from "../releaseDates";
import { bankOf, headDate, type Bank } from "./dates";
import type { Besides } from "./beside";
import { letterOf } from "./many";
import { ownOf, type OwnList } from "./own";
import type { Side } from "./pairs";

/** One list as the page reads it: its identifiers, and its counts where the table has a column of them. */
export interface JoinList {
  reading: ListReading;
  identifiers: string[];
  /** One number per identifier, or null: no column of counts. */
  counts: number[] | null;
  /** The column the counts were read from (from 0), or null. */
  countsColumn: number | null;
  /** Every column that could hold them (from 0): a number that is not below zero in each identifier's row. */
  countable: number[];
  own: OwnList;
}

/** A join as its form asks for it. */
export interface AskedJoin {
  request: JoinRequest;
  /** The date of each list that is read by its own, as far as it is known. */
  dates: Record<Side, ListDate | null>;
  /** The tables the lists came from, for the files that go back to them. */
  own: Record<Side, OwnList>;
  /** What a plain join of the two compares, where one gives names and the other IDs. */
  besides: Besides;
  /** The genes chosen in the ties of a list that was converted before. */
  chosen?: Partial<Record<Side, Chosen>>;
}

/** What a column of counts is called, its title in lower case without the signs between its words. */
const COUNTS = /count|umi|reads|total|^sum|sum$|expr|abundance|basemean|[tcfr]pk?m$/;
/** The words of a title that say its numbers are none, though they may be whole: a statistic, a logarithm, a ratio, a
 *  place in an order or on a chromosome. */
const NO_COUNTS =
  /^(?:log.*|ln|lfc.*|fc|fold|p|q|[pq]val.*|padj|adj.*|fdr|ratio|score|stat|rank.*|line|row|index|pct.*|percent.*|frac.*|prop.*|ave|length|len|size|width|start|end|stop|pos.*|chr.*|year|release|cluster|exons?)$/;

/** Whether a column's title says that it counts (true), that it does not (false), or nothing (null). */
export function countsBy(title: string | null): boolean | null {
  const words = (title ?? "")
    .replace(/([a-z\d])(?=[A-Z])/g, "$1 ")
    .toLowerCase()
    .split(/[^a-z\d]+/);
  if (words.some((word) => NO_COUNTS.test(word))) return false;
  return COUNTS.test(words.join("")) || null;
}

/** Whether a column only numbers the rows: 0, 1, 2 … or 1, 2, 3 … in order. */
const numbersRows = (values: readonly number[]) =>
  values.length > 1 && (values[0] === 0 || values[0] === 1) && values.every((v, i) => v === (values[0] ?? 0) + i);

/** A list as it was read (lib/list/read.ts). Its counts are the column the person names, or none; where they said
 *  nothing, the first whose title says that it counts, else the first of whole numbers whose title does not deny it. A
 *  p-value or a logarithm taken for a count would be added up without a word. */
export function joinListOf(
  reading: ListReading,
  { counts: chosen }: ListChoice = {},
  name: string | null = null,
): JoinList {
  const { identifiers, rows, header, separator } = reading;
  const cells = rows.map((row) => row.cells);
  const decimals = decimalsOf(cells, separator);
  const held = (reading.shape === "table" && identifiers.length ? reading.columns : []).flatMap(({ index }) => {
    const title = header?.[index] ?? null;
    const values =
      index === reading.column
        ? null
        : numbersOf(
            title,
            cells.map((row) => row[index] ?? ""),
            decimals,
          );
    const numbers = values?.flatMap((value) => (value !== null && value >= 0 ? [value] : [])) ?? [];
    return numbers.length === rows.length && !numbersRows(numbers) ? [{ index, says: countsBy(title), numbers }] : [];
  });
  const found =
    held.find((c) => c.says === true) ?? held.find((c) => c.says === null && c.numbers.every(Number.isInteger));
  const counting = chosen === null ? undefined : (held.find((c) => c.index === chosen) ?? found);
  return {
    reading,
    identifiers,
    counts: counting?.numbers ?? null,
    countsColumn: counting?.index ?? null,
    countable: held.map((c) => c.index),
    own: ownOf(reading, name),
  };
}

/** The identifiers that stand in both lists in the same letters, each by its first place in either: what a join by equal
 *  names pairs before anything is asked. An Ensembl ID is the same in any of its versions, as in the join. */
export function equalPlaces(a: readonly string[], b: readonly string[]): [a: number, b: number][] {
  const plain = (id: string) => (/^(ENS|LRG_)/.test(id) ? id.replace(/\.\d+$/, "") : id);
  const firsts = (list: readonly string[]) => {
    const held = new Map<string, number>();
    list.forEach((id, place) => {
      const key = plain(id);
      if (!held.has(key)) held.set(key, place);
    });
    return held;
  };
  const other = firsts(b);
  return [...firsts(a)].flatMap(([id, place]): [number, number][] => {
    const at = other.get(id);
    return at === undefined ? [] : [[place, at]];
  });
}

/** What the form says of them (null: the lists hold nothing that could be equal). */
export function equalPlacesWords(n: number | null, noun: { one: string; many: string }): string {
  if (n === null)
    return "One list gives names and the other gene IDs, so a plain join has nothing to compare. Their history joins them.";
  const by = noun.one === "name" ? "by name" : noun.one === "ID" ? "by gene ID" : "by gene ID or name";
  if (n === 0)
    return `No ${noun.one} is equal in both lists, so a join ${by} pairs nothing. Their history may still join them.`;
  return `${plural(n, noun.one, noun.many)} ${n === 1 ? "is" : "are"} equal in both lists, and a join ${by} pairs only ${n === 1 ? "this one" : "these"}. Their history may join more.`;
}

/** What is said of one list beside its text: where it is read (as typed: `infer`, a release, a range, or empty for each
 *  identifier where the data holds it), and the genes chosen in its ties where it was converted before. */
export interface ListSaid {
  written: string;
  chosen: Chosen;
}

/** The setting of a join: what is said of each of its lists, two of them at least, and the one target release and
 *  database of all. */
export interface JoinSettings {
  lists: readonly ListSaid[];
  toRelease: string;
  toDatabase: string;
}

/** IDTrack's default: a list is dated from its own identifiers and read at that range. */
export const BY_DATE: ListSaid = { written: "infer", chosen: {} };
export const NO_JOIN_SETTINGS: JoinSettings = { lists: [BY_DATE, BY_DATE], toRelease: "", toDatabase: "" };

/** A join with one of its lists read at a range of releases. */
export const readAtRange = (asked: AskedJoin, side: Side, range: ReleaseRange): AskedJoin => ({
  ...asked,
  request: { ...asked.request, [side === "a" ? "from_release_a" : "from_release_b"]: rangeArgument(range) },
});

/** Where a list is read, as the api takes it: `infer` as it is, a release as a number, a range as `first-last`, an
 *  empty field `null` (each identifier where the data holds it); anything else as typed (the api refuses it). */
export function joinFrom(value: string): number | string | null {
  const text = value.trim();
  if (!text) return null;
  if (text === "infer") return text;
  const range = rangeOfArgument(text);
  return range ? rangeArgument(range) : text;
}

/** A whole number of a field, or null: the data's last release. */
export const targetOf = (value: string): number | null => (/^\d+$/.test(value.trim()) ? Number(value.trim()) : null);

/** A list of the form as it will stand on the plate. */
export interface FormBank {
  bank: Bank;
  /** Its date is known, or it is known to have none. */
  settled: boolean;
  /** What stands over it, and where it is read (empty where its choice says it). */
  date: { words: string; read: string };
  /** What the person can do about it. */
  hint: string | null;
}

const NOWHERE: Bank = { range: null, by: "fits" };

/** Where a list is read, as its choice says or as its dating does (the server's rule and none of the page's: `read_at`).
 *  `last`: the graph's last release. */
export function formBank(
  { written, dating, empty }: { written: string; dating: Dating; empty: boolean },
  { target, last, dates }: { target: number; last: number; dates: ReleaseDates },
): FormBank {
  const none = { bank: NOWHERE, hint: null };
  if (empty) return { ...none, settled: false, date: { words: "", read: "" } };
  if (written.trim() !== "infer") {
    const bank: Bank = { range: rangeOfArgument(written), by: "read" };
    return { bank, settled: true, date: { ...headDate(bank, dates, { to: target, last }), read: "" }, hint: null };
  }
  if (dating.state === "failed")
    return { ...none, settled: true, date: { words: "No date", read: "it could not be found just now" } };
  if (dating.state === "nothing") return { ...none, settled: true, date: { words: "No date", read: "" } };
  if (dating.state === "finding" && dating.waiting)
    return { ...none, settled: false, date: { words: waitsForWords(dating.waiting), read: "" } };
  if (dating.state !== "found" || !dating.date)
    return { ...none, settled: false, date: { words: "Finding its date…", read: "" } };
  const { range, readAt } = dating.date;
  const bank = bankOf(rangeOfArgument(readAt), range, target);
  const date = headDate(bank, dates, { to: target, last });
  if (bank.range) return { bank, settled: true, date, hint: null };
  return {
    bank,
    settled: true,
    date: { ...date, read: "" },
    hint: `Its identifiers do not say when it was written, so each is read with its meaning at release ${String(target)} or, if it is gone by then, at its last release. If you know the year, choose it.`,
  };
}

/** Why the date of a list is not sought just now, where it is still to be found. */
export function datesWaiting(given: readonly { written: string; dating: Dating }[]): Waiting | null {
  for (const { written, dating } of given) {
    if (written.trim() === "infer" && dating.state === "finding" && dating.waiting) return dating.waiting;
  }
  return null;
}

/** The request of a join of two lists as they were read, with the setting. */
export function joinBody(a: JoinList, b: JoinList, settings: JoinSettings): JoinRequest {
  return {
    a: a.identifiers,
    b: b.identifiers,
    counts_a: a.counts,
    counts_b: b.counts,
    from_release_a: joinFrom(settings.lists[0]?.written ?? "infer"),
    from_release_b: joinFrom(settings.lists[1]?.written ?? "infer"),
    to_release: targetOf(settings.toRelease),
    to_database: settings.toDatabase || null,
    each_identifier: true,
    certainty: false,
  };
}

/** The field a list lacks something in, and why nothing is sent (null: nothing is wrong). */
export function refusalOf(
  /** Its place among the lists (from 0). */
  at: number,
  list: JoinList,
  /** Its identifiers, all of them: a very long list holds only the first. */
  n: number,
): string | null {
  const letter = letterOf(at);
  if (list.reading.question) return `Say first how list ${letter} is to be read.`;
  if (!n) return `Paste list ${letter}, or open a file.`;
  if (n > LIST_MAX) return `List ${letter} is longer than this page joins.`;
  return null;
}
