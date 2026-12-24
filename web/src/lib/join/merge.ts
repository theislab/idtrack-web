// The pairs of a join as one table to merge two data sets by (the page's own file, beside IDTrack's): a row a pair, with
// the cell of each list as its own table has it, the lines it stands on there, and one key, the gene both lead to. Rows
// left alone follow, so that a full join can be made of it too. Equal names of two genes are no pair here: each row
// keeps its own gene. Lists that came as tables are also written joined, every column of both beside the pairs.
import type { Cell } from "../list/cells";
import { noGeneOf } from "../list/noGenes";
import { numbersOf } from "../list/numeric";
import { daysOf } from "../list/ownTable";
import { NO_GENE } from "../list/words";
import type { OwnList } from "./own";
import { sharedGenes, SIDES, type JoinFeature, type JoinPairs, type Side } from "./pairs";
import { alsoSaid, cautionsOf } from "./words";

export const PAIR_COLUMNS = ["key", "symbol", "list_a", "list_b", "a_line", "b_line", "found_by", "check"] as const;

const FOUND: Record<"both" | "history", string> = { both: "exact match and history", history: "history" };

const COPY = "gene on the reference sequence";

/** An identifier in its own table: each different cell it was read from, with the lines of it. */
interface Place {
  cell: string;
  /** Its rows, by their places in the list, and their lines. */
  rows: readonly number[];
  lines: string;
}

function placesOf(feature: JoinFeature, own: OwnList): Place[] {
  const held = new Map<string, number[]>();
  for (const row of feature.rows) {
    const cell = own.cells[row] ?? feature.query;
    const rows = held.get(cell);
    if (rows) rows.push(row);
    else held.set(cell, [row]);
  }
  return [...held].map(([cell, rows]) => ({
    cell,
    rows,
    lines: rows.map((row) => own.lines[row] ?? row + 1).join(";"),
  }));
}

export const quoted = (cell: string) => {
  const plain = cell.replace(/[\t\r\n]+/g, " ");
  return plain.includes('"') ? `"${plain.replaceAll('"', '""')}"` : plain;
};

/** A row of the pairs: what both rows lead to, each with its place in its own table (null: it is left alone). */
interface PairLine {
  key: string;
  symbol: string;
  a: Place | null;
  b: Place | null;
  foundBy: string;
  check: string;
}

/** Every pair, each cell of an identifier for itself, then the rows left alone, and those that stand for no gene. */
function* pairLines(joined: JoinPairs, own: Record<Side, OwnList>): Generator<PairLine> {
  const places = new Map(
    SIDES.flatMap((side) => joined.features[side].map((f) => [f.key, placesOf(f, own[side])] as const)),
  );
  const met = new Set<string>();
  for (const { a, b, copy, meeting } of joined.pairs) {
    if (meeting !== "both" && meeting !== "history") continue;
    met.add(a.key).add(b.key);
    // A tie shares some of its genes with the other row: the key is what both reach.
    const shared = sharedGenes(a, b);
    const symbol = a.genes.length === shared.length ? a.symbol : b.genes.length === shared.length ? b.symbol : "";
    const said = { key: shared.join(";"), symbol, foundBy: copy ? COPY : FOUND[meeting] };
    const check = [...cautionsOf([a, b]), ...alsoSaid([a, b])].join("; ");
    for (const inA of places.get(a.key) ?? [])
      for (const inB of places.get(b.key) ?? []) yield { ...said, a: inA, b: inB, check };
  }
  for (const side of SIDES)
    for (const f of [...joined.features[side], ...joined.apart[side]]) {
      if (met.has(f.key)) continue;
      const kind = noGeneOf(f.query);
      const check = kind ? `${NO_GENE[kind]}, no gene` : [...cautionsOf([f]), ...alsoSaid([f])].join("; ");
      const said = { key: kind ? "" : f.genes.join(";"), symbol: kind ? "" : f.symbol, foundBy: "", check };
      for (const place of placesOf(f, own[side])) yield { ...said, a: null, b: null, [side]: place };
    }
}

const cellsOf = ({ key, symbol, a, b, foundBy, check }: PairLine): string[] => [
  key,
  symbol,
  a?.cell ?? "",
  b?.cell ?? "",
  a?.lines ?? "",
  b?.lines ?? "",
  foundBy,
  check,
];

/** The pairs as TSV. A pair stands once however often a list repeats its identifiers: `a_line` and `b_line` name all
 *  their lines. */
export function pairsTsv(joined: JoinPairs, own: Record<Side, OwnList>): string {
  const lines = [PAIR_COLUMNS.join("\t")];
  for (const line of pairLines(joined, own)) lines.push(cellsOf(line).map(quoted).join("\t"));
  return `${lines.join("\n")}\n`;
}

/** The most rows that both tables joined are written with: a workbook holds a million, and an identifier that each list
 *  repeats a thousand times is as many by itself. */
export const JOINED_MOST = 500_000;

/** How many rows both tables joined have: a row of the one with a row of the other for every pair. */
export function joinedRows(joined: JoinPairs, own: Record<Side, OwnList>): number {
  let rows = 0;
  for (const { a, b } of pairLines(joined, own)) rows += (a?.rows.length ?? 1) * (b?.rows.length ?? 1);
  return rows;
}

/** Whether a list came as a table with other columns, which the pairs alone leave out. */
export const hasColumns = (own: Record<Side, OwnList>): boolean => SIDES.some((side) => own[side].columns.length > 0);

/** The titles of the other columns of both lists (`a_logFC`), each once. */
function titlesOf(own: Record<Side, OwnList>): string[] {
  const taken = new Set<string>(PAIR_COLUMNS);
  return SIDES.flatMap((side) =>
    own[side].columns.map(({ title }) => {
      let name = `${side}_${title}`;
      for (let i = 2; taken.has(name); i++) name = `${side}_${title}_${String(i)}`;
      taken.add(name);
      return name;
    }),
  );
}

/** Both tables joined: the columns of the pairs, then every other column of list A and of list B, with a row for each
 *  row of the one with each of the other. `columns`: the cells of a list's other columns, as they are to stand. */
function joinedTable<T>(
  joined: JoinPairs,
  own: Record<Side, OwnList>,
  columns: Record<Side, readonly (readonly T[])[]>,
): (T | string | number)[][] {
  const rows: (T | string | number)[][] = [[...PAIR_COLUMNS, ...titlesOf(own)]];
  const lineOf = (side: Side, row: number | null) => (row === null ? "" : (own[side].lines[row] ?? row + 1));
  const beside = (side: Side, row: number | null) =>
    columns[side].map((cells) => (row === null ? "" : (cells[row] ?? "")));
  for (const line of pairLines(joined, own)) {
    const { key, symbol, foundBy, check } = line;
    for (const a of line.a?.rows ?? [null])
      for (const b of line.b?.rows ?? [null]) {
        const place = [line.a?.cell ?? "", line.b?.cell ?? "", lineOf("a", a), lineOf("b", b)];
        rows.push([key, symbol, ...place, foundBy, check, ...beside("a", a), ...beside("b", b)]);
      }
  }
  return rows;
}

const WIDTHS = [22, 14, 16, 16, 8, 8, 20, 24];

/** Both tables joined, as the rows of a sheet. Numbers and days are such where the whole column is, as in the table of
 *  one list that comes back (lib/list/ownTable.ts). */
export function joinedSheet(joined: JoinPairs, own: Record<Side, OwnList>): { rows: Cell[][]; widths: number[] } {
  const typed = ({ columns, decimals }: OwnList) =>
    columns.map(({ title, cells }) => {
      const read = numbersOf(title, cells, decimals) ?? daysOf(title, cells);
      return cells.map((cell, i): Cell => read?.[i] ?? cell);
    });
  const rows = joinedTable<Cell>(joined, own, { a: typed(own.a), b: typed(own.b) });
  return { rows, widths: (rows[0] ?? []).map((_, c) => WIDTHS[c] ?? 14) };
}

/** The same as TSV, each cell as its table writes it. */
export function joinedTsv(joined: JoinPairs, own: Record<Side, OwnList>): string {
  const given = ({ columns }: OwnList) => columns.map(({ cells }) => cells);
  const rows = joinedTable<string>(joined, own, { a: given(own.a), b: given(own.b) });
  return `${rows.map((row) => row.map((cell) => quoted(String(cell))).join("\t")).join("\n")}\n`;
}

/** The title that stands in the code for a column that has none. */
export const NO_TITLE = "gene";

/** What only the reader can see to of a list's table in the code: a title the list did not have, or that R would
 *  change. */
export function notesOnTitles(title: string | null, table: string, language: "r" | "python"): string[] {
  if (title === null)
    return [
      `# List ${table} has no title over its identifiers: write the name of that column of ${table} for ${JSON.stringify(NO_TITLE)}.`,
    ];
  return language === "r" && !/^(?:[A-Za-z]|\.(?!\d))[\w.]*$/.test(title)
    ? [`# Read ${table} with check.names = FALSE, or R changes the title ${JSON.stringify(title)}.`]
    : [];
}

/** Both data sets merged by the file, in R and in Python (`skip`: the lines over its titles): `A` and `B` are the tables of the two lists. A row left alone
 *  has no partner to be merged with, and an empty cell must not become one. */
export function mergeCode(
  { name: file, skip }: { name: string; skip: number },
  own: Record<Side, OwnList>,
): { r: string; python: string } {
  const text = (value: string) => JSON.stringify(value);
  const [a, b] = SIDES.map((side) => text(own[side].title ?? NO_TITLE));
  const name = text(file);
  const notes = (language: "r" | "python") =>
    SIDES.flatMap((side) => notesOnTitles(own[side].title, side.toUpperCase(), language));
  const head = "# A and B: the tables of list A and list B, as you read them.";
  return {
    r: [
      head,
      ...notes("r"),
      `pairs <- read.delim(${name}, skip = ${String(skip)}, colClasses = "character")`,
      `pairs <- pairs[pairs$list_a != "" & pairs$list_b != "", ]`,
      `A[[${a ?? ""}]] <- trimws(A[[${a ?? ""}]])`,
      `B[[${b ?? ""}]] <- trimws(B[[${b ?? ""}]])`,
      `joined <- merge(A, pairs, by.x = ${a ?? ""}, by.y = "list_a", suffixes = c("", "_pair"))`,
      `joined <- merge(joined, B, by.x = "list_b", by.y = ${b ?? ""}, suffixes = c("_A", "_B"))`,
      "",
    ].join("\n"),
    python: [
      "import pandas as pd",
      "",
      head,
      ...notes("python"),
      `pairs = pd.read_csv(${name}, sep="\\t", skiprows=${String(skip)}, dtype=str, keep_default_na=False)`,
      `pairs = pairs[(pairs["list_a"] != "") & (pairs["list_b"] != "")]`,
      `A[${a ?? ""}] = A[${a ?? ""}].astype(str).str.strip()`,
      `B[${b ?? ""}] = B[${b ?? ""}].astype(str).str.strip()`,
      `joined = A.merge(pairs, left_on=${a ?? ""}, right_on="list_a", suffixes=("", "_pair"))`,
      `joined = joined.merge(B, left_on="list_b", right_on=${b ?? ""}, suffixes=("_A", "_B"))`,
      "",
    ].join("\n"),
  };
}
