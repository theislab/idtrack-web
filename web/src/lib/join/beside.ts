// The column that a table has beside the one it is read by, where one list gives names and the other gene IDs. A feature
// list has both, and whoever joins two such lists without their history joins them by the column they share. So names are
// compared with names and IDs with IDs, whichever column is converted; where neither table has the other's kind, there is
// nothing that a plain join could compare, and nothing is said of one.
import type { ListReading } from "../list/read";
import { ownOf, type OwnColumn } from "./own";
import { holdsIds, withoutIdVersion } from "./parts";
import { SIDES, type JoinRows, type Side } from "./pairs";

/** A column beside that of the identifiers, with its cell for each of them, by its place in the list. */
export interface Beside {
  holds: "names" | "ids";
  column: number;
  title: string | null;
  cells: readonly string[];
}

/** What a plain join of two lists compares: of one list at most, the column beside its own. */
export type Besides = Record<Side, Beside | null>;
export const NO_BESIDES: Besides = { a: null, b: null };

/** A cell that can be a name: one word with a letter in it. */
const isName = (cell: string) => /^\S{1,60}$/.test(cell) && /\p{L}/u.test(cell);

/** The columns of a table, but for the one it is read by, that hold what the other list gives: a word in four of five
 *  rows, and at least half as many different ones as there are identifiers (a label repeats). */
export function columnsBeside(columns: readonly OwnColumn[], different: number, holds: Beside["holds"]): Beside[] {
  return columns.flatMap(({ index, header, cells: own }): Beside[] => {
    const cells = own.map((cell) => cell.trim());
    const held = cells.filter(isName);
    if (held.length * 5 < cells.length * 4 || new Set(held).size * 2 < different) return [];
    return holdsIds(held) === (holds === "ids") ? [{ holds, column: index, title: header, cells }] : [];
  });
}

/** What a plain join would have of the lists, where one gives names and the other IDs: the column that has the most in
 *  common with the other list. */
export function besidesOf(a: ListReading, b: ListReading): Besides {
  const ids: Record<Side, boolean> = { a: holdsIds(a.identifiers), b: holdsIds(b.identifiers) };
  if (ids.a === ids.b) return NO_BESIDES;
  const read = { a, b };
  let best: { side: Side; beside: Beside; equal: number } | null = null;
  for (const side of SIDES) {
    const other = side === "a" ? "b" : "a";
    const theirs = new Set(read[other].identifiers.map(withoutIdVersion));
    const { identifiers } = read[side];
    const { columns } = ownOf(read[side]);
    for (const beside of columnsBeside(columns, new Set(identifiers).size, ids[other] ? "ids" : "names")) {
      const own = new Set(beside.cells.map(withoutIdVersion));
      const equal = [...own].filter((cell) => theirs.has(cell)).length;
      if (equal > (best?.equal ?? -1)) best = { side, beside, equal };
    }
  }
  return best ? { ...NO_BESIDES, [best.side]: best.beside } : NO_BESIDES;
}

/** The two lists as a plain join compares them; null where they share nothing it could compare. */
export function comparedOf(a: ListReading, b: ListReading): Record<Side, readonly string[]> | null {
  const besides = besidesOf(a, b);
  if (!besides.a && !besides.b && holdsIds(a.identifiers) !== holdsIds(b.identifiers)) return null;
  return { a: besides.a?.cells ?? a.identifiers, b: besides.b?.cells ?? b.identifiers };
}

/** The rows of a join with what stands beside them, where they had nothing to compare. */
export function withBeside(rows: JoinRows, besides: Besides): JoinRows {
  const { summary, table } = rows;
  const beside = besides.a ?? besides.b;
  if (!beside || summary.methods["by_id"]?.["a"] || summary.methods["by_symbol"]?.["a"]) return rows;
  const [way, key] =
    beside.holds === "ids" ? (["by_id", "exact_id"] as const) : (["by_symbol", "exact_symbol"] as const);
  const blank = { exact_id: "", exact_symbol: "" };
  return {
    summary: { ...summary, methods: { ...summary.methods, [way]: { a: {}, b: {} } } },
    table: table.map((row) => {
      const own = besides[row.side === "b" ? "b" : "a"];
      const cell = own ? (own.cells[row.position] ?? "") : row[key] || row.query.trim();
      return {
        ...row,
        ...blank,
        [key]: beside.holds === "ids" ? withoutIdVersion(cell) : cell,
        beside: own ? cell : null,
      };
    }),
  };
}

/** Which column was compared: "The names of list B are those of its column 2, gene_name." */
export function besideWords(besides: Besides): string | null {
  for (const side of SIDES) {
    const own = besides[side];
    if (own)
      return `The ${own.holds === "ids" ? "gene IDs" : "names"} compared are those in column ${String(own.column + 1)}${own.title ? `, ${own.title},` : ""} of list ${side.toUpperCase()}.`;
  }
  return null;
}
