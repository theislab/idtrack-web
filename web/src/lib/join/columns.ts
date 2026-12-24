// The columns that a person takes along of each table into the one table of a join: a fold change, a p value, whatever
// stands beside the identifiers. A gene that stands on several rows of a table has the cells of all of them, in the
// table's order, in one cell. Nothing of it is sent anywhere.
import { numbersOf } from "../list/numeric";
import type { Cell } from "../list/cells";
import { letterOf, type ManyRow } from "./many";
import type { OwnColumn, OwnList } from "./own";

/** What parts the cells of several rows. */
export const SEVERAL = "; ";

/** The columns taken along of each list, by their places in its table (`OwnColumn.index`). */
export type Taken = readonly (readonly number[])[];

/** The words of a title, in lower case ("P.Value", "log2FoldChange"), and the same without a sign between them. */
const wordsOf = (title: string) =>
  title
    .replace(/([a-z\d])(?=[A-Z])/g, "$1 ")
    .toLowerCase()
    .split(/[^a-z\d]+/)
    .filter(Boolean);
const FOLD_CHANGE = /log\d*(?:fc|fold|ratio)|foldchange|^(?:mean|avg)?(?:fc|lfc|fold)/;
/** What stands beside a fold change and is none: its error, its statistic, its place in an order. */
const BESIDE_IT = /^(?:se|stderr|error|sd|stat|rank)$/;
const ADJUSTED = /padj|pval(?:ue)?adj|adj(?:usted)?p|fdr|^q$|qval/;
const P_VALUE = /^(?:raw|nominal)?p(?:val(?:ue)?s?)?$/;

const isFoldChange = (words: readonly string[]) =>
  FOLD_CHANGE.test(words.join("")) && !words.some((word) => BESIDE_IT.test(word) || P_VALUE.test(word));

/** The columns taken along where nobody chose: the first fold change of a table and its first p value, one adjusted for
 *  many tests before one that is not. Their titles tell them, and their cells are numbers. */
export function firstTaken({ columns, decimals }: Pick<OwnList, "columns" | "decimals">): number[] {
  const titled = columns.map(({ index, header, title, cells }) => ({
    index,
    title,
    cells,
    words: wordsOf(header ?? ""),
  }));
  const find = (is: (words: readonly string[]) => boolean) =>
    titled.find(({ title, cells, words }) => is(words) && numbersOf(title, cells, decimals) !== null);
  const p = find((words) => ADJUSTED.test(words.join(""))) ?? find((words) => words.some((word) => P_VALUE.test(word)));
  return [find(isFoldChange), p].flatMap((column) => column?.index ?? []).sort((a, b) => a - b);
}

/** A column taken along: its list, and its title in the table of the join (`a_logFC`). */
export interface TakenColumn {
  at: number;
  title: string;
  column: OwnColumn;
}

export const listTitle = (at: number) => `list_${letterOf(at).toLowerCase()}`;

/** The columns of the table by their lists, each title once. */
export function takenOf(own: readonly Pick<OwnList, "columns">[], taken: Taken): TakenColumn[][] {
  const used = new Set(["key", "symbol", "lists", "check", ...own.map((_, at) => listTitle(at))]);
  return own.map(({ columns }, at) =>
    columns
      .filter(({ index }) => taken[at]?.includes(index))
      .map((column): TakenColumn => {
        const name = `${letterOf(at).toLowerCase()}_${column.title}`;
        let title = name;
        for (let i = 2; used.has(title); i++) title = `${name}_${String(i)}`;
        used.add(title);
        return { at, title, column };
      }),
  );
}

/** The rows of a list's table that lead to a gene, by their places in the list, in the table's order. A cell of several
 *  identifiers of one gene is one row. */
export function rowsFor(row: ManyRow, at: number, { lines }: Pick<OwnList, "lines">): number[] {
  const held = new Map<number, number>();
  for (const place of (row.by[at] ?? []).flatMap((member) => member.rows).sort((a, b) => a - b)) {
    const line = lines[place] ?? place + 1;
    if (!held.has(line)) held.set(line, place);
  }
  return [...held.values()];
}

/** The cells of several rows of a table as one text. */
export const cellsAt = (cells: readonly string[], places: readonly number[]): string =>
  places.map((place) => (cells[place] ?? "").trim()).join(SEVERAL);

/** The numbers of a column, where all its cells are numbers: a sheet holds one that stands alone as such. */
export function typedCell(
  cells: readonly string[],
  numbers: readonly (number | null)[] | null,
  places: readonly number[],
): Cell {
  const [only] = places;
  return only !== undefined && places.length === 1
    ? (numbers?.[only] ?? cellsAt(cells, places))
    : cellsAt(cells, places);
}
