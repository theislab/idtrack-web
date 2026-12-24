// Which columns of a person's table hold numbers, and the numbers in them. A file that gives the table back writes these
// as numbers and everything else as the text it was, because a spreadsheet makes a date of SEPT2, a power of ten of 1E5
// and 123 of 00123; and the counts of a list to join are such a column. Pure.
import { isIdentifierTitle, isMissing, type Separator } from "./read";

export type Decimals = "." | ",";

/** Digits after a comma that can only be decimals: no whole number stands before three of them, or an exponent follows. */
const DECIMAL_COMMA = /^[-+]?(?:0?,\d+|\d+,(?:\d\d?|\d{4,}))$|^[-+]?\d*,\d+[eE][-+]?\d+$/;
/** What a table with decimal commas does not hold: a comma between thousands or the items of a list, a decimal point. */
const NO_DECIMAL_COMMA = /^[-+]?\d+(?:,\d+){2,}$|^[-+]?\d*\.\d+(?:[eE][-+]?\d+)?$/;

/** How a table writes its decimals: with a comma only where some cell can be read in no other way and none speaks
 *  against it, so that `1,234` alone is never taken for a number. */
export function decimalsOf(rows: readonly (readonly string[])[], separator: Separator | null): Decimals {
  // Where commas part the cells, one inside a cell parts thousands or the items of a list.
  if (separator === ",") return ".";
  let found = false;
  for (const row of rows)
    for (const own of row) {
      const cell = own.trim();
      if (NO_DECIMAL_COMMA.test(cell)) return ".";
      found ||= DECIMAL_COMMA.test(cell);
    }
  return found ? "," : ".";
}

const PLAIN = /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/;
/** The most digits of a whole number that a program's number, and a spreadsheet's, holds exactly. */
const DIGITS = 15;

/** The number a cell is; undefined where it is none that a program would give back as it was written. */
function numberOf(cell: string, decimals: Decimals): number | undefined {
  if (decimals === "," && cell.includes(".")) return undefined;
  const plain = decimals === "," ? cell.replace(",", ".") : cell;
  if (!PLAIN.test(plain) || /^[-+]?0\d/.test(plain)) return undefined;
  if (/^[-+]?\d+$/.test(plain) && plain.replace(/^[-+]/, "").length > DIGITS) return undefined;
  const value = Number(plain);
  // A number too small to be held is not nothing.
  const gone = value === 0 && /[1-9]/.test(plain.split(/[eE]/)[0] ?? "");
  return Number.isFinite(value) && !gone ? value : undefined;
}

/** The numbers of a column, null where a cell holds none (it is empty, or `NA`); null for a column with any other text,
 *  with a title that says it identifies something, or without a number. */
export function numbersOf(
  title: string | null,
  cells: readonly string[],
  decimals: Decimals,
): (number | null)[] | null {
  if (isIdentifierTitle(title)) return null;
  const numbers: (number | null)[] = [];
  let held = false;
  for (const own of cells) {
    const cell = own.trim();
    if (isMissing(cell)) numbers.push(null);
    else {
      const number = numberOf(cell, decimals);
      if (number === undefined) return null;
      numbers.push(number);
      held = true;
    }
  }
  return held ? numbers : null;
}
