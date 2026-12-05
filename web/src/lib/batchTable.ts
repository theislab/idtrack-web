// The batch's results read for its figure: counts of statuses in the vocabulary's order, the releases the identifiers
// were read at, the rows of the table sorted and filtered. Everything is counted from the api's answer as sent; no
// value is changed, rounded or invented.
import type { ConversionResult, Note, PathStep } from "../api/types";
import { crossesAssembly } from "./path/assembly";
import { NO_VOCABULARY, titleOf, type TermTable, type Vocabulary } from "./vocabulary";

/** The statuses of a batch in the vocabulary's order (the api's), then any status the vocabulary does not name. */
export function statusCounts(results: readonly ConversionResult[], order: readonly string[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const r of results) counts.set(r.status, (counts.get(r.status) ?? 0) + 1);
  const known = order.filter((s) => counts.has(s)).map((s): [string, number] => [s, counts.get(s) ?? 0]);
  const other = [...counts.entries()].filter(([s]) => !order.includes(s));
  return [...known, ...other];
}

/** The prefixes of a match as IDTrack writes it (`copy:exact` -> `["copy"]`). */
export function matchPrefixes(match: string | null): string[] {
  if (!match) return [];
  return match.split(":").slice(0, -1);
}

/** The result was answered as a copy of another item of the batch (its match carries IDTrack's prefix `copy`). */
export function isCopy(result: ConversionResult): boolean {
  return matchPrefixes(result.match).includes("copy");
}

/** A release or a range of releases as IDTrack gives it (`read_at`, `read_at_given`). */
export type ReleaseRange = NonNullable<ConversionResult["read_at"]>;

/** A range in words, as IDTrack writes it in a table: `115` for one release, `74-75` for a range. */
export function rangeText(range: ReleaseRange): string {
  return range.first === range.last ? String(range.first) : `${String(range.first)}-${String(range.last)}`;
}

/** A range for a page: `115`, or `74–75` with an en dash. */
export function rangeWords(range: ReleaseRange): string {
  return rangeText(range).replace("-", "–");
}

/** Whether two ranges are the same releases (either may be none). */
export function sameRange(a: ReleaseRange | null, b: ReleaseRange | null): boolean {
  return a === null || b === null ? a === b : a.first === b.first && a.last === b.last;
}

/** The release or range a result was read at: its `read_at` where the graph matched it (`graph_id`), else none. A
 *  result the graph did not match was read at no release, whatever release the request gave. */
export function readAt(result: ConversionResult): ReleaseRange | null {
  return result.graph_id === null ? null : result.read_at;
}

/** How many results were read at each release or range (`readAt`, by `rangeWords`, the latest first), and how many
 *  were read at none. */
export function readAtCounts(results: readonly ConversionResult[]): { byRelease: [string, number][]; none: number } {
  const counts = new Map<string, { first: number; last: number; n: number }>();
  let none = 0;
  for (const r of results) {
    const range = readAt(r);
    if (range === null) {
      none += 1;
      continue;
    }
    const key = rangeWords(range);
    const held = counts.get(key);
    if (held) held.n += 1;
    else counts.set(key, { ...range, n: 1 });
  }
  const byRelease = [...counts.entries()]
    .sort((a, b) => b[1].first - a[1].first || b[1].last - a[1].last)
    .map(([key, { n }]): [string, number] => [key, n]);
  return { byRelease, none };
}

/** How an identifier was read, in one class for filtering (the first that applies, in this order): answered as
 *  another item's copy, through a synonym, with letter case or separators ignored, a version newer than the graph read
 *  as the latest, as written; or not read at all. Each class but the last is a part of IDTrack's `match`
 *  (`READ_PARTS`), and is said by that part's title in the vocabulary. */
export type ReadKind = "copy" | "synonym" | "case" | "separator" | "newer_version" | "written" | "not_read";

/** The part of IDTrack's `match` each class is (a prefix, or the step), by its code. */
const READ_PARTS: Record<Exclude<ReadKind, "not_read">, [TermTable, string]> = {
  copy: ["matchPrefixes", "copy"],
  synonym: ["matchPrefixes", "synonym"],
  case: ["matchSteps", "case"],
  separator: ["matchSteps", "separator"],
  newer_version: ["matchSteps", "version_newer_than_graph"],
  written: ["matchSteps", "exact"],
};

/** A class of reading in words: the title of its part of IDTrack's `match`; a row that was not read is said so. */
export function readWords(vocabulary: Vocabulary, kind: ReadKind): string {
  if (kind === "not_read") return "not read";
  const [table, code] = READ_PARTS[kind];
  return titleOf(vocabulary, table, code);
}

export function readKind(result: ConversionResult): ReadKind {
  if (!result.match) return "not_read";
  const parts = result.match.split(":");
  const step = parts.pop() ?? "";
  if (parts.includes("copy")) return "copy";
  if (parts.includes("synonym")) return "synonym";
  if (step === "case") return "case";
  if (step === "separator") return "separator";
  if (step === "version_newer_than_graph") return "newer_version";
  return "written";
}

/** The note of IDTrack that already says a row's reading: a row whose notes hold it as a warning says how it was read
 *  in that note, never folded, and not a second time in its reading. */
const READ_NOTE: Partial<Record<ReadKind, string>> = {
  copy: "match_copy",
  synonym: "match_synonym",
  case: "match_case",
  separator: "match_separator",
  newer_version: "match_version_newer_than_graph",
};

/** A warning of the row says how it was read (through a synonym, without letter case, as a copy…). */
export function noteSaysReading(row: Pick<BatchRow, "read" | "notes">): boolean {
  const code = READ_NOTE[row.read];
  return code !== undefined && row.notes.some((n) => n.tone === "warning" && n.code === code);
}

/** How a row was read, in two parts: the way (`readWords`) and the release with how it came about ("at 74–75, as
 *  given"; null where it was not read). `fromList`: the range the list was read at by its dating. */
export interface Reading {
  kind: ReadKind;
  release: string | null;
}

export function readingOf(row: Pick<BatchRow, "read" | "result">, fromList: ReleaseRange | null = null): Reading {
  const r = row.result;
  const how = releaseHow(r);
  const range = readAt(r);
  const given = (asked: ReleaseRange | null) =>
    fromList !== null && sameRange(asked, fromList) ? "from the list" : "as given";
  const release =
    how === "none" || range === null
      ? null
      : how === "default"
        ? `at ${rangeWords(range)}`
        : how === "fallback"
          ? `at ${rangeWords(range)}, not ${r.read_at_given ? rangeWords(r.read_at_given) : ""} ${given(r.read_at_given)}`
          : `at ${rangeWords(range)}, ${given(r.read_at_given)}`;
  return { kind: row.read, release };
}

/** The list's reading: the way and the release most of its read rows share (each the commonest; null where no row
 *  was read). Said once over the table; a row says only how its own reading differs. */
export function listReading(
  rows: readonly Pick<BatchRow, "read" | "result">[],
  fromList: ReleaseRange | null = null,
): Reading | null {
  const kinds = new Map<ReadKind, number>();
  const releases = new Map<string, number>();
  for (const row of rows) {
    if (row.result.graph_id === null) continue;
    const reading = readingOf(row, fromList);
    kinds.set(reading.kind, (kinds.get(reading.kind) ?? 0) + 1);
    if (reading.release !== null) releases.set(reading.release, (releases.get(reading.release) ?? 0) + 1);
  }
  const mode = <K>(m: Map<K, number>): K | null => {
    let best: K | null = null;
    let n = 0;
    for (const [k, c] of m) if (c > n) [best, n] = [k, c];
    return best;
  };
  const kind = mode(kinds);
  return kind === null ? null : { kind, release: mode(releases) };
}

/** What a row says of its reading where it differs from the list's: its way, unless a warning of the row says it
 *  (or the row was not read: its status says so); its release, unless a warning says it (a release given that the
 *  graph does not hold). Null where the row says nothing. */
export function readingDiffers(
  row: BatchRow,
  list: Reading | null,
  fromList: ReleaseRange | null = null,
  vocabulary: Vocabulary = NO_VOCABULARY,
): string | null {
  if (row.result.graph_id === null) return null;
  const own = readingOf(row, fromList);
  const said = new Set<string>(row.notes.filter((n) => n.tone === "warning").map((n) => n.code));
  const code = READ_NOTE[own.kind];
  const kind = own.kind !== list?.kind && !(code && said.has(code)) ? readWords(vocabulary, own.kind) : null;
  const release =
    own.release !== null && own.release !== list?.release && !said.has("read_at_another_release") ? own.release : null;
  return [kind, release].filter((p) => p !== null).join(", ") || null;
}

/** How the release an identifier was read at came about: given (`read_at_given`), set aside for another (the graph
 *  does not hold the identifier at the release given: `read_at_fallback`), or by IDTrack's default reading (no release
 *  given: where it holds at the target, else at its latest release); none when it was not read. */
export type ReleaseHow = "given" | "fallback" | "default" | "none";
export function releaseHow(result: ConversionResult): ReleaseHow {
  if (readAt(result) === null) return "none";
  if (result.read_at_fallback) return "fallback";
  return result.read_at_given === null ? "default" : "given";
}

/** A row of the results table: the result, its place in the input, and what the table shows and filters by. */
export interface BatchRow {
  /** The place in the input, from 0. */
  index: number;
  result: ConversionResult;
  /** The targets of the best answer (none for `no_target`: its candidates are genes, not answers). */
  answers: string[];
  /** The Ensembl genes of the best answer at the target release, each once (for `no_target`, the genes reached). */
  genes: string[];
  read: ReadKind;
  /** The place of what decided the answer (`decided_by`) in IDTrack's order of its kinds (from 0), or null where the
   *  result names none. */
  decided: number | null;
  /** IDTrack's notes of the result, in its order. */
  notes: Note[];
  /** Some note is a warning (it changes how far the answer can be trusted). */
  care: boolean;
  /** The other rows (by index) whose best answer shares a target with this row's, of another identifier. */
  shared: number[];
  /** The genes of the candidates below the best (each once, in rank order): the identifier leads to them too. */
  otherGenes: string[];
  /** What the paths of the best answer crossed, where the result has its paths (null: asked without them). */
  crossed: Crossed | null;
}

/** The kinds of step a path can cross, in the order of a reader's walk through Ensembl's history (DESIGN.md, the
 *  figure grammar: each kind is one glyph and hue). */
export const CROSSINGS = [
  "version",
  "replaced",
  "split",
  "merge",
  "handoff",
  "remap",
  "shared_identifier",
  "external",
] as const;
export type Crossing = (typeof CROSSINGS)[number];

/** The code of IDTrack each kind of step is (a step reason or a step kind of the vocabulary), whose title says it; the
 *  two that are no code of IDTrack (a step that crosses assemblies, an entry through another database's record) are
 *  said in the page's own words, as what the path drawing shows. */
const CROSSING_CODES: Partial<Record<Crossing, [TermTable, string]>> = {
  version: ["stepReasons", "new_version"],
  replaced: ["stepReasons", "replaced"],
  split: ["stepReasons", "split"],
  merge: ["stepReasons", "merge"],
  remap: ["stepReasons", "self_loop"],
  shared_identifier: ["stepKinds", "shared_identifier"],
};
const CROSSING_OWN: Partial<Record<Crossing, string>> = {
  handoff: "onto another assembly",
  external: "read through another database",
};

/** A kind of step in words: the title of its code in the vocabulary, or the page's words for the two that are no code. */
export function crossingWords(vocabulary: Vocabulary, kind: Crossing): string {
  const code = CROSSING_CODES[kind];
  return code ? titleOf(vocabulary, code[0], code[1]) : (CROSSING_OWN[kind] ?? kind);
}

/** One step of Ensembl's history on a best path, in Ensembl's direction (its event's old and new release), with its
 *  step reason as IDTrack writes it (`reason`; a crossing of assemblies is the reason of the step that crossed). */
export interface CrossedEvent {
  kind: "version" | "replaced" | "split" | "merge" | "handoff" | "remap";
  reason: string;
  old: number;
  new: number;
}

export interface Crossed {
  /** The kinds the best paths cross (each once). */
  kinds: Set<Crossing>;
  /** Every history step of the best paths, each once, in the order of the walk; a step that crosses assemblies is
   *  counted also as its own kind (a new version, a replacement, a split or a merge). */
  events: CrossedEvent[];
}

/** An Ensembl stable id without its version (`ENSG00000141510.5` -> `ENSG00000141510`). */
const stableId = (id: string | null) => (id ? (/^(.+)\.\d+$/.exec(id)?.[1] ?? id) : id);

/** The kind of a history step by its reason (IDTrack's `step_reasons`): a new version of the same stable id, another
 *  id (a replacement), a split, a merge (a split and merge at once counts as both), a re-mapping of a gene to itself. */
function historyKinds(step: PathStep): CrossedEvent["kind"][] {
  if (step.kind === "self_loop") return ["remap"];
  switch (step.reason) {
    case "new_version":
      return ["version"];
    case "replaced":
      return ["replaced"];
    case "split":
      return ["split"];
    case "merge":
      return ["merge"];
    case "split_and_merge":
      return ["split", "merge"];
    default:
      return stableId(step.source) === stableId(step.target) ? ["version"] : ["replaced"];
  }
}

/** What the paths of a result's best answer crossed: the steps of every best candidate (its path, then its final
 *  path), each once. Read from the explained path the api sent; null without it. */
export function crossedOf(result: ConversionResult): Crossed | null {
  const steps = result.path?.steps;
  if (!result.path || !steps) return null;
  const kinds = new Set<Crossing>();
  const events: CrossedEvent[] = [];
  const seen = new Set<number>();
  const nodes = new Map(result.path.nodes.map((n) => [n.id, n]));
  for (const candidate of result.candidates.filter((c) => c.best)) {
    for (const index of [...candidate.path, ...candidate.final_path]) {
      const step = steps[index];
      if (!step || seen.has(index)) continue;
      seen.add(index);
      if (step.kind === "history" || step.kind === "self_loop") {
        const old = step.old_release ?? step.release;
        const next = step.new_release ?? step.release;
        for (const kind of historyKinds(step)) {
          kinds.add(kind);
          if (old !== null && next !== null) events.push({ kind, reason: step.reason, old, new: next });
        }
        if (crossesAssembly(step)) {
          kinds.add("handoff");
          if (old !== null && next !== null) events.push({ kind: "handoff", reason: step.reason, old, new: next });
        }
      } else if (step.kind === "shared_identifier") kinds.add("shared_identifier");
      else if (step.kind === "entry") {
        const from = step.source === null ? undefined : nodes.get(step.source);
        if (from && (from.kind === "external" || from.kind === "synonym")) kinds.add("external");
      }
    }
  }
  return { kinds, events };
}

/** The rows of a batch, built in one pass over its results (and one over their answers for the shared targets). */
export function batchRows(results: readonly ConversionResult[], vocabulary: Vocabulary = NO_VOCABULARY): BatchRow[] {
  return linkShared(results.map((result, index) => batchRow(result, index, vocabulary)));
}

/** The row of one result (its place among the rows that share its answer is set by `linkShared`). */
export function batchRow(result: ConversionResult, index: number, vocabulary: Vocabulary = NO_VOCABULARY): BatchRow {
  const decidedAt = result.decided_by === null ? -1 : [...vocabulary.decidedBy.keys()].indexOf(result.decided_by);
  const best = result.candidates.filter((c) => c.best);
  return {
    index,
    result,
    answers: result.no_target ? [] : best.map((c) => c.target),
    genes: [...new Set(best.map((c) => c.gene))],
    read: readKind(result),
    decided: result.decided_by === null ? null : decidedAt >= 0 ? decidedAt : vocabulary.decidedBy.size,
    notes: result.notes,
    care: result.notes.some((n) => n.tone === "warning"),
    shared: [],
    otherGenes: result.no_target
      ? []
      : [...new Set(result.candidates.filter((c) => !c.best).map((c) => c.gene))].filter(
          (g) => !best.some((c) => c.gene === g),
        ),
    crossed: crossedOf(result),
  };
}

/** Every gene the rows reach, each once and sorted: the genes of each best answer and every other gene reached below
 *  it. Whatever a row draws or a file writes of a gene's names is asked for all of them, never only for those a
 *  closed row shows, so that no gene reached is drawn or written without the names it has. */
export function reachedGenes(rows: readonly BatchRow[]): string[] {
  return [...new Set(rows.flatMap((r) => [...r.genes, ...r.otherGenes]))].sort();
}

/** Each row's `shared`: the other rows, of another identifier, whose best answer shares a target with its own. */
export function linkShared(rows: BatchRow[]): BatchRow[] {
  const byAnswer = new Map<string, number[]>();
  for (const row of rows)
    for (const answer of new Set(row.answers)) {
      const list = byAnswer.get(answer);
      if (list) list.push(row.index);
      else byAnswer.set(answer, [row.index]);
    }
  for (const indices of byAnswer.values()) {
    if (indices.length < 2) continue;
    for (const i of indices) {
      const row = rows[i];
      if (!row) continue;
      const others = indices.filter((j) => j !== i && rows[j]?.result.query_id !== row.result.query_id);
      if (others.length) row.shared = [...new Set([...row.shared, ...others])].sort((x, y) => x - y);
    }
  }
  return rows;
}

/** The answers given to several identifiers (targets shared by rows of different identifiers), and their rows. */
export function sharedAnswers(rows: readonly BatchRow[]): { answers: number; rows: number } {
  const answers = new Set<string>();
  let count = 0;
  for (const row of rows) {
    if (!row.shared.length) continue;
    count += 1;
    for (const answer of row.answers) {
      if (row.shared.some((j) => rows[j]?.answers.includes(answer))) answers.add(answer);
    }
  }
  return { answers: answers.size, rows: count };
}

export type SortKey = "order" | "identifier" | "status" | "answer" | "release" | "decided" | "evidence" | "candidates";
export interface Sort {
  key: SortKey;
  descending: boolean;
}

const collator = new Intl.Collator("en", { numeric: true, sensitivity: "variant" });

/** Rows in the order asked; ties keep the input order, and rows without the value come last in either direction. */
export function sortRows(rows: readonly BatchRow[], sort: Sort, statusOrder: readonly string[]): BatchRow[] {
  const rank = (status: string) => {
    const i = statusOrder.indexOf(status);
    return i < 0 ? statusOrder.length : i;
  };
  const value = (row: BatchRow): string | number | null => {
    switch (sort.key) {
      case "order":
        return row.index;
      case "identifier":
        return row.result.query_id;
      case "status":
        return rank(row.result.status);
      case "answer":
        return row.genes[0] ?? row.answers[0] ?? null;
      case "release":
        return readAt(row.result)?.first ?? null;
      case "decided":
        return row.decided;
      case "evidence":
        return row.notes.filter((n) => n.tone === "warning").length * 100 + row.notes.length;
      case "candidates":
        return row.result.candidates.length;
    }
  };
  const sign = sort.descending ? -1 : 1;
  return [...rows].sort((a, b) => {
    const x = value(a);
    const y = value(b);
    if (x === null || y === null) {
      if (x === null && y !== null) return 1;
      if (y === null && x !== null) return -1;
      return a.index - b.index;
    }
    const order = typeof x === "number" && typeof y === "number" ? x - y : collator.compare(String(x), String(y));
    return order === 0 ? a.index - b.index : sign * order;
  });
}

/** What decided a row, as one key of the table's chips: the kind of statement IDTrack names (`decided_by`); where it
 *  names none, a row without an answer at the target, or an answer IDTrack does not say a kind of (the answers of a
 *  range's releases differ). The two keys are no code of IDTrack. */
export const DECIDED_NO_ANSWER = "(no answer)";
export const DECIDED_UNSTATED = "";
export function decidedKey(row: BatchRow): string {
  const r = row.result;
  if (r.decided_by) return r.decided_by;
  if (!row.answers.length && !row.genes.length) return DECIDED_NO_ANSWER;
  return DECIDED_UNSTATED;
}

/** What the table shows: rows of the statuses, readings and kinds of what decided chosen (all of a kind when none of it is
 *  chosen), only the rows that need care or share an answer when asked, whose identifier, reading or answer holds the
 *  text. */
export interface RowFilter {
  statuses: ReadonlySet<string>;
  reads?: ReadonlySet<ReadKind>;
  /** Keys of `decidedKey`: codes of `decided_by`, or what stands for a row no kind decided. */
  decided?: ReadonlySet<string>;
  /** Rows whose best paths cross any of these kinds of step. */
  crossings?: ReadonlySet<Crossing>;
  care?: boolean;
  shared?: boolean;
  /** Rows whose identifier leads to other genes below the best. */
  several?: boolean;
  /** Rows read at another release than the one given (or, none given, before the target by the default reading). */
  elsewhere?: boolean;
  /** Not-found rows in the form of a spreadsheet's date. */
  dates?: boolean;
  /** Rows answered as another item's copy. */
  copies?: boolean;
  /** Only these rows (by index), where given. */
  only?: ReadonlySet<number> | null;
  text?: string;
}

/** A row read elsewhere than the release given, or (none given) by the default reading at another release than the
 *  target (where the identifier does not hold at the target). */
export function readElsewhere(row: BatchRow): boolean {
  const how = releaseHow(row.result);
  const range = readAt(row.result);
  return how === "fallback" || (how === "default" && range !== null && range.last !== row.result.to_release);
}

/** Several genes reached: the best answer is one gene (not a tie) and the identifier leads to other genes below it. */
export function leadsToOthers(row: BatchRow): boolean {
  return row.result.status === "converted" && row.otherGenes.length > 0;
}

/** A row whose identifier, read as a name of a database, that database names otherwise at the target release. */
export interface RenamedRow {
  index: number;
  /** The name as the graph read it (`graph_id`). */
  read: string;
  /** The ids the database gives the answer at the target. */
  now: string[];
}

/** The rows read as a name of `database` (among the result's `from_databases`) whose answer the database names
 *  otherwise at the target: none of the answer's ids there is the name as read. The ids at the target are the rows'
 *  answers where the batch answered in that database (`names` null), else each best gene's ids from `names`. A row
 *  whose answer has no id there is not counted (it is not named otherwise, it is not named). */
export function renamedRows(
  rows: readonly BatchRow[],
  database: string,
  names: ReadonlyMap<string, readonly string[] | null> | null,
): RenamedRow[] {
  const out: RenamedRow[] = [];
  for (const row of rows) {
    const r = row.result;
    if ((r.status !== "converted" && r.status !== "tie") || r.graph_id === null) continue;
    if (!r.from_databases.includes(database)) continue;
    const now = names ? [...new Set(row.genes.flatMap((g) => names.get(g) ?? []))] : [...new Set(row.answers)];
    if (!now.length || now.includes(r.graph_id)) continue;
    out.push({ index: row.index, read: r.graph_id, now });
  }
  return out;
}

/** An identifier IDTrack names as a date a spreadsheet made of a symbol (its note `spreadsheet_date`). */
export function spreadsheetDate(row: Pick<BatchRow, "notes">): boolean {
  return row.notes.some((n) => n.code === "spreadsheet_date");
}

export function filterRows(rows: readonly BatchRow[], filter: RowFilter): BatchRow[] {
  const needle = (filter.text ?? "").trim().toLowerCase();
  const { statuses, reads, decided, crossings } = filter;
  return rows.filter((row) => {
    const r = row.result;
    if (statuses.size && !statuses.has(r.status)) return false;
    if (reads?.size && !reads.has(row.read)) return false;
    if (decided?.size && !decided.has(decidedKey(row))) return false;
    if (crossings?.size && ![...crossings].some((k) => row.crossed?.kinds.has(k))) return false;
    if (filter.care && !row.care) return false;
    if (filter.shared && !row.shared.length) return false;
    if (filter.several && !leadsToOthers(row)) return false;
    if (filter.elsewhere && !readElsewhere(row)) return false;
    if (filter.dates && !spreadsheetDate(row)) return false;
    if (filter.copies && !isCopy(r)) return false;
    if (filter.only && !filter.only.has(row.index)) return false;
    if (!needle) return true;
    return [r.query_id, r.graph_id ?? "", ...row.answers, ...r.candidates.map((c) => c.gene)].some((v) =>
      v.toLowerCase().includes(needle),
    );
  });
}

/** What a batch's rows add up to, for its readouts: every count is of rows (identifiers), from the answer as sent. */
export interface BatchSummary {
  identifiers: number;
  distinct: number;
  care: number;
  several: number;
  /** Rows whose answer rests on a link through a shared identifier (IDTrack's note `shared_identifier`). */
  sharedIdentifier: number;
  shared: { answers: number; rows: number };
  /** Read elsewhere than the release given. */
  fallback: number;
  /** Read by the default reading at another release than the target. */
  readBefore: number;
  dates: number;
  copies: number;
  /** Whether the answer holds the paths (every row with a candidate has its path). */
  paths: boolean;
  /** Rows whose best paths cross each kind of step (only with the paths). */
  crossings: Map<Crossing, number>;
  /** Rows whose best paths hold a split or a merge (each row once). */
  splitOrMerge: number;
  /** The history steps of the best paths by the release of their event's new side, then by kind: each row counted once
   *  per release and kind. */
  events: Map<number, Map<CrossedEvent["kind"], number>>;
  /** The identifiers whose best paths took a step of Ensembl's history at each release (each row once). */
  eventRows: Map<number, number>;
}

export function summaryOf(rows: readonly BatchRow[]): BatchSummary {
  const crossings = new Map<Crossing, number>();
  const events = new Map<number, Map<CrossedEvent["kind"], number>>();
  const eventRows = new Map<number, number>();
  let paths = rows.length > 0;
  let splitOrMerge = 0;
  const summary = {
    identifiers: rows.length,
    distinct: new Set(rows.map((r) => r.result.query_id)).size,
    care: 0,
    several: 0,
    sharedIdentifier: 0,
    shared: sharedAnswers(rows),
    fallback: 0,
    readBefore: 0,
    dates: 0,
    copies: 0,
  };
  for (const row of rows) {
    const r = row.result;
    if (row.care) summary.care += 1;
    if (leadsToOthers(row)) summary.several += 1;
    if (row.notes.some((n) => n.code === "shared_identifier")) summary.sharedIdentifier += 1;
    const how = releaseHow(r);
    if (how === "fallback") summary.fallback += 1;
    else if (readElsewhere(row)) summary.readBefore += 1;
    if (spreadsheetDate(row)) summary.dates += 1;
    if (isCopy(r)) summary.copies += 1;
    if (r.candidates.length && !row.crossed) paths = false;
    if (!row.crossed) continue;
    for (const kind of row.crossed.kinds) crossings.set(kind, (crossings.get(kind) ?? 0) + 1);
    if (row.crossed.kinds.has("split") || row.crossed.kinds.has("merge")) splitOrMerge += 1;
    const once = new Set<string>();
    for (const release of new Set(row.crossed.events.map((e) => e.new)))
      eventRows.set(release, (eventRows.get(release) ?? 0) + 1);
    for (const e of row.crossed.events) {
      const key = `${String(e.new)}|${e.kind}`;
      if (once.has(key)) continue;
      once.add(key);
      const at = events.get(e.new) ?? new Map<CrossedEvent["kind"], number>();
      at.set(e.kind, (at.get(e.kind) ?? 0) + 1);
      events.set(e.new, at);
    }
  }
  return { ...summary, paths, crossings, splitOrMerge, events, eventRows };
}

/** The history steps of a row as IDTrack's step reasons, in Ensembl's direction (`split 69->70; new_version
 *  75->76`), for a table: each step once (a crossing of assemblies is the step that crossed, not a step of its own). */
export function eventsWords(crossed: Crossed | null): string {
  if (!crossed) return "";
  const seen = new Set<string>();
  const out: string[] = [];
  for (const e of crossed.events) {
    const text = `${e.reason} ${String(e.old)}->${String(e.new)}`;
    if (!seen.has(text)) {
      seen.add(text);
      out.push(text);
    }
  }
  return out.join("; ");
}

/** A kind of history step with its count, for the page (`new version 2`): the kind's words (`crossingWords`). */
export function eventCount(vocabulary: Vocabulary, kind: CrossedEvent["kind"], n: number): string {
  return `${crossingWords(vocabulary, kind)} ${String(n)}`;
}

/** Counts of a property of the rows, in the order given, then any value not in it; values without rows left out. */
export function countBy<K>(
  rows: readonly BatchRow[],
  of: (row: BatchRow) => K,
  order: readonly K[] = [],
): [K, number][] {
  const counts = new Map<K, number>();
  for (const row of rows) {
    const k = of(row);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return [
    ...order.filter((k) => counts.has(k)).map((k): [K, number] => [k, counts.get(k) ?? 0]),
    ...[...counts.entries()].filter(([k]) => !order.includes(k)),
  ];
}
