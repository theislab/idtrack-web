// The cells of the files of a list: the page's words in plain signs, the names and IDs of the genes of a row, and a line
// of a table as text.
import { withoutVersion, type Gene } from "./outcome";
import type { MoreIds } from "./run";

export type Cell = string | number | Date | null;

/** The page's words as a file holds them: in the signs every program and every old encoding reads. */
export const inPlainSigns = (text: string) =>
  text
    .replaceAll(" · ", "; ")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/(?<=\d)[\u2009\u202f](?=\d)/g, "")
    .replace(/[\u00a0\u2009\u202f]/g, " ");

/** The names of genes, parted by a semicolon: among several, one without a name by its ID, so that none is an empty
 *  place. */
export const namesText = (genes: readonly Gene[]) =>
  genes.length > 1 ? genes.map((g) => g.name ?? withoutVersion(g.gene)).join(";") : (genes[0]?.name ?? "");

/** Their official symbols, each in its place; empty where none of them has one. */
export const symbolsText = (genes: readonly Gene[]) => {
  const symbols = genes.map(({ name, official }) => (official ? (name ?? "") : ""));
  return symbols.some(Boolean) ? symbols.join(";") : "";
};

/** The IDs of genes in the database asked: those of one gene parted by a comma, the genes of a tie by a semicolon, as the
 *  other columns part them. */
export const idsText = (genes: readonly Gene[]) => genes.map(({ ids }) => ids.join(",")).join(";");

/** The name of a column that holds the IDs of a database, in signs that every program takes in a name. */
export const columnOf = (database: string) => database.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "");

/** The IDs that genes have in a database added to a list, parted as those of the database asked. */
export const moreText = (genes: readonly Gene[], { ids }: MoreIds) =>
  genes.map(({ gene }) => (ids.get(gene) ?? []).join(",")).join(";");

/** A name that a spreadsheet would run as a formula stands after an apostrophe, which spreadsheets show as text: it
 *  begins with =, +, -, @ and something to compute follows. A number is none, nor R's `-Inf`, nor a mark alone. */
export function safeText(cell: string): string {
  if (!/^\s*[=+\-@]/.test(cell) || !/[\p{L}\p{N}(]/u.test(cell)) return cell;
  return /^\s*[-+]?(?:[\d.,]+(?:[eE][-+]?\d+)?%?|inf(?:inity)?)\s*$/i.test(cell) ? cell : `'${cell}`;
}

/** A line of a table of text (RFC 4180). Between tabs no cell holds a tab or a line's end: a space stands for it. */
export function separated(separator: "\t" | "," | ";"): (cells: readonly string[]) => string {
  const quoted = separator === "\t" ? /"/ : separator === ";" ? /[";\r\n]/ : /[",\r\n]/;
  return (cells) =>
    cells
      .map((own) => {
        const cell = separator === "\t" ? own.replace(/[\t\r\n]+/g, " ") : own;
        return quoted.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell;
      })
      .join(separator);
}

/** The name of a list as a part of a file's: without the ending of its own file, and without a space. */
export const baseOf = (name: string) =>
  name
    .replace(/(\.(txt|tsv|csv|gmt|gz|xlsx))+$/i, "")
    .replace(/[^\p{L}\p{N}._-]+/gu, "_")
    .slice(0, 60)
    .replace(/^_+|_+$/g, "");
