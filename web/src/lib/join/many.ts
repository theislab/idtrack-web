// More than two lists joined by gene: a row for each gene, with what each list calls it. The rule is that of the join of
// two (./pairs.ts), so that two lists have the same genes in both forms (tests/joinMany.test.ts): lists hold a gene
// together where each has a row that leads to it and at least one of these rows leads to it alone; ties that no such row
// settles stand apart, and so do names without a gene.
import { holdsIds, withoutIdVersion } from "./parts";
import { columnsBeside } from "./beside";
import { kindOf } from "./kinds";
import type { OwnList } from "./own";
import type { Exact, PairRow, References } from "./pairs";
import { noGeneOf } from "../list/noGenes";

/** The most lists of one join. */
export const LISTS_MOST = 8;

/** The letter by which the page calls a list, by its place. */
export const letterOf = (at: number): string => String.fromCharCode(65 + at);

/** An identifier of one list, with its rows. */
export interface Member {
  query: string;
  /** Its places in its list (from 0). */
  rows: number[];
  genes: readonly string[];
  symbol: string;
  /** What its genes are called could not be told. */
  nameless: boolean;
  /** Where it was read (null: where its list was). */
  readAt: string | null;
}

/** One list of the join: its rows as the join of two reads them, and its own table. */
export interface ManyList {
  own: OwnList;
  rows: readonly PairRow[];
}

/** A row of the table: a gene, a tie of several that no list settles, or a name that leads to none. */
export interface ManyRow {
  kind: "gene" | "tie" | "lost";
  key: string;
  /** The gene, or those of the tie. */
  genes: readonly string[];
  symbol: string;
  /** The identifiers of each list that lead to it, by the list's place. */
  by: readonly (readonly Member[])[];
  /** How many lists hold it. */
  lists: number;
}

/** How many identifiers of a list lead to one gene, to several and to none. */
export type Led = Record<"one" | "several" | "none", number>;

export interface ManyJoined {
  /** By how many lists hold them, the most first; then in the order of the first list that has them. */
  rows: readonly ManyRow[];
  /** What each list holds that stands for no gene, by the list's place. */
  apart: readonly (readonly string[])[];
  /** Of how many names of each list it could not be told what their genes are called. */
  nameless: readonly number[];
  /** How many identifiers of each list, repeats counted, lead to one gene, to several and to none. */
  led: readonly Led[];
  /** What a join without their history compares; null: fewer than two lists have anything for it. */
  exact: Exclude<Exact, "id or name"> | null;
  /** The lists that have nothing for it (from 0): no column of theirs holds names. */
  mute: readonly number[];
  genes: {
    /** The genes that every list holds, and those of them that a list holds only through a tie. */
    all: number;
    tied: number;
    /** The genes that two lists or more hold, all lists included. */
    shared: number;
    /** Those of them that two lists or more could give to a join by equal names or IDs, and how many of these it would
     *  miss in one list or more that has them. */
    compared: number;
    missed: number;
  };
}

/** The cells by which the lists are compared without their history, by list and row: IDs where every list gives Ensembl's
 *  IDs, else names, from the column beside where a list is read by identifiers of another kind (null: it has none). */
export function comparedOf(lists: readonly ManyList[]): {
  exact: ManyJoined["exact"];
  cells: (readonly string[] | null)[];
} {
  const queries = lists.map(({ rows }) => rows.map((row) => row.query));
  if (queries.every(holdsIds)) return { exact: "id", cells: queries.map((own) => own.map(withoutIdVersion)) };
  const named = lists.map(({ rows }, at) =>
    kindOf(queries[at] ?? []).names ? rows.map((row) => row.exact_symbol || row.query.trim()) : null,
  );
  const names = new Set(named.flatMap((own) => own ?? []));
  const cells = named.map((own, at) => own ?? besideOf(lists[at], names));
  return { exact: cells.filter((own) => own !== null).length > 1 ? "name" : null, cells };
}

/** Of a list read by its IDs, the column of names that has the most in common with what its genes are called and with the
 *  names of the other lists. */
function besideOf(list: ManyList | undefined, names: ReadonlySet<string>): readonly string[] | null {
  if (!list) return null;
  const known = new Set([...names, ...list.rows.map((row) => row.symbol)]);
  let best: { cells: readonly string[]; equal: number } | null = null;
  for (const { cells } of columnsBeside(list.own.columns, new Set(list.own.cells).size, "names")) {
    if (!kindOf(cells).names) continue;
    const equal = [...new Set(cells)].filter((cell) => known.has(cell)).length;
    if (equal > (best?.equal ?? 0)) best = { cells, equal };
  }
  return best?.cells ?? null;
}

interface Held {
  symbol: string;
  by: Map<number, Set<Member>>;
}

/** Add an identifier to what a key holds of its list. */
function hold(held: Map<string, Held>, key: string, at: number, member: Member, symbol = ""): void {
  const own = held.get(key) ?? { symbol: "", by: new Map<number, Set<Member>>() };
  held.set(key, own);
  if (symbol) own.symbol ||= symbol;
  const members = own.by.get(at) ?? new Set<Member>();
  own.by.set(at, members.add(member));
}

export function joinMany(lists: readonly ManyList[], references: References = new Map()): ManyJoined {
  const { exact, cells } = comparedOf(lists);
  const counted = (gene: string) => references.get(gene) ?? gene;
  const members = lists.map(({ rows }) => {
    const held = new Map<string, Member>();
    rows.forEach((row) => {
      if (noGeneOf(row.query) !== null) return;
      const same = held.get(row.query);
      if (same) same.rows.push(row.position);
      else
        held.set(row.query, {
          query: row.query,
          rows: [row.position],
          genes: row.gene ? [...new Set(row.gene.split(";").map(counted))] : [],
          symbol: row.symbol,
          nameless: row.untold?.name ?? false,
          readAt: row.read_at || null,
        });
    });
    return [...held.values()];
  });
  /** The genes that a row of any list leads to alone. */
  const settled = new Set(members.flatMap((own) => own.flatMap(({ genes }) => (genes.length === 1 ? genes : []))));
  const held = { gene: new Map<string, Held>(), tie: new Map<string, Held>(), lost: new Map<string, Held>() };
  members.forEach((own, at) => {
    for (const member of own) {
      const { genes, symbol, query } = member;
      const reached = genes.filter((gene) => settled.has(gene));
      if (!genes.length) hold(held.lost, query, at, member);
      else if (!reached.length) hold(held.tie, [...genes].sort().join(";"), at, member, symbol);
      // The symbols of a tie are written gene by gene.
      else for (const gene of reached) hold(held.gene, gene, at, member, genes.length === 1 ? symbol : "");
    }
  });
  const rows = (["gene", "tie", "lost"] as const).flatMap((kind) =>
    [...held[kind]]
      .map(([key, { symbol, by }]): ManyRow => ({
        kind,
        key: `${kind}:${key}`,
        genes: kind === "lost" ? [] : key.split(";"),
        symbol,
        by: lists.map((_, at) => [...(by.get(at) ?? [])]),
        lists: by.size,
      }))
      // The order of the keys is that of the first list that has them.
      .sort((one, other) => other.lists - one.lists),
  );
  const shared = rows.filter((row) => row.kind === "gene" && row.lists > 1);
  const inAll = shared.filter((row) => row.lists === lists.length);
  const compared = exact === null ? [] : shared.map((row) => isNamed(row, cells)).filter((named) => named !== null);
  return {
    rows,
    apart: lists.map(({ rows: own }) => own.flatMap(({ query }) => (noGeneOf(query) === null ? [] : [query]))),
    nameless: members.map((own) => own.filter(({ nameless }) => nameless).length),
    led: members.map((own) => {
      const count = (is: (genes: number) => boolean) =>
        own.reduce((n, { genes, rows: at }) => n + (is(genes.length) ? at.length : 0), 0);
      return { one: count((n) => n === 1), several: count((n) => n > 1), none: count((n) => n === 0) };
    }),
    exact,
    mute: cells.flatMap((own, at) => (own === null ? [at] : [])),
    genes: {
      all: inAll.length,
      tied: inAll.filter(({ by }) => by.some((own) => own.every(({ genes }) => genes.length > 1))).length,
      shared: shared.length,
      compared: compared.length,
      missed: compared.filter((named) => !named).length,
    },
  };
}

/** Whether one text stands for the gene in every list that holds it and has names, and leads to it alone in one of them;
 *  null where fewer than two such lists hold it. */
function isNamed({ by }: ManyRow, cells: readonly (readonly string[] | null)[]): boolean | null {
  const texts = by.flatMap((own, at) => {
    const names = cells[at];
    if (!own.length || !names) return [];
    const held = new Map<string, boolean>();
    for (const { rows, genes } of own)
      for (const row of rows) {
        const text = names[row] ?? "";
        if (text) held.set(text, held.get(text) === true || genes.length === 1);
      }
    return [held];
  });
  if (texts.length < 2) return null;
  const [first = new Map<string, boolean>(), ...others] = texts;
  return [...first.keys()].some(
    (text) => others.every((own) => own.has(text)) && texts.some((own) => own.get(text) === true),
  );
}

/** The rows as one list has them: what it holds in its own order, then the others as they stood. */
export function byList(rows: readonly ManyRow[], at: number): ManyRow[] {
  const place = (row: ManyRow) => Math.min(...(row.by[at] ?? []).flatMap((member) => member.rows[0] ?? []));
  const places = new Map(rows.map((row) => [row, place(row)]));
  return [...rows].sort((one, other) => {
    const [a = Infinity, b = Infinity] = [places.get(one), places.get(other)];
    return a === b ? 0 : a - b;
  });
}

/** The rows that lead to a gene outside the reference sequence which some list lacks, and whose gene on it is not known. */
export function outsideLeft(lists: readonly ManyList[], references: References): PairRow[] {
  const { rows } = joinMany(lists, references);
  const common = new Set(rows.flatMap((row) => (row.kind === "gene" && row.lists === lists.length ? row.genes : [])));
  return lists.flatMap(({ rows: own }) =>
    own.filter(
      (row) =>
        row.symbol !== "" &&
        row.gene !== "" &&
        !row.gene.includes(";") &&
        !references.has(row.gene) &&
        !common.has(row.gene) &&
        row.notes.split(";").includes("outside_reference"),
    ),
  );
}

/** Their symbols: of these the gene on the reference sequence is asked. */
export const symbolsLeft = (lists: readonly ManyList[], references: References): string[] => [
  ...new Set(outsideLeft(lists, references).map((row) => row.symbol)),
];
