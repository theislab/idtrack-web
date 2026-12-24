// The sheets of a workbook as text, whichever format it has (./workbook.ts, ./xls.ts): a line for each row and a tab
// between two cells, so that a sheet is read by the reader of pasted text (./read.ts) and a line's number is its row's.
import { FileProblem } from "./zip";

export interface Sheet {
  name: string;
  text: string;
}

/** The most text the sheets of a workbook give (characters). */
export const TEXT_MOST = 64 * 1024 * 1024;
export const TOO_LARGE = "is too large to read here. Copy its column of identifiers and paste it.";
export const LOCKED = "is locked with a password. Save it without one.";
export const NO_CELLS = "holds no cells in the sheets it shows.";

export type DateForm = "day" | "month" | "year" | null;

/** What a number format writes: a day of a month (`1-Mar`), a month of a year in two digits (`Mar-01`, which is what a
 *  spreadsheet makes of some symbols), a date with its year, or no date. */
export function dateForm(id: number, codes: ReadonlyMap<number, string>): DateForm {
  if (id === 16) return "day";
  if (id === 17) return "month";
  if ((id >= 14 && id <= 17) || id === 22 || (id >= 27 && id <= 36) || (id >= 50 && id <= 58)) return "year";
  const code = (codes.get(id) ?? "").replace(/"[^"]*"|\[[^\]]*\]|\\./g, "").toLowerCase();
  if (code.includes("y")) return /^[^dyhs]*m[^dyhs]*yy?(?!y)[^dyhs]*$/.test(code) ? "month" : "year";
  return code.includes("d") && code.includes("m") ? "day" : null;
}

const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");

/** A day as the sheet counts it (from 1900, with the 29 February 1900 that Excel holds, or from 1904), written out. */
export function dateText(value: string, form: Exclude<DateForm, null>, from1904: boolean): string {
  const serial = Math.floor(Number(value));
  if (!Number.isFinite(serial) || serial < 1 || serial > 2_958_465) return value;
  const days = from1904 ? serial + 1462 : serial < 60 ? serial + 1 : serial;
  const date = new Date(Date.UTC(1899, 11, 30 + days));
  const month = MONTHS[date.getUTCMonth()] ?? "";
  const year = String(date.getUTCFullYear());
  if (form === "month") return `${month}-${year.slice(-2)}`;
  const day = `${String(date.getUTCDate())}-${month}`;
  return form === "day" ? day : `${day}-${year}`;
}

/** A cell as a table's text holds it: without the characters that part cells and lines, a leading quote quoted. */
function asCell(text: string): string {
  const flat = /[\t\r\n]/.test(text) ? text.replace(/[\t\r\n]+/g, " ") : text;
  return flat.startsWith('"') ? `"${flat.replaceAll('"', '""')}"` : flat;
}

/** The cells of a sheet as they are read, each at its place, within the room that all sheets of a file share. */
export class Grid {
  readonly #rows: string[][] = [];
  readonly #room: { left: number };
  #width = 0;

  constructor(room: { left: number }) {
    this.#room = room;
  }

  #take(room: number): void {
    this.#room.left -= room;
    if (this.#room.left < 0) throw new FileProblem(TOO_LARGE);
  }

  /** The sheet has this row (from 0), with cells or without. */
  reach(row: number): string[] {
    this.#take(Math.max(0, row + 1 - this.#rows.length));
    while (this.#rows.length <= row) this.#rows.push([]);
    return this.#rows[row] ?? [];
  }

  put(row: number, column: number, value: string): void {
    const text = asCell(value);
    if (text === "") return;
    const cells = this.reach(row);
    this.#take(Math.max(0, column - cells.length) + text.length);
    while (cells.length < column) cells.push("");
    cells[column] = text;
    this.#width = Math.max(this.#width, cells.length);
  }

  /** Every row as wide as the sheet (a row ends in the file at its last cell); an empty row is an empty line. */
  text(): string {
    this.#take(this.#rows.length * this.#width);
    return this.#rows
      .map((own) => (own.length ? own.concat(Array<string>(this.#width - own.length).fill("")).join("\t") : ""))
      .join("\n");
  }
}
