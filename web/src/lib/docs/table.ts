// How wide a table's columns are, read from what stands in them: a column of a word or two takes no more room than that,
// a first column of codes or addresses longer than the gutter takes twice its room, and a table whose rows a phone's line holds stays a table there; any other is read row by row (styles/docs.css).
import type { DocRow } from "./types";
import { wordsOf } from "./words";

/** The most characters of a short column's longest cell. */
const SHORT = 14;
/** The characters a phone's line holds between its margins, and between two columns. */
const LINE = 44;
const GAP = 2;
/** The fewest characters left for the column that wraps, and the most lines it may take. */
const ROOM = 16;
const LINES = 3;
/** The characters of one word that the gutter holds, where a table's first column stands. */
const GUTTER = 21;

export function columnsOf(
  head: readonly string[],
  rows: readonly DocRow[],
): { short: boolean[]; long: boolean; kept: boolean } {
  const longest = head.map((_, i) => Math.max(...rows.map((row) => wordsOf(row.cells[i] ?? []).length)));
  const words = head.map((title) => Math.max(...title.split(" ").map((word) => word.length)));
  const widest = Math.max(...longest);
  const wraps = longest.indexOf(widest);
  const left =
    LINE - longest.reduce((sum, length, i) => (i === wraps ? sum : sum + Math.max(length, words[i] ?? 0) + GAP), 0);
  return {
    short: longest.map((length) => length <= SHORT),
    long: rows.some((row) =>
      wordsOf(row.cells[0] ?? [])
        .split(" ")
        .some((word) => word.length > GUTTER),
    ),
    kept: head.length <= 3 && left >= Math.min(ROOM, widest) && widest <= left * LINES,
  };
}
