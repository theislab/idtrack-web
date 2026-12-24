// The table a list to join came from, as far as its files name it: the title of its column of identifiers, and of each
// identifier its line and its cell there, and its other columns. A row of the pairs is then found in that table by its number and by its text,
// also where the cell holds more than the identifier read of it (`TP53|7157`).
import { decimalsOf, type Decimals } from "../list/numeric";
import type { ListReading } from "../list/read";

export interface OwnList {
  /** The name of its file; null for a list that was pasted. */
  name: string | null;
  /** The title of the column; null where it has none. */
  title: string | null;
  /** The line of each identifier, by its place in the list, and its cell without the space around it. */
  lines: readonly number[];
  cells: readonly string[];
  /** The other columns of its table, where it has any, and how that table writes its decimals. */
  columns: readonly OwnColumn[];
  decimals: Decimals;
}

/** A column that stands beside the identifiers: its title, and its cell for each of them. */
export interface OwnColumn {
  /** Its place in the table (from 0). */
  index: number;
  /** What it is called there; null where it has no title. */
  header: string | null;
  /** What a file calls it: its title, or its place. */
  title: string;
  cells: readonly string[];
}

/** A column without a title goes by its place. */
const titled = (title: string, index: number) => (title === "" ? `column_${String(index + 1)}` : title);

export function ownOf(
  { shape, header, column, columns, rows, separator }: ListReading,
  name: string | null = null,
): OwnList {
  // The titles of gene sets are the reader's own, not the file's.
  const title = shape === "sets" ? "" : (header?.[column ?? 0] ?? "");
  const at = shape === "table" || shape === "sets" ? (column ?? 0) : 0;
  return {
    name,
    title: title === "" ? null : title,
    lines: rows.map((row) => row.line),
    cells: rows.map((row) => (row.cells[at] ?? "").trim()),
    columns:
      shape === "table"
        ? columns.flatMap(({ index }) =>
            index === at
              ? []
              : [
                  {
                    index,
                    header: header?.[index] === "" ? null : (header?.[index] ?? null),
                    title: titled(header?.[index] ?? "", index),
                    cells: rows.map((row) => row.cells[index] ?? ""),
                  },
                ],
          )
        : [],
    decimals: decimalsOf(
      rows.map((row) => row.cells),
      separator,
    ),
  };
}
