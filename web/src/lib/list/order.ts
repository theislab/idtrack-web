// The orders a list's rows can stand in: by their date, as the person had them, what is left to decide with what weighs
// most first, or by a column of the person's own table, so that the rows with the largest change or the smallest p value
// are read first. A column has one order, which its title and its numbers give, and which is said with its name.
import { numbersOf } from "./numeric";
import { isMissing } from "./read";
import type { ListTaken } from "./run";

export type Order = "date" | "yours" | "weight" | `column:${number}`;

/** `strongest`: by size whatever its sign, as a fold change is read. */
export type Way = "strongest" | "smallest" | "largest";

export interface Measure {
  column: number;
  title: string;
  way: Way;
  /** What each identifier has in the column: the number that comes first in its order, where it stands in several rows,
   *  and the cell as it was given. */
  of: ReadonlyMap<string, { number: number; cell: string }>;
}

/** The columns of a table that are looked through for numbers: a matrix of counts has thousands. */
const COLUMNS_MOST = 60;

/** Titles of a chance or a rank, of which the smallest comes first. */
const SMALLEST = /^(?:[pq]|fdr|bh|rank|e)$|^(?:[pq][ ._-]?val|padj|adj|fdr|qval|pval)|(?:padj|pvalue|qvalue|fdr)$/i;

/** The size by which a number stands: the smaller, the earlier. */
const RANK: Record<Way, (number: number) => number> = {
  strongest: (number) => -Math.abs(number),
  smallest: (number) => number,
  largest: (number) => -number,
};

/** The numbers of a column of the person's table; null where it holds none. */
export function measureOf({ identifiers, table }: ListTaken, column: number): Measure | null {
  if (!table || column === table.column) return null;
  const title = table.header?.[column] ?? "";
  const cells = table.rows.map((row) => row[column] ?? "");
  const numbers = numbersOf(title, cells, table.decimals ?? ".");
  if (!numbers || new Set(numbers).size < 3) return null;
  const way: Way = SMALLEST.test(title.trim().replace(/^adj(?:usted)?[ ._-]*/i, "adj"))
    ? "smallest"
    : numbers.some((number) => number !== null && number < 0)
      ? "strongest"
      : "largest";
  const of = new Map<string, { number: number; cell: string }>();
  identifiers.forEach((id, place) => {
    const number = numbers[place];
    if (number === null || number === undefined) return;
    const held = of.get(id);
    if (!held || RANK[way](number) < RANK[way](held.number)) of.set(id, { number, cell: (cells[place] ?? "").trim() });
  });
  return { column, title: title.trim() || `Column ${String(column + 1)}`, way, of };
}

/** Every column of numbers of a list's table, in its order. */
export function measuresOf(list: ListTaken): Measure[] {
  const width = Math.min(COLUMNS_MOST, list.table?.rows[0]?.length ?? 0);
  return Array.from({ length: width }, (_, column) => measureOf(list, column)).filter((one) => one !== null);
}

/** Whether a table may have such a column, told without reading all of it. */
export function hasMeasures({ table }: ListTaken): boolean {
  if (!table) return false;
  const [first] = table.rows;
  return (first ?? []).some(
    (cell, column) =>
      column !== table.column && (isMissing(cell.trim()) || /^[-+]?[\d.,]+(?:[eE][-+]?\d+)?$/.test(cell.trim())),
  );
}

/** Rows by a column: those without a number last, each else in the order they had. */
export const byMeasure = <Row extends { name: { id: string } }>(rows: readonly Row[], { of, way }: Measure): Row[] => {
  const rank = ({ name }: Row) => {
    const held = of.get(name.id);
    return held ? RANK[way](held.number) : Infinity;
  };
  return rows
    .map((row) => ({ row, at: rank(row) }))
    .sort((a, b) => (a.at === b.at ? 0 : a.at - b.at))
    .map(({ row }) => row);
};
