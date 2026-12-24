// The pairs of a join (`POST …/join`), read from the rows of IDTrack's report: which row of list A meets which row of
// list B by equal names or IDs, and which by the gene their history leads to. The report says of each row what every way
// of joining does with it; a drawing and a table of pairs need the two rows of each pair, so they are found here by the
// report's own rules (IDTrack's documentation, "The methods compared") from the columns it compares: `exact_id`,
// `exact_symbol` and `gene`. tests/joinPairs.test.ts holds each row's pairs to what the report says of it.
//
// An identifier that a list repeats is one entry with all its rows, since each of them has the same answer: a name that
// stands a thousand times in both lists is one pair, not a million. Different identifiers of one gene (its transcripts)
// do pair each with each.
import type { ConversionResult, JoinedIdentifier, JoinRow, JoinSummary } from "../../api/types";
import { countedAs } from "../answer/count";
import { noGeneOf } from "../list/noGenes";
import type { Caution } from "../list/outcome";

export const SIDES = ["a", "b"] as const;
export type Side = (typeof SIDES)[number];
/** The two lists as the page calls them. */
export const LIST: Record<Side, string> = { a: "list A", b: "list B" };

/** What a pair needs of a row of IDTrack's report. */
export type PairRow = Pick<
  JoinRow,
  | "side"
  | "position"
  | "query"
  | "gene"
  | "symbol"
  | "target"
  | "status"
  | "route"
  | "read_at"
  | "report_class"
  | "notes"
  | "exact_id"
  | "exact_symbol"
> & {
  /** The cell compared where its list was compared by a column beside its own (./beside.ts). */
  beside?: string | null;
  /** The gene whose name it was at the date of its list, where that is another (./atDate.ts). */
  then?: string | null;
  /** The other genes that had the name, or have it too, in the words of a list (./also.ts). */
  also?: Caution | null;
  /** What a fault of the server kept back of it, where it did. */
  untold?: Untold;
};

/** What could not be told of a row: whether it was another gene's name at the date of its list, and what its genes are
 *  called. A pair rests on neither. */
export interface Untold {
  date: boolean;
  name: boolean;
}
const ALL_TOLD: Untold = { date: false, name: false };

/** Where the two lists of a join were read, and what both were converted to. */
export type JoinRead = Pick<JoinSummary, "to_release" | "to_database"> & {
  sides: Record<string, Pick<JoinSummary["sides"][string], "read_at" | "dating">>;
};

/** The rows of two lists with what pairs them: IDTrack's report (`JoinReport`), or the same of lists converted in parts
 *  (./parts.ts). */
export interface JoinRows {
  summary: JoinRead & {
    /** The ways of joining that apply: null where a list has nothing for one. */
    methods: Record<string, Record<string, unknown>>;
  };
  table: readonly PairRow[];
}

/** The strength of a link of the history, by the weaker of its two rows: Ensembl's own record, a successor by
 *  transcripts, or an inferred link. */
export type Ground = "recorded" | "transcripts" | "inferred";
const GROUNDS: readonly Ground[] = ["recorded", "transcripts", "inferred"];
const GROUND: Record<string, Ground> = { transcript_record: "transcripts", inferred: "inferred" };

/** Releases one after another, the first and the last of them. */
export type Run = readonly [first: number, last: number];

/** What an identifier is to a gene where it was read, and the runs of releases at which it is that. */
export interface Tenure {
  kind: JoinedIdentifier["kind"];
  releases: readonly Run[];
}

/** An identifier of one list, with its row or, where the list repeats it, its rows. */
export interface JoinFeature {
  key: string;
  side: Side;
  /** Its places in its list (from 0). */
  rows: readonly number[];
  query: string;
  /** The genes of its answer (several: a tie), with their versions; none without an answer. */
  genes: readonly string[];
  /** What it is to each of them (none where the API was not asked). */
  tenures: ReadonlyMap<string, Tenure>;
  /** What each of the genes is called at the target release, as the report writes it. */
  symbol: string;
  /** The answer in the database asked. */
  target: string;
  status: ConversionResult["status"];
  ground: Ground;
  reportClass: string;
  /** Its genes lie outside the reference sequence: on a haplotype, a patch or an alternative locus. */
  outside: boolean;
  /** The genes on the reference sequence that its own are copies of, where they were found (./copies.ts). */
  references: readonly string[];
  /** What its own table calls it beside, where the lists were compared by that (./beside.ts). */
  beside: string | null;
  /** What the gene is called whose name it was at the date of its list, where that is another one (./atDate.ts). */
  then: string | null;
  /** The other genes that had the name, or have it too, in the words of a list (./also.ts); null: none, or `then` says
   *  it. */
  also: Caution | null;
  untold: Untold;
  /** Where it was read (`75`, `56-89`; null: where the data holds it). */
  readAt: string | null;
}

/** What the genes of a row are counted as (../answer/count.ts), by their symbols, which the report writes gene by gene;
 *  `nameless`: these could not be told. */
export const countedInRow = (symbol: string, nameless: boolean): "gene" | "gene ID" =>
  nameless ? "gene ID" : countedAs(symbol.split(";"));

/** How two rows meet: by equal names or IDs and by history; by history alone; by equal names of two genes; by equal
 *  names that nothing shows to be one gene, nor two. */
export type Meeting = "both" | "history" | "apart" | "unsettled";

export interface JoinPair {
  key: string;
  a: JoinFeature;
  b: JoinFeature;
  /** They meet by the gene on the reference sequence, of which one of them, or each, gives a copy elsewhere. */
  copy: boolean;
  meeting: Meeting;
  ground: Ground;
}

/** What the two lists are joined by where nothing reads their history. */
export type Exact = "name" | "id" | "id or name";

export interface JoinPairs {
  features: Record<Side, readonly JoinFeature[]>;
  /** What stands in a list and for no gene of its sample (lib/list/noGenes.ts): no part of what is joined. */
  apart: Record<Side, readonly JoinFeature[]>;
  /** Every pair, in the order of list A, then of list B. */
  pairs: readonly JoinPair[];
  /** The identifiers that meet none of the other list, by history or by name. */
  alone: Record<Side, readonly JoinFeature[]>;
  /** What an exact join of the two compares; null where they hold nothing to compare (names in one, IDs in the other). */
  exact: Exact | null;
  /** The genes in both lists, and those of them that an exact join finds: a gene is in both where rows of the two meet
   *  by it and one of them leads to it alone. Two ties that meet (`Y_RNA` in both lists) share up to hundreds of genes,
   *  of which nothing says that a list holds any: `open` counts these pairs. */
  genes: {
    both: number;
    exact: number;
    open: number;
    /** Those that are in both only through a tie. */
    tied: number;
    /** Those that are in both only as a copy outside the reference sequence and the gene on it. */
    copied: number;
  };
}

/** The gene on the reference sequence, by each of its copies elsewhere. */
export type References = ReadonlyMap<string, string>;

/** The genes that two identifiers share: those of both answers or, where they share none, the one on the reference
 *  sequence that one is, or both are, a copy of. */
export function sharedGenes(a: JoinFeature, b: JoinFeature): string[] {
  const shared = a.genes.filter((gene) => b.genes.includes(gene));
  if (shared.length) return shared;
  const others = reachedOf(b);
  return [...new Set(reachedOf(a).filter((gene) => others.includes(gene)))];
}

/** The genes by which an identifier meets another: its own, and those on the reference sequence they are copies of. */
const reachedOf = ({ genes, references }: Pick<JoinFeature, "genes" | "references">): readonly string[] =>
  references.length ? [...genes, ...references] : genes;

const isOfGene = ({ query }: PairRow) => noGeneOf(query) === null;

const listed = (text: string) => (text ? text.split(";") : []);

/** The rows of a list by their identifier, in the list's order. */
function rowsByQuery(rows: readonly PairRow[]): PairRow[][] {
  const held = new Map<string, PairRow[]>();
  for (const row of rows) {
    const same = held.get(row.query);
    if (same) same.push(row);
    else held.set(row.query, [row]);
  }
  return [...held.values()];
}

/** What each identifier is to each of its genes, by its list and itself. */
function tenuresOf(each: readonly JoinedIdentifier[]): ReadonlyMap<string, ReadonlyMap<string, Tenure>> {
  const held = new Map<string, Map<string, Tenure>>();
  for (const { side, identifier, gene, kind, releases } of each) {
    const key = `${side}${identifier}`;
    const runs = releases.map(([first = 0, last = first]): Run => [first, last]);
    const of = held.get(key) ?? new Map<string, Tenure>();
    held.set(key, of.set(gene, { kind, releases: runs }));
  }
  return held;
}

const NONE: ReadonlyMap<string, Tenure> = new Map();

function featureOf(
  row: PairRow,
  rows: readonly PairRow[],
  summary: JoinRead,
  tenures: ReturnType<typeof tenuresOf>,
  references: References,
): JoinFeature {
  const side: Side = row.side === "b" ? "b" : "a";
  const genes = listed(row.gene);
  return {
    key: `${side}${String(row.position)}`,
    side,
    rows: rows.map((r) => r.position),
    query: row.query,
    genes,
    tenures: tenures.get(`${side}${row.query}`) ?? NONE,
    symbol: row.symbol,
    target: row.target,
    // The report writes the status of its conversion, one of the same words.
    status: row.status as ConversionResult["status"],
    ground: GROUND[row.route] ?? "recorded",
    reportClass: row.report_class,
    outside: row.notes.split(";").includes("outside_reference"),
    references: genes.flatMap((gene) => references.get(gene) ?? []),
    beside: row.beside ?? null,
    then: row.then ?? null,
    also: row.then ? null : (row.also ?? null),
    untold: row.untold ?? ALL_TOLD,
    readAt: row.read_at || (summary.sides[side]?.read_at ?? null),
  };
}

/** The rows of a list by each key they hold. */
function indexOf<T>(rows: readonly T[], keys: (row: T) => readonly string[]): Map<string, number[]> {
  const index = new Map<string, number[]>();
  rows.forEach((row, i) => {
    for (const key of keys(row)) {
      const held = index.get(key);
      if (held) held.push(i);
      else index.set(key, [i]);
    }
  });
  return index;
}

/** For each row of one list the rows of the other an exact join gives it: those with its gene ID and, where none has
 *  it, those with its name whose ID its own list does not hold. */
function exactPartners(own: readonly PairRow[], other: readonly PairRow[], byId: boolean, byName: boolean) {
  const ids = indexOf(other, (row) => (row.exact_id ? [row.exact_id] : []));
  const names = indexOf(other, (row) => (row.exact_symbol ? [row.exact_symbol] : []));
  const ownIds = new Set(own.map((row) => row.exact_id));
  return own.map((row) => {
    const sameId = byId ? (ids.get(row.exact_id) ?? []) : [];
    if (sameId.length || !byName) return sameId;
    const sameName = names.get(row.exact_symbol) ?? [];
    return byId ? sameName.filter((i) => !ownIds.has(other[i]?.exact_id ?? "")) : sameName;
  });
}

function exactOf(summary: JoinRows["summary"]): Exact | null {
  const applies = (way: string) => Boolean(summary.methods[way]?.["a"]);
  const [byId, byName] = [applies("by_id"), applies("by_symbol")];
  return byId ? (byName ? "id or name" : "id") : byName ? "name" : null;
}

const weaker = (one: Ground, other: Ground): Ground =>
  GROUNDS[Math.max(GROUNDS.indexOf(one), GROUNDS.indexOf(other))] ?? one;

/** Whether equal names are shown to be two genes. Another gene in an answer is a reading, not a verdict: the way to the
 *  gene may be lost, or lead to a copy of it on another sequence. So each of the two has to answer one gene, reached by
 *  Ensembl's own record, and at the target release the two have to go by two names. */
function areTwoGenes(a: JoinFeature, b: JoinFeature): boolean {
  const sure = (f: JoinFeature) => f.genes.length === 1 && f.ground === "recorded" && f.symbol !== "";
  return sure(a) && sure(b) && a.symbol !== b.symbol;
}

/** What finds a pair. */
type Found = "history" | "exact" | "both";

/** The pairs of a report, and of what the API says each identifier is (`each_identifier`). `references`: the genes on
 *  the reference sequence of those that lie elsewhere, by which they are paired too. */
export function joinPairs(
  report: JoinRows,
  each: readonly JoinedIdentifier[] | null,
  references: References = new Map(),
): JoinPairs {
  const { summary } = report;
  const tenures = tenuresOf(each ?? []);
  const [table, others] = [report.table.filter(isOfGene), report.table.filter((row) => !isOfGene(row))];
  const held = {
    a: rowsByQuery(table.filter((r) => r.side === "a")),
    b: rowsByQuery(table.filter((r) => r.side === "b")),
  };
  const apart = (side: Side) =>
    rowsByQuery(others.filter((r) => r.side === side)).flatMap(([row, ...more]) =>
      row ? [featureOf(row, [row, ...more], summary, tenures, references)] : [],
    );
  const rows = { a: held.a.flatMap(([row]) => row ?? []), b: held.b.flatMap(([row]) => row ?? []) };
  const features = {
    a: rows.a.map((row, i) => featureOf(row, held.a[i] ?? [row], summary, tenures, references)),
    b: rows.b.map((row, i) => featureOf(row, held.b[i] ?? [row], summary, tenures, references)),
  };
  const exact = exactOf(summary);
  const [byId, byName] = [exact === "id" || exact === "id or name", exact === "name" || exact === "id or name"];
  /** The partners in B of each row of A, and whether history and an exact join give them. */
  const met = rows.a.map(() => new Map<number, Found>());
  const meet = (a: number, b: number, by: "history" | "exact") => {
    const now = met[a]?.get(b);
    met[a]?.set(b, now === undefined || now === by ? by : "both");
  };
  const genes = indexOf(features.b, reachedOf);
  features.a.forEach((feature, a) => {
    for (const gene of reachedOf(feature)) for (const b of genes.get(gene) ?? []) meet(a, b, "history");
  });
  // An exact join is asked of each list in turn, as the report asks it.
  exactPartners(rows.a, rows.b, byId, byName).forEach((partners, a) => {
    for (const b of partners) meet(a, b, "exact");
  });
  exactPartners(rows.b, rows.a, byId, byName).forEach((partners, b) => {
    for (const a of partners) meet(a, b, "exact");
  });
  const pairs: JoinPair[] = [];
  const paired = new Set<string>();
  const inBoth = new Set<string>();
  const found = new Set<string>();
  const tied: string[][] = [];
  // Copies of one gene are one gene: an identifier of several of them leads to it alone.
  const isAlone = ({ genes: own }: JoinFeature) => new Set(own.map((gene) => references.get(gene) ?? gene)).size === 1;
  /** The genes that a pair of two single answers reaches, and those of a pair by the same gene. */
  const [single, itself] = [new Set<string>(), new Set<string>()];
  met.forEach((partners, i) => {
    const a = features.a[i];
    if (!a) return;
    for (const [j, by] of [...partners].sort((x, y) => x[0] - y[0])) {
      const b = features.b[j];
      if (!b) continue;
      const meeting: Meeting = by !== "exact" ? by : areTwoGenes(a, b) ? "apart" : "unsettled";
      const shared = by === "exact" ? [] : sharedGenes(a, b);
      const copy = shared.length > 0 && !shared.some((gene) => a.genes.includes(gene) && b.genes.includes(gene));
      // A copy and the gene on the reference sequence are one gene of the count, whichever rows meet by either.
      const counted = shared.map((gene) => references.get(gene) ?? gene);
      pairs.push({ key: `${a.key}-${b.key}`, a, b, copy, meeting, ground: weaker(a.ground, b.ground) });
      paired.add(a.key).add(b.key);
      for (const gene of counted) {
        if (isAlone(a) && isAlone(b)) single.add(gene);
        if (!copy) itself.add(gene);
      }
      if (!isAlone(a) && !isAlone(b)) tied.push(counted);
      else for (const gene of counted) for (const set of meeting === "both" ? [inBoth, found] : [inBoth]) set.add(gene);
    }
  });
  const alone = (side: Side) => features[side].filter((f) => !paired.has(f.key));
  return {
    features,
    apart: { a: apart("a"), b: apart("b") },
    pairs,
    alone: { a: alone("a"), b: alone("b") },
    exact,
    genes: {
      both: inBoth.size,
      exact: found.size,
      tied: [...inBoth].filter((gene) => !single.has(gene)).length,
      copied: [...inBoth].filter((gene) => !itself.has(gene)).length,
      open: tied.filter((genes) => genes.length && !genes.some((gene) => inBoth.has(gene))).length,
    },
  };
}

/** The rows that identifiers take in their list. */
export const rowsOf = (features: readonly JoinFeature[]): number => features.reduce((n, f) => n + f.rows.length, 0);
