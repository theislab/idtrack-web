// The join of two lists (IDTrack's `API.join`, `POST …/join`), as the batch page's second view shows it: each list read
// from its text with an optional column of counts, the request, and the report's summary, methods and rows read from
// the api's answer. Every word for a code of IDTrack is its title (`titleOf`, `reportClassTitle`); nothing here reads,
// ranks or words an answer.
import type { JoinCount, JoinReport, JoinRequest, JoinRow, JoinSummary } from "../api/types";
import { rangeArgument, rangeOfArgument } from "./batchDating";
import { parseTable, type ListTable } from "./batchList";
import { groupedInteger, pythonFloat } from "./numbers";
import { briefPieces, type SettingFacts, type SettingPiece } from "./settingWords";
import { rangeText } from "./values";
import { spaced, titleOf, type Vocabulary } from "./vocabulary";

/** The address's key of the page's view: `lists=two` for the join of two lists; left out for one list. */
export const LISTS_KEY = "lists";
export type ListsView = "one" | "two";

/** The view the address names: two lists where it says `lists=two`, else one. */
export function listsViewOf(search: URLSearchParams): ListsView {
  return search.get(LISTS_KEY) === "two" ? "two" : "one";
}

/** The two lists' names, as IDTrack names them, and their labels on the page. */
export const SIDES = ["a", "b"] as const;
export type Side = (typeof SIDES)[number];
export const SIDE_LABEL: Record<Side, string> = { a: "A", b: "B" };

/** A count as a cell holds it: a plain decimal number (no thousands separator, no unit). */
const COUNT = /^[-+]?(\d+(\.\d*)?|\.\d+)([eE][-+]?\d+)?$/;

/** One list as the page reads it from its text: its identifiers (the batch's reading of a list or table), and its
 *  counts where the table has a column of them. */
export interface JoinList {
  table: ListTable;
  identifiers: string[];
  /** One number per identifier, or null: no column of counts. */
  counts: number[] | null;
  /** The column the counts were read from (from 0), or null. */
  countsColumn: number | null;
}

/** A list read from its text: the identifiers as the batch reads a list (its separator, header and column), and its
 *  counts from the first other column in which every identifier's line holds a number (a count, by its form alone). */
export function readJoinList(text: string): JoinList {
  const table = parseTable(text);
  const identifiers = table.identifiers;
  let countsColumn: number | null = null;
  if (identifiers.length && table.columns > 1) {
    for (let c = 0; c < table.columns && countsColumn === null; c++) {
      if (c === table.column) continue;
      if (table.rows.every((row) => COUNT.test(row.cells[c] ?? ""))) countsColumn = c;
    }
  }
  const counts = countsColumn === null ? null : table.rows.map((row) => Number(row.cells[countsColumn] ?? ""));
  return { table, identifiers, counts, countsColumn };
}

/** The column of counts in words, for the line under a list ("Counts: column 2 (umi)."), or null without counts. */
export function countsWords(list: JoinList): string | null {
  if (list.countsColumn === null) return null;
  const name = list.table.header?.[list.countsColumn];
  return `Counts: column ${String(list.countsColumn + 1)}${name ? ` (${name})` : ""}.`;
}

/** The setting of a join: where each list is read (as typed: `infer`, a release, a range, or empty for each
 *  identifier where the graph holds it), and the one target release and database of both. */
export interface JoinSettings {
  fromA: string;
  fromB: string;
  toRelease: string;
  toDatabase: string;
}

/** IDTrack's default: each list dated from its own identifiers and read at that range. */
export const NO_JOIN_SETTINGS: JoinSettings = { fromA: "infer", fromB: "infer", toRelease: "", toDatabase: "" };

/** Where a list is read, as the api takes it: `infer` as it is, a release as a number, a range as `first-last`, an
 *  empty field `null` (each identifier where the graph holds it); anything else as typed (the api refuses it). */
export function joinFrom(value: string): number | string | null {
  const text = value.trim();
  if (!text) return null;
  if (text === "infer") return text;
  const range = rangeOfArgument(text);
  return range ? rangeArgument(range) : text;
}

/** A field of where a list is read that the api cannot take (empty, `infer`, a release and a range are taken). */
export function notJoinFrom(value: string): boolean {
  const text = value.trim();
  return text !== "" && text !== "infer" && rangeOfArgument(text) === null;
}

/** The setting in the words of its folded line: the one target ("to release 116 · Ensembl gene"), then each list's
 *  reading only where it is not IDTrack's default (`infer`): "A from 67", "B where each holds". */
export function joinPieces(
  settings: JoinSettings,
  graph: Pick<SettingFacts, "snapshot" | "releases" | "dates">,
): SettingPiece[] {
  const target = briefPieces({
    ...graph,
    from: "",
    to: settings.toRelease,
    finalDatabase: settings.toDatabase || null,
    fromDatabase: null,
    inference: true,
    many: true,
  });
  const sides = SIDES.flatMap((side): SettingPiece[] => {
    const value = (side === "a" ? settings.fromA : settings.fromB).trim();
    const label = SIDE_LABEL[side];
    if (value === "infer") return [];
    if (!value) return [[{ text: `${label} where each holds` }]];
    const range = rangeOfArgument(value);
    const known =
      range && range.first <= range.last && graph.releases.includes(range.first) && graph.releases.includes(range.last);
    if (known) return [[{ text: `${label} from ` }, { text: rangeText(range), release: true }]];
    return [[{ text: `${label} from ${value}, not a release` }]];
  });
  return [...target, ...sides];
}

/** The line under a list longer than the server joins (`join_max` of `/limits`): its size, the bound, and IDTrack's own
 *  command for larger lists, with the organism and the target release. */
export function overJoinBound(side: Side, count: number, bound: number, organism: string, toRelease: number): string {
  return `List ${SIDE_LABEL[side]} has ${groupedInteger(count)} identifiers; this server joins at most ${groupedInteger(bound)} per list. Larger lists are joined with IDTrack itself: idtrack join ${organism} a.txt b.txt --to-release ${String(toRelease)}`;
}

/** A count as the page writes it: a whole number grouped, any other as IDTrack writes a float. */
export function countText(value: number): string {
  return Number.isInteger(value) ? groupedInteger(value) : pythonFloat(value);
}

/** The request of a join of two lists read from their texts, with the setting. */
export function joinBody(a: JoinList, b: JoinList, settings: JoinSettings): JoinRequest {
  const to = settings.toRelease.trim();
  return {
    a: a.identifiers,
    b: b.identifiers,
    counts_a: a.counts,
    counts_b: b.counts,
    from_release_a: joinFrom(settings.fromA),
    from_release_b: joinFrom(settings.fromB),
    to_release: /^\d+$/.test(to) ? Number(to) : null,
    to_database: settings.toDatabase || null,
  };
}

/** The words of a class of the join's rows (`REPORT_CLASSES["join"]`): its title in the api's vocabulary, else the
 *  code spaced. */
export function reportClassTitle(vocabulary: Vocabulary, code: string): string {
  return vocabulary.reportClasses.get("join")?.get(code)?.title ?? spaced(code);
}

/** The meaning of a class of the join's rows, or null where the vocabulary gives none. */
export function reportClassMeaning(vocabulary: Vocabulary, code: string): string | null {
  return vocabulary.reportClasses.get("join")?.get(code)?.meaning ?? null;
}

/** A count of the summary for each list (null: that list has no counts). */
export interface PerSide {
  features: Record<Side, number>;
  counts: Record<Side, number | null>;
}

const perSide = (a: JoinCount | undefined, b: JoinCount | undefined): PerSide => ({
  features: { a: a?.features ?? 0, b: b?.features ?? 0 },
  counts: { a: a?.counts ?? null, b: b?.counts ?? null },
});

/** One class of the summary: its code, title, and features (and counts) of each list. */
export interface ClassLine extends PerSide {
  code: string;
  title: string;
}

/** The summary's classes in IDTrack's order (its `classes`, as the report writes them), each by its title. Classes
 *  that neither list holds are left out; `all` keeps them. */
export function classLines(summary: JoinSummary, vocabulary: Vocabulary, all = false): ClassLine[] {
  const a = summary.classes["a"] ?? {};
  const b = summary.classes["b"] ?? {};
  const order = [...new Set([...Object.keys(a), ...Object.keys(b)])];
  return order
    .map((code) => ({ code, title: reportClassTitle(vocabulary, code), ...perSide(a[code], b[code]) }))
    .filter((line) => all || line.features.a + line.features.b > 0);
}

/** One way of joining compared (`JOIN_METHODS`): its title, and per list what it does with the features (per
 *  outcome of `METHOD_OUTCOMES`), or null where it does not apply to that list. */
export interface MethodLine {
  code: string;
  title: string;
  sides: Record<Side, Record<string, JoinCount> | null>;
}

/** The ways of joining compared, in IDTrack's order, each by its title. */
export function methodLines(summary: JoinSummary, vocabulary: Vocabulary): MethodLine[] {
  return Object.entries(summary.methods).map(([code, sides]) => ({
    code,
    title: titleOf(vocabulary, "joinMethods", code),
    sides: { a: sides["a"] ?? null, b: sides["b"] ?? null },
  }));
}

/** The outcomes of a way of joining, in IDTrack's order (the vocabulary's; else as the summary first holds them). */
export function outcomeCodes(lines: readonly MethodLine[], vocabulary: Vocabulary): string[] {
  const known = [...vocabulary.methodOutcomes.keys()];
  if (known.length) return known;
  const found = lines.flatMap((l) => SIDES.flatMap((s) => Object.keys(l.sides[s] ?? {})));
  return [...new Set(found)];
}

/** How a list was read, from the summary (IDTrack's own account): the release or range it was read at, in words
 *  ("56–89"; null: each identifier where the graph holds it), whether its own identifiers dated it, and IDTrack's
 *  sentence of its dating. */
export interface ListReading {
  features: number;
  readAt: string | null;
  dated: boolean;
  dating: string | null;
}

export function listReading(summary: JoinSummary, side: Side): ListReading | null {
  const read = summary.sides[side];
  if (!read) return null;
  const range = rangeOfArgument(read.read_at ?? null);
  return {
    features: read.features,
    readAt: range ? rangeText(range) : null,
    dated: read.from_release === "infer",
    dating: read.dating ?? null,
  };
}

/** A row of the join's table as the page shows it. */
export interface JoinTableRow {
  key: string;
  side: Side;
  /** Its place in its list (from 0). */
  position: number;
  query: string;
  status: string;
  /** The answer in the database asked (genes of a tie joined by `;`); empty without one. */
  target: string;
  symbol: string;
  reportClass: string;
  /** The features of the other list that share a gene with it. */
  partner: string[];
  restsOn: string;
  counts: number | null;
  /** Where the identifier was read (`56-89`, a release; the row's `read_at`, else its list's), for its own conversion;
   *  null: where the graph holds it. */
  readAt: string | null;
}

/** The report's rows, in its order (the first list's, then the second's), each with where it was read. */
export function joinRows(report: JoinReport): JoinTableRow[] {
  const readAt = (side: Side) => report.summary.sides[side]?.read_at ?? null;
  return report.table.map((row: JoinRow) => {
    const side: Side = row.side === "b" ? "b" : "a";
    return {
      key: `${side}${String(row.position)}`,
      side,
      position: row.position,
      query: row.query,
      status: row.status,
      target: row.target || row.gene,
      symbol: row.symbol,
      reportClass: row.report_class,
      partner: row.partner ? row.partner.split(";") : [],
      restsOn: row.rests_on,
      counts: row.counts ?? null,
      readAt: row.read_at || readAt(side),
    };
  });
}

/** The rows of one class (and one list), or every row where no class is chosen. */
export interface JoinFilter {
  reportClass: string | null;
  side: Side | null;
}
export const NO_JOIN_FILTER: JoinFilter = { reportClass: null, side: null };

export function filterJoinRows(rows: readonly JoinTableRow[], filter: JoinFilter): JoinTableRow[] {
  return rows.filter(
    (row) =>
      (filter.reportClass === null || row.reportClass === filter.reportClass) &&
      (filter.side === null || row.side === filter.side),
  );
}

/** The file names of a join's downloads: what made them (the organism, the target release, the graph's digest) and
 *  what they hold, as the api names its TSV and its page. */
export function joinFileName(organism: string, report: JoinReport, format: "json" | "tsv" | "html"): string {
  const digest = (report.provenance.graph_digest ?? "none").slice(0, 12);
  return `idtrack_${organism}_${String(report.summary.to_release)}_${digest}_join.${format}`;
}
