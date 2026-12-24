// What a person pastes or drops, read as the list of identifiers it is (A list, and each of the two lists joined). The
// shape decides, never the first separator found: one identifier a line; several to a line (a paper's text, an email, a
// vector of R or Python); gene sets (GMT); a table, whose column of identifiers is found by what its cells hold. Every
// rule is on the form of the text; nothing here knows a gene. Where the text leaves two readings open the reader asks
// (`question`) and reads nothing until it is told.
import { formOf, isChange, isEntryName, markOf, piecesOf, type Piece } from "./forms";

/** Every common line ending: LF, CRLF, CR, and the line and next-line separators some exports write. */
const LINE_ENDS = /\r\n|\r|\n|\u2028|\u0085/;

/** The text with every line ending written as LF (what a textarea shows is then what is read). */
export function normalizeLines(text: string): string {
  return text.split(LINE_ENDS).join("\n");
}

export type Separator = "\t" | "," | ";" | "|" | " ";

/** The words of a separator, for the page. */
export const SEPARATOR_WORDS: Record<Separator, string> = {
  "\t": "tab",
  ",": "comma",
  ";": "semicolon",
  "|": "bar",
  " ": "space",
};

/** `lines`: one identifier a line. `words`: several to a line, every one an identifier. `table`: one column of it is
 *  read. `sets`: gene sets (GMT), a set a line. */
export type ListShape = "lines" | "words" | "table" | "sets";

/** What a cell holds beside its identifier, by a form nine in ten cells of the column share: an Ensembl ID within other
 *  text (`ENSG00000141510_TP53`), a reference's name before it (`GRCh38_TP53`), or a number after it (`TP53|7157`,
 *  `TP53 (7157)`). The identifier alone is read. */
export type Wrapping = "ensembl" | "assembly" | "number";

export interface ListColumn {
  /** From 0. */
  index: number;
  /** Its title in the header (null: no header, or an empty title). */
  title: string | null;
  /** Its first three different values, as they are read. */
  examples: string[];
}

export interface GeneSet {
  name: string;
  size: number;
}

/** What only the person can say: which of several columns holds the identifiers (`none`: the one that looks like it, of
 *  which no release has a value), or whether bare numbers are NCBI gene IDs. */
export type ListQuestion = { kind: "column"; columns: number[]; none?: number } | { kind: "numbers" };

/** What the person said against the reading, or in answer to its question. Whatever is left out is found. */
export interface ListChoice {
  shape?: "lines" | "words" | "table";
  /** The column that holds the identifiers (from 0). */
  column?: number;
  header?: boolean;
  /** The gene set read (from 0); all of them where it is left out. */
  set?: number;
  /** The bare numbers are identifiers. */
  numbers?: boolean;
  /** The column of the counts of a list to join (from 0); null: it has none. */
  counts?: number | null;
}

export interface ListRow {
  /** Its line in the person's own table (from 1): the header and the blank rows count, and a cell written over several
   *  lines is one, so that this is the row a spreadsheet shows it on. */
  line: number;
  /** The line of the text it begins on (from 1): the same, unless a cell above it runs over several. */
  textLine: number;
  /** The person's own cells of that line, unaltered; for a gene set, the set's name and the identifier. */
  cells: string[];
}

export interface ListReading {
  shape: ListShape;
  /** What parts the cells (null: nothing does). */
  separator: Separator | null;
  /** The titles of the columns, where the first line is a header. */
  header: string[] | null;
  /** The columns that hold anything (one for `lines` and `words`). */
  columns: ListColumn[];
  /** The column read (from 0); null while `question` asks for it. */
  column: number | null;
  question: ListQuestion | null;
  /** The other columns that by their form can hold identifiers too (from 0). */
  others: number[];
  /** Every gene set of a GMT text. */
  sets: GeneSet[];
  /** The gene set read; null for all of them. */
  set: number | null;
  wrapping: Wrapping | null;
  /** Where identifiers were read out of more: the first such text of each form, and the identifier read of it. */
  unwrapped: { cell: string; identifier: string }[];
  /** The identifiers in the person's order, repeats included. */
  identifiers: string[];
  /** For each identifier, where it stands and the person's own cells beside it. */
  rows: ListRow[];
  /** Every line from the first that holds data to the last, the blank ones too: what a column copied back beside the
   *  person's own must keep. Empty where the text has no lines of its own to keep (`words`, `sets`). */
  lines: number[];
  /** The text is a FASTA file: its heads are read, and the sequences under them left out. */
  sequences: boolean;
  /** The rows that hold data and no identifier (its cell is empty, `NA`, `#N/A`); of `words`, one for each such value. */
  nameless: ListRow[];
}

/* Cells */

/** The values by which R, pandas and spreadsheets write that there is none. */
const MISSING = new Set(
  "NA|N/A|n/a|na|<NA>|NaN|nan|NULL|null|None|none|-|--|---|.|?|#N/A|#REF!|#VALUE!|#NAME?|#DIV/0!|#NULL!|#NUM!".split(
    "|",
  ),
);
export function isMissing(cell: string): boolean {
  // A cell of nothing but dashes holds none either (`- - -`).
  return cell === "" || MISSING.has(cell) || (cell.startsWith("-") && /^[-\s]+$/.test(cell));
}

const NUMBER = /^[-+]?(\d+([.,]\d*)?|[.,]\d+)([eE][-+]?\d+)?%?$/;
const WHOLE = /^\d+$/;
const ENSEMBL = /^ENS[A-Z]*(?:GT|FM|[EGPRT])\d{11}(\.\d+)?$/;
const ENSEMBL_WITHIN = /(?<![A-Za-z0-9])ENS[A-Z]*(GT|FM|[EGPRT])\d{11}(?:\.\d+)?(?![A-Za-z0-9])/g;
const ASSEMBLY_BEFORE = /^(?:GRC[a-z]+\d+(?:\.p\d+)?|hg\d+|mm\d+|rn\d+)_+(?=\S)/;
const NUMBER_AFTER = /^([^|\s]+)(?:\|\d+|\s*\(\d+\))$/;

/** The one Ensembl ID a cell holds within other text, the first where it names a transcript with its gene; null where it
 *  holds none, or several of one kind (a list of them). */
function ensemblWithin(cell: string): string | null {
  const found = new Map([...cell.matchAll(ENSEMBL_WITHIN)].map(([id, kind]) => [id, kind]));
  return new Set(found.values()).size === found.size ? (found.keys().next().value ?? null) : null;
}

/** The kind of a cell by its form alone. */
export type CellKind = "number" | "ensembl" | "text" | "empty";
export function cellKind(cell: string): CellKind {
  if (isMissing(cell)) return "empty";
  if (NUMBER.test(cell)) return "number";
  if (ENSEMBL.test(cell)) return "ensembl";
  return "text";
}

/** A text in a form a spreadsheet gives a date it made of a cell (`1-Mar`, `Sep-2`, `2-Sep-2023`, `2023-09-02`): a
 *  symbol such as MARCH1 or SEPT2 opened in a spreadsheet becomes one. */
const MONTH = "(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?";
const DATE_FORMS = [
  new RegExp(`^\\d{1,2}[-/ ]${MONTH}([-/ ]\\d{2,4})?$`, "i"),
  new RegExp(`^${MONTH}[-/ ]\\d{1,4}$`, "i"),
  /^\d{4}-\d{2}-\d{2}$/,
  /^\d{1,2}\/\d{1,2}\/\d{2,4}$/,
];
export function looksLikeSpreadsheetDate(text: string): boolean {
  const cell = text.trim();
  return DATE_FORMS.some((form) => form.test(cell));
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A date as a program writes it (`2016-09-08`) in the form a spreadsheet shows it in (`8-Sep`), the one the API reads:
 *  either is the cell that was SEPT8. Any other text as it is. */
export function shownDate(text: string): string {
  const [, month, day] = /^\d{4}-(\d{2})-(\d{2})$/.exec(text) ?? [];
  const name = MONTHS[Number(month) - 1];
  return name && Number(day) ? `${String(Number(day))}-${name}` : text;
}

/** The same day in the other of Excel's two calendars, in the same form; null for what is no such date. A workbook whose
 *  days are counted from 1904 and are read as counted from 1900 shows each 1,462 days, four years and a day, too early:
 *  SEPT5, once `Sep-05`, is then `Aug-01`. A month with its year alone was made of its first day, which lies on the last
 *  day of the month before. */
export function inOtherCalendar(text: string): string | null {
  const [, day, name, year] = /^(?:(\d{1,2})-)?([A-Za-z]{3})(?:-(\d{2}|\d{4}))?$/.exec(text.trim()) ?? [];
  const month = MONTHS.findIndex((own) => own.toLowerCase() === name?.toLowerCase());
  if (month < 0 || (day === undefined && year?.length !== 2)) return null;
  // Of a day without its year, any year that is no leap year tells the day after it.
  const [y, two] = [Number(year ?? 2001), year?.length === 2];
  const date = new Date(
    Date.UTC(two ? y + 2000 : y, day === undefined ? month + 1 : month, day === undefined ? 0 : Number(day)),
  );
  date.setUTCDate(date.getUTCDate() + 1462);
  const [d, m, full] = [String(date.getUTCDate()), MONTHS[date.getUTCMonth()] ?? "", String(date.getUTCFullYear())];
  if (day === undefined) return `${m}-${full.slice(-2)}`;
  return `${d}-${m}${year === undefined ? "" : `-${two ? full.slice(-2) : full}`}`;
}

/** Whether a cell could be an identifier: one word of a name's characters with a letter in it, no address, no number, no
 *  change in a sequence (`c.68_69delAG`). */
function isWord(cell: string): boolean {
  return (
    cell.length <= 80 &&
    /\p{L}/u.test(cell) &&
    /^[\p{L}\p{N}\p{Pd}_.:@+*/()'’~]+$/u.test(cell) &&
    !cell.includes("//") &&
    !NUMBER.test(cell) &&
    !isChange(cell)
  );
}

/** A word of a line parted by spaces: a capital or a digit tells an identifier from prose. */
const isSpacedWord = (word: string) => isWord(word) && /[\p{Lu}\p{N}]/u.test(word);

const QUOTES: Record<string, string> = { '"': '"', "'": "'", "`": "`", "“": "”", "‘": "’", "„": "“", "«": "»" };

/** The space and the marks nobody sees that stand around a pasted cell. */
const AROUND = /[\s\u200b-\u200d\u2060\ufeff]/;

/** A text without what stands around it. It is walked from its two ends, so that a long run of spaces inside a line is
 *  passed once (a pattern that ends in `+$` is tried again from every one of them). */
function trimmed(text: string): string {
  let from = 0;
  let to = text.length;
  while (from < to && AROUND.test(text.charAt(from))) from++;
  while (to > from && AROUND.test(text.charAt(to - 1))) to--;
  return text.slice(from, to);
}

/** A cell without the space, the invisible marks and the pair of quotes around it. */
function clean(cell: string): string {
  const bare = trimmed(cell);
  const close = bare.length > 1 ? QUOTES[bare.charAt(0)] : undefined;
  const inner = close !== undefined && bare.endsWith(close) ? bare.slice(1, -1) : null;
  // Quotes inside it are those of its neighbours (`"A" "B"`), not one pair around the whole.
  return inner === null || inner.includes(bare.charAt(0)) ? bare : trimmed(inner);
}

/** Where the quoted cell that a text is inside of at `from` ends: the first quote that is not doubled and that a
 *  separator, a space or the text's end follows; -1 where none does. The one rule of a closed quote, for a line and for
 *  its cells: a quote that is never closed is a character like any other. */
function closingQuote(text: string, from: number): number {
  for (let i = text.indexOf('"', from); i >= 0; i = text.indexOf('"', i + 1)) {
    if (text[i + 1] === '"') i++;
    else if (i + 1 === text.length || /[\s,;|]/.test(text.charAt(i + 1))) return i;
  }
  return -1;
}

/** The cells of a line as they were given, split at the separator outside double quotes; a cell quoted as a spreadsheet
 *  quotes it (`"a,b"`, `"say ""x"""`) is read without its quotes. A space parts as a run of them does. */
export function splitCells(line: string, separator: Separator): string[] {
  const text = separator === " " ? line.trim() : line;
  if (!text.includes('"')) return text.split(separator === " " ? /\s+/ : separator);
  const parts = (ch: string) => (separator === " " ? /\s/.test(ch) : ch === separator);
  const cells: string[] = [];
  let cell = "";
  // Whether nothing but space stands in the cell yet, so that a quote opens it.
  let begins = true;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charAt(i);
    const close = ch === '"' && begins ? closingQuote(text, i + 1) : -1;
    if (close >= 0) {
      cell = text.slice(i + 1, close).replaceAll('""', '"');
      begins = false;
      i = close;
    } else if (parts(ch)) {
      if (separator !== " " || !begins) cells.push(cell);
      cell = "";
      begins = true;
    } else {
      cell += ch;
      if (begins && !AROUND.test(ch)) begins = false;
    }
  }
  cells.push(cell);
  return cells;
}

/** A line's cells as they are read, and as they were given. */
function cellsOf(line: string, separator: Separator): Pick<Row, "cells" | "own"> {
  const own = splitCells(line, separator);
  const cells = own.map(clean);
  return { own, cells: cells.every((cell, c) => cell === own[c]) ? own : cells };
}

/* Lines */

interface Line {
  /** Its line in the person's table, and the line of the text it begins on (`ListRow`). */
  line: number;
  textLine: number;
  text: string;
}

/** A line of a table. */
interface Row extends Omit<Line, "text"> {
  /** Its cells without the space and the quotes around them, by which everything is judged; and as they were given. */
  cells: string[];
  own: string[];
}

/** Whether a line leaves a quoted cell open: a quote that opens at a cell's start and is not closed on it. */
function leavesOpen(text: string): boolean {
  for (let i = text.indexOf('"'); i >= 0; i = text.indexOf('"', i + 1)) {
    if (!/(^|[\t,;|])\s*$/.test(text.slice(Math.max(0, i - 3), i))) continue;
    const close = closingQuote(text, i + 1);
    if (close < 0) return true;
    i = close;
  }
  return false;
}

/** The most lines a quoted cell runs over. */
const CELL_LINES = 40;

/** The text's lines, a quoted cell that runs over line ends kept in one; a quote never closed is a character. `before`:
 *  the lines that stand over the text. */
function linesOf(text: string, before = 0): Line[] {
  const raw = (text.startsWith("\ufeff") ? text.slice(1) : text).split(LINE_ENDS);
  const lines: Line[] = [];
  for (let i = 0; i < raw.length; i++) {
    const own = raw[i] ?? "";
    const place = { line: before + lines.length + 1, textLine: before + i + 1 };
    if (own.includes('"') && leavesOpen(own)) {
      let end = i + 1;
      const last = Math.min(raw.length, i + CELL_LINES);
      while (end < last && closingQuote(raw[end] ?? "", 0) < 0) end++;
      const whole = end < last ? raw.slice(i, end + 1).join("\n") : "";
      if (whole !== "" && !leavesOpen(whole)) {
        lines.push({ ...place, text: whole });
        i = end;
        continue;
      }
    }
    lines.push({ ...place, text: own });
  }
  return lines;
}

/** A vector as R, Python, SQL or JSON writes it (`c("A", "B")`, `genes = ['A', 'B']`, `["A","B"]`): what stands inside
 *  its brackets. Null where the text is none. */
function insideVector(text: string): string | null {
  const bare = text.trim().replace(/[;,]$/, "");
  const match = /^(?:[\w.$]+\s*(?:<-|=)\s*)?([A-Za-z_.]*)\s*[[({]/.exec(bare);
  if (!match || !/[\])}]$/.test(bare)) return null;
  const inner = trimmed(bare.slice(match[0].length, -1))
    .replace(/^[[({]/, "")
    .replace(/[\])}]$/, "");
  if (/["']\s*:/.test(inner)) return null;
  return /^\s*["']/.test(inner) || (match[1] === "" && inner.includes(",")) ? inner : null;
}

/** Marks a printed or written list puts before each of its items: R's `[1]`, a bullet, or `1.` counted up. */
function withoutMarks(lines: readonly Line[]): Line[] {
  const held = lines.filter((l) => l.text.trim() !== "");
  const strip = (form: RegExp) => lines.map((l) => ({ ...l, text: l.text.replace(form, "") }));
  if (held.length && held.every((l) => /^\s*\[\d+\]\s/.test(l.text))) return strip(/^\s*\[\d+\]\s+/);
  if (held.length > 1 && held.every((l) => /^\s*[-*•·–>]\s+\S/.test(l.text))) return strip(/^\s*[-*•·–>]\s+/);
  const counted = held.map((l) => /^\s*(\d+)[.)]\s+\S/.exec(l.text)?.[1]);
  if (held.length > 1 && counted.every((n, i) => n !== undefined && Number(n) === Number(counted[0]) + i))
    return strip(/^\s*\d+[.)]\s+/);
  return [...lines];
}

/** A line of remarks (`# written by …`, GEO's `!Series_…` and `^Annotation`), as no identifier begins. */
const isRemark = (text: string) => /^\s*[#!^]/.test(text) && !isMissing(text.trim().split(/[\t,;]/)[0] ?? "");

/* Tables */

/** Nine in ten: the share of lines or cells that makes a form the form of the whole. */
const MOST = 0.9;
const most = (count: number, of: number) => of > 0 && count >= MOST * of;

interface Split {
  lines: Row[];
  /** The share of the lines that split alike. */
  share: number;
}

const rowOf = ({ line, textLine, text }: Line, separator: Separator): Row => ({
  line,
  textLine,
  ...cellsOf(text, separator),
});

/** The lines of a table without what a sheet writes over its titles: lines of one filled cell, which holds words, before
 *  a line of several. */
function withoutCaption(lines: Row[]): Row[] {
  const filled = (cells: readonly string[]) => cells.filter((c) => c !== "");
  const start = lines.slice(0, 12).findIndex((l) => filled(l.cells).length > 1);
  const above = lines.slice(0, Math.max(0, start));
  return above.length && above.every((l) => filled(l.cells).every((c) => /\s/.test(c))) ? lines.slice(start) : lines;
}

/** Text whose lines split alike at a separator: the cells of each, a header one short (R's `write.table`) moved over
 *  its columns. Null where they do not. */
function splitAlike(lines: readonly Line[], separator: Separator): Split | null {
  let texts = lines;
  if (separator === "|") {
    // A Markdown table's outer bars and its rule.
    texts = lines
      .filter((l) => !/^[\s|:-]+$/.test(l.text))
      .map((l) => (/^\s*\|.*\|\s*$/.test(l.text) ? { ...l, text: l.text.trim().slice(1, -1) } : l));
  }
  const split = withoutCaption(texts.map((l) => rowOf(l, separator)));
  const counts = new Map<number, number>();
  for (const l of split) counts.set(l.cells.length, (counts.get(l.cells.length) ?? 0) + 1);
  const [width, alike] = [...counts].reduce((a, b) => (b[1] > a[1] || (b[1] === a[1] && b[0] > a[0]) ? b : a), [0, 0]);
  const [first] = split;
  if (width < 2 || !first || split.length < 2) return null;
  const short = first.cells.length === width - 1;
  if (!most(alike + (short ? 1 : 0), split.length)) return null;
  return {
    lines: short ? [{ ...first, cells: ["", ...first.cells], own: ["", ...first.own] }, ...split.slice(1)] : split,
    share: alike / split.length,
  };
}

/** A number with a comma in it, alone or first in its cell (`0,57`, `35.540,87`, `1,234,567`, `0,57 ± 0,08`). */
const COMMA_NUMBER =
  /^[-+±]?(?:\d+(?:\.\d{3})*,\d+|\d{1,3}(?:,\d{3})+(?:\.\d+)?|,\d+)(?:[eE][-+]?\d+)?(?![\p{L}\p{N}_,])/u;

/** Whether the commas of a semicolon's table are those of its numbers, as spreadsheets write them where a comma stands
 *  before the decimals: nine in ten of the cells with a comma are such numbers. */
function commasAreDecimals({ lines }: Split): boolean {
  const cells = lines.slice(1).flatMap((l) => l.cells.filter((cell) => cell.includes(",")));
  return most(cells.filter((cell) => COMMA_NUMBER.test(cell)).length, cells.length);
}

/** The separator at which a text is a table, with its cells: a tab before all others; a semicolon where the commas are
 *  those of numbers, which can part as many cells in every line as it does; else the one at which most lines split
 *  alike. */
function tableOf(held: readonly Line[]): (Split & { separator: Separator }) | null {
  const tabbed = splitAlike(held, "\t");
  if (tabbed) return { ...tabbed, separator: "\t" };
  const parted = splitAlike(held, ";");
  if (parted && commasAreDecimals(parted)) return { ...parted, separator: ";" };
  const texts = held.map((l) => clean(l.text));
  // A bar within an identifier's own form parts no cells.
  const barred = texts.filter((text) => text.includes("|"));
  const wraps =
    wrappingOf(texts) !== null ||
    most(barred.filter((text) => piecesOf(text, clean).some(({ form }) => form)).length, barred.length);
  let best: (Split & { separator: Separator }) | null = null;
  for (const separator of [",", ";", ...(wraps ? [] : (["|"] as const))] as const) {
    const split = separator === ";" ? parted : splitAlike(held, separator);
    if (split && split.share > (best?.share ?? 0)) best = { ...split, separator };
  }
  return best;
}

/** The titles that name a column of identifiers, whole; and the words that say a column with one of them in its title
 *  holds something about a gene and not its identifier. */
const TITLE =
  /^#?(?:(?:official|approved|hgnc|ensembl|associated|external|input|query|marker|entrez|ncbi|target|human|current|majority)?(?:genes?|features?|transcripts?|proteins?|proteingroups?)?(?:symbols?|names?|stable)?(?:ids?|identifiers?|version|accessions?)?|x|v1|index|var_?names|probe)$/;
const ABOUT =
  /descr|type|length|count|number|num\b|size|set|family|ontolog|pathway|species|organism|chrom|start|end\b|strand|cell|cluster|sample|nick|alias|synonym|note|class|score|expr|product|function|term|source|status|p_?val|ratio|rank/i;
const NAMED = /gene|symbol|ensembl|feature|transcript|protein|hgnc|identifier|accession|\bids?\b|name/i;

/** How surely a title names the column of identifiers: 3 whole, 2 a word of it, 0 not at all. */
function titleRank(title: string | null): number {
  if (title === null || title === "") return 0;
  const plain = title.toLowerCase().replace(/[\s_.()-]+/g, "");
  if (plain !== "" && TITLE.test(plain)) return 3;
  return NAMED.test(title) && !ABOUT.test(title) ? 2 : 0;
}

/** Whether a title says that its column identifies something (`gene_id`, `EntrezID`, `HGNC accession`), so that its
 *  numbers are no quantities. */
export function isIdentifierTitle(title: string | null): boolean {
  if (title === null || /^(?:x|v1|index)$/i.test(title)) return false;
  return (
    titleRank(title) === 3 ||
    /entrez|ncbi|hgnc|accession|identifier|(?:^|[^A-Za-z])ids?$/i.test(title) ||
    /[a-z]IDs?$/.test(title)
  );
}

/** The words a list's own first line titles it with (`gene`, `Gene symbol`, `ENSEMBL ID`, the `x` of R). */
const isTitle = (cell: string) => titleRank(cell) === 3 && !ENSEMBL.test(cell);

/**
 * Whether the first line of a table is its header, by the form of its cells: in some column nine in ten of the other
 * lines' cells are numbers (or Ensembl IDs) and its own is text that is neither; or it is made of titles.
 */
function hasHeader(lines: readonly string[][]): boolean {
  const [first, ...rest] = lines;
  if (!first || rest.length === 0) return false;
  if (first.some((cell) => cell !== "" && isTitle(cell)) && first.every((cell) => !/^[-\d.,]+$|^ENS/.test(cell)))
    return true;
  if (rest.length < 2) return false;
  return first.some((cell, c) => {
    if (cellKind(cell) !== "text") return false;
    const kinds = rest.map((l) => cellKind(l[c] ?? "")).filter((k) => k !== "empty");
    if (kinds.length < 2) return false;
    return (["number", "ensembl"] as const).some((kind) => most(kinds.filter((k) => k === kind).length, kinds.length));
  });
}

/**
 * The lines of a table from its titles on, where these stand under a row of heads over groups of columns ("Expression"
 * over three samples): neither of the two rows has a number or an Ensembl ID, and the second is made of titles, or is
 * words of its own over every column of numbers, of which there are two or more. A column without a title of its own has
 * the head over it.
 */
function fromTitles(split: readonly Row[]): readonly Row[] {
  const [heads, titles, ...rest] = split;
  if (!heads || !titles || rest.length < 2) return split;
  const isWords = ({ cells }: Row) =>
    cells.some((cell) => cell !== "") && cells.every((cell) => cell === "" || cellKind(cell) === "text");
  if (!isWords(heads) || !isWords(titles)) return split;
  const numbers = titles.cells.filter((_, c) => {
    const kinds = rest.map((l) => cellKind(l.cells[c] ?? "")).filter((kind) => kind !== "empty");
    return most(kinds.filter((kind) => kind === "number").length, kinds.length);
  });
  const apart = numbers.length > 1 && !numbers.includes("") && new Set(numbers).size === numbers.length;
  // A word such as "protein" can be a value of the first row under one row of titles.
  const isOwn = (cell: string, c: number) => isTitle(cell) && !rest.some((l) => l.cells[c] === cell);
  if (!apart && (heads.cells.some(isTitle) || !titles.cells.some(isOwn))) return split;
  const under = (own: readonly string[], over: readonly string[]) => own.map((cell, c) => cell || (over[c] ?? ""));
  return [{ ...titles, cells: under(titles.cells, heads.cells), own: under(titles.own, heads.own) }, ...rest];
}

/** The form a column's cells wrap their identifier in, where nine in ten share one. */
function wrappingOf(cells: readonly string[]): Wrapping | null {
  const held = cells.filter((c) => !isMissing(c));
  const share = (test: (cell: string) => boolean) => most(held.filter(test).length, held.length);
  if (share((c) => ENSEMBL.test(c))) return null;
  if (share((c) => ensemblWithin(c) !== null)) return "ensembl";
  if (share((c) => ASSEMBLY_BEFORE.test(c))) return "assembly";
  if (share((c) => NUMBER_AFTER.test(c))) return "number";
  return null;
}

function unwrap(cell: string, wrapping: Wrapping | null): string {
  if (wrapping === "ensembl") return ensemblWithin(cell) ?? cell;
  if (wrapping === "assembly") return cell.replace(ASSEMBLY_BEFORE, "");
  if (wrapping === "number") {
    const name = NUMBER_AFTER.exec(cell)?.[1] ?? cell;
    // A row without a name keeps its number (`?|100130426`).
    return isMissing(name) ? (/\d+/.exec(cell)?.[0] ?? cell) : name;
  }
  return cell;
}

/** The identifiers of one cell: several where it joins them (`ATP5B;ATP5A1`, `A /// B`), as arrays and proteomics
 *  write a row that stands for more than one; each read out of the form it is written in (./forms.ts). */
function identifiersOf(cell: string): Piece[] {
  if (isMissing(cell)) return [];
  // The commas of a number part nothing.
  const pieces = COMMA_NUMBER.test(cell) ? [] : piecesOf(cell, clean).filter((piece) => !isMissing(piece.identifier));
  const named = pieces.every(({ identifier, form }) => form !== null || isWord(identifier) || WHOLE.test(identifier));
  return pieces.length === 1 || (pieces.length > 1 && named) ? pieces : [{ given: cell, identifier: cell, form: null }];
}

/** What a reading says it read of a form that has more in it: the first of each form, and of a wrapping its column
 *  shares. A protein that is marked as none of the sample's is counted, and not said here. */
class Unwrapped {
  readonly #by = new Map<Piece["form"] | "wrapping", { cell: string; identifier: string }>();

  #add(by: Piece["form"] | "wrapping", cell: string, identifier: string): void {
    if (cell !== identifier && !this.#by.has(by) && !markOf(identifier)) this.#by.set(by, { cell, identifier });
  }

  note({ given, identifier, form }: Piece): void {
    if (form !== null) this.#add(form, given, identifier);
  }

  /** A cell read whole, as one identifier. */
  whole(cell: string, wrapping: Wrapping | null): Piece {
    const identifier = unwrap(cell, wrapping);
    if (wrapping !== null && !isMissing(cell)) this.#add("wrapping", cell, identifier);
    return { given: cell, identifier, form: null };
  }

  all(): ListReading["unwrapped"] {
    return [...this.#by.values()];
  }
}

interface Column {
  index: number;
  title: string | null;
  wrapping: Wrapping | null;
  held: number;
  distinct: number;
  examples: string[];
  /** `entries`: the entry names of UniProt (`K2C8_HUMAN`), which stand beside an accession and which no release holds. */
  is: "ensembl" | "names" | "entries" | "numbers" | "counting" | "other";
  /** Its values joined, to tell a column given twice. */
  same: string;
}

/** What nine in ten of these cells hold, each of which may name several: numbers alone, the entry names of UniProt, or
 *  what can be names; null for anything else. It ends with the first cell too many, as in a column of sentences. */
function heldBy(cells: readonly string[]): "numbers" | "entries" | "names" | null {
  const others = { numbers: 0, entries: 0, names: 0 };
  let plain = 0;
  const bound = cells.length * (1 - MOST) + 1e-9;
  for (const cell of cells) {
    const parts = identifiersOf(cell).map(({ identifier }) => identifier);
    if (!parts.every((part) => WHOLE.test(part))) others.numbers++;
    if (!parts.every(isEntryName)) others.entries++;
    if (!parts.every((part) => isWord(part) || WHOLE.test(part) || looksLikeSpreadsheetDate(part))) others.names++;
    if (NUMBER.test(cell) || looksLikeSpreadsheetDate(cell)) plain++;
    if (Math.min(others.numbers, others.entries, others.names) > bound) return null;
  }
  if (!cells.length) return null;
  if (others.numbers <= bound) return "numbers";
  if (others.entries <= bound) return "entries";
  return others.names <= bound && !most(plain, cells.length) ? "names" : null;
}

function columnOf(index: number, title: string | null, own: readonly string[]): Column {
  const wrapping = wrappingOf(own);
  const cells = own.map((c) => unwrap(c, wrapping));
  const held = cells.filter((c) => !isMissing(c));
  const values = new Set(held);
  const share = (test: (cell: string) => boolean) => most(held.filter(test).length, held.length);
  let is: Column["is"] = "other";
  if (share((c) => ENSEMBL.test(c))) is = "ensembl";
  else if (share((c) => WHOLE.test(c))) {
    const steps = held.slice(1).filter((c, i) => Number(c) - Number(held[i]) === 1).length;
    is = held.length > 1 && most(steps, held.length - 1) && Number(held[0]) <= 1 ? "counting" : "numbers";
  } else is = heldBy(held) ?? "other";
  return {
    index,
    title: title === "" ? null : title,
    wrapping,
    held: held.length,
    distinct: values.size,
    examples: [...values].slice(0, 3),
    is,
    same: held.join("\n"),
  };
}

/** The feature an Ensembl column names, genes first. */
function featureRank(column: Column): number {
  const place = ["G", "T", "P"].indexOf(/([A-Z])\d{11}/.exec(column.examples[0] ?? "")?.[1] ?? "");
  return place < 0 ? 3 : place;
}

/** The title of a column whose numbers are those of another authority than NCBI, which has genes of the same numbers. */
const OTHER_NUMBERS = /mim|hgnc|mgi|rgd/i;

/** The column of identifiers, or the question which it is. */
const isTitledNumbers = ({ is, title }: Column) =>
  is === "numbers" && title !== null && /entrez|ncbi|gene.?id/i.test(title) && !OTHER_NUMBERS.test(title);

function chooseColumn(
  columns: readonly Column[],
  rows: number,
): { column: number | null; question: ListQuestion | null } {
  const found = (column: Column) => ({ column: column.index, question: null });
  const ensembl = columns
    .filter((c) => c.is === "ensembl" && c.held * 2 >= rows)
    .sort((a, b) => featureRank(a) - featureRank(b) || a.index - b.index)[0];
  if (ensembl) return found(ensembl);
  const all = columns.filter((c) => c.is === "names" || c.is === "entries");
  const names = all.some((c) => c.is === "names") ? all.filter((c) => c.is === "names") : all;
  const widest = Math.max(0, ...names.map((c) => c.distinct));
  // A label that repeats (a cluster, a chromosome, a direction) is no column of identifiers unless its title says so.
  const able = names.filter((c) => c.distinct * 2 >= widest || titleRank(c.title) === 3);
  const top = Math.max(0, ...able.map((c) => titleRank(c.title)));
  const best = able.filter((c) => titleRank(c.title) === top && (top > 0 || c.distinct * 5 >= widest * 4));
  const first = best[0];
  if (first && best.every((c) => c.same === first.same)) return found(first);
  const numbers = columns.filter((c) => c.is === "numbers");
  const titled = numbers.filter(isTitledNumbers);
  if (first) {
    // Asked, the person chooses among all that can hold identifiers: where some columns are titled as such, among those;
    // first the one with a value of its own in every row, by which the table is kept, then by title.
    const offered = [...(top > 0 ? able.filter((c) => titleRank(c.title) > 0) : best), ...titled].sort(
      (a, b) => titleRank(b.title) - titleRank(a.title) || a.index - b.index,
    );
    const key = offered
      .filter((c) => c.held === rows && c.distinct === rows)
      .reduce<Column | null>((a, b) => (a && a.index < b.index ? a : b), null);
    if (key) offered.splice(0, offered.length, key, ...offered.filter((c) => c !== key));
    return { column: null, question: { kind: "column", columns: offered.map((c) => c.index) } };
  }
  if (titled[0] && titled.length === 1) return found(titled[0]);
  const only = numbers[0];
  if (only && numbers.length === 1) return { column: only.index, question: { kind: "numbers" } };
  const left = columns.filter((c) => c.held > 0 && c.is !== "counting");
  if (left.length === 1 && left[0]) return found(left[0]);
  // No column is of names nearly throughout: the one whose title says that it holds them, if one alone does.
  const said = left.filter((c) => c.is === "other" && titleRank(c.title) === 3);
  if (said.length === 1 && said[0]) return found(said[0]);
  return { column: null, question: { kind: "column", columns: (left.length ? left : columns).map((c) => c.index) } };
}

/* The reading */

/** The first three different values. */
const firstOf = (values: readonly string[]) => [...new Set(values.slice(0, 50))].slice(0, 3);

const NOTHING: ListReading = {
  shape: "lines",
  separator: null,
  header: null,
  columns: [],
  column: 0,
  question: null,
  others: [],
  sets: [],
  set: null,
  wrapping: null,
  unwrapped: [],
  sequences: false,
  identifiers: [],
  rows: [],
  lines: [],
  nameless: [],
};

/** Every line from the first of these to the last, those between that hold nothing too. */
function linesOver(held: readonly Pick<Line, "line">[]): number[] {
  const [first, last] = [held[0]?.line ?? 1, held.at(-1)?.line ?? 0];
  return Array.from({ length: last - first + 1 }, (_, i) => first + i);
}

/** What a sheet writes under its table: the last lines, where each has one filled cell alone and that holds a sentence
 *  (three words or more, and no list of names). They stay lines of the table, and hold no identifier. */
function notesUnder(lines: readonly Row[]): ReadonlySet<Row> {
  const isNote = ({ cells }: Row) => {
    const [only, ...more] = cells.filter((cell) => cell !== "");
    return only !== undefined && !more.length && /\S\s+\S+\s+\S/.test(only) && identifiersOf(only).length === 1;
  };
  const from = lines.findLastIndex((line) => !isNote(line)) + 1;
  return new Set(from > 0 ? lines.slice(from) : []);
}

function readTable(all: readonly Row[], separator: Separator, choice: ListChoice): ListReading {
  const split = choice.header === undefined ? fromTitles(all) : all;
  const useHeader = choice.header ?? hasHeader(split.map((l) => l.cells));
  const header = useHeader ? (split[0]?.cells.map((c) => c.replace(/^#\s*/, "")) ?? null) : null;
  const data = header ? split.slice(1) : split;
  const width = split.reduce((n, l) => Math.max(n, l.cells.length), 1);
  // A row of nothing but separators is a blank one.
  const filled = data.filter((l) => l.cells.some((cell) => cell !== ""));
  const notes = notesUnder(filled);
  const held = data.filter((l) => !notes.has(l));
  const columns = Array.from({ length: width }, (_, c) =>
    columnOf(
      c,
      header?.[c] ?? null,
      held.map((l) => l.cells[c] ?? ""),
    ),
  );
  const chosen =
    choice.column !== undefined && choice.column >= 0 && choice.column < width
      ? { column: choice.column, question: null }
      : chooseColumn(columns, held.length);
  const read = chosen.column === null ? null : (columns[chosen.column] ?? null);
  const question = chosen.question?.kind === "numbers" && choice.numbers ? null : chosen.question;
  const out: ListReading = {
    ...NOTHING,
    shape: "table",
    separator,
    header,
    columns: columns.filter((c) => c.held > 0).map(({ index, title, examples }) => ({ index, title, examples })),
    column: chosen.column,
    question,
    others: columns
      .filter((c) => c !== read && (["ensembl", "names", "entries"].includes(c.is) || isTitledNumbers(c)))
      .map(({ index }) => index),
    wrapping: read?.wrapping ?? null,
    identifiers: [],
    rows: [],
    lines: [],
    nameless: [],
  };
  out.lines = linesOver(filled);
  if (read === null) return out;
  const unwrapped = new Unwrapped();
  for (const row of filled) {
    const { line, textLine, cells, own } = row;
    const found = notes.has(row)
      ? []
      : identifiersOf(unwrapped.whole(cells[read.index] ?? "", read.wrapping).identifier);
    const given = { line, textLine, cells: own };
    if (found.length === 0) out.nameless.push(given);
    for (const piece of found) {
      unwrapped.note(piece);
      out.identifiers.push(piece.identifier);
      out.rows.push(given);
    }
  }
  out.unwrapped = unwrapped.all();
  return out;
}

/** Some different identifiers of any column of a table, taken from all of it. */
export function someOf({ rows }: Pick<ListReading, "rows">, column: number, most: number): string[] {
  const cells = [...new Set(rows.map((row) => clean(row.cells[column] ?? "")))].filter((cell) => !isMissing(cell));
  const wrapping = wrappingOf(cells);
  const step = Math.max(1, cells.length / most);
  const taken = Array.from({ length: Math.min(most, cells.length) }, (_, i) => cells[Math.floor(i * step)] ?? "");
  return [...new Set(taken.flatMap((cell) => identifiersOf(unwrap(cell, wrapping)).map((p) => p.identifier)))];
}

/** Gene sets as GMT writes them: a set a line, its name, a description or an address, its genes. */
interface SetLine extends Omit<Line, "text"> {
  name: string;
  genes: string[];
}
function setsOf(lines: readonly Line[]): SetLine[] | null {
  const sets: SetLine[] = [];
  const widths = new Set<number>();
  let stated = true;
  for (const l of lines) {
    const [name = "", about = "", ...rest] = l.text.split("\t").map(clean);
    // A weight some libraries write after a gene is no part of it.
    const genes = rest.map((g) => g.replace(/,[\d.]+$/, "")).filter((g) => !isMissing(g));
    if (name === "" || genes.length === 0 || !most(genes.filter(isWord).length, genes.length)) return null;
    const said = /^(?:https?:\/\/|>|na$)|\s/i.test(about);
    if (!said && about !== "" && about !== name) return null;
    stated &&= said;
    widths.add(rest.length);
    sets.push({ line: l.line, textLine: l.textLine, name, genes });
  }
  // A line alone is a set only where its second field says so; lines all of one width are a table's.
  return sets.length === 1 ? (stated ? sets : null) : sets.length > 1 && widths.size > 1 ? sets : null;
}

/** The words of one line, each as it was given and as it is read: parted by the signs of ./forms.ts and by tabs, and by
 *  spaces where every word is free of odd characters; a joining "and" and a sentence's last stop are no part of a name. */
function wordsOf(text: string): Piece[] {
  const words: Piece[] = [];
  const cleanWord = (own: string) =>
    clean(own.replace(/^\s*(?:and|or|&)\s+/, "")).replace(/(?<=[\p{L}\p{N})])[.:]$/u, "");
  for (const piece of text.split("\t").flatMap((own) => piecesOf(cleanWord(own), cleanWord))) {
    if (piece.form !== null) {
      words.push(piece);
      continue;
    }
    const parts = piece.identifier
      .split(/\s+/)
      .map(clean)
      .filter((w) => w !== "" && !["and", "or", "&"].includes(w));
    if (parts.length > 1 && parts.every((w) => isSpacedWord(w) || isMissing(w) || WHOLE.test(w) || formOf(w)))
      words.push(...parts.map((w) => formOf(w) ?? { given: w, identifier: w, form: null }));
    else if (parts.length) words.push(piece);
  }
  return words;
}

/** The sign that parts most words of a text: those within a word that is read whole (`sp|P05787|K2C8_HUMAN`) part none.
 *  Null where `///` alone does. */
function separatorIn(lines: readonly Line[], words: readonly string[]): Separator | null {
  const texts = lines.flatMap((l) => l.text.split("///").map((part) => part.trim()));
  const count = (all: readonly string[], sign: string | RegExp) =>
    all.reduce((n, text) => n + text.split(sign).length - 1, 0);
  const between = (sign: string | RegExp) => count(texts, sign) - count(words, sign);
  const counts = (["\t", ",", ";", "|"] as const).map((s) => ({ s, n: between(s) }));
  const best = counts.reduce((a, b) => (b.n > a.n ? b : a));
  return best.n > 0 ? best.s : between(/\s+/) > 0 ? " " : null;
}

function readWords(all: readonly Line[], choice: ListChoice): ListReading {
  const lines = [...all];
  while (lines.length && lines[lines.length - 1]?.text.trim() === "") lines.pop();
  while (lines.length && lines[0]?.text.trim() === "") lines.shift();
  const held = lines.filter((l) => l.text.trim() !== "");
  const cells = held.map((l) => clean(l.text));
  // A line of several cells is no identifier in other text.
  const parted = held.some((l) => /[\t,;]|\/{3}|\S\s+[^\s(]/.test(l.text.trim()));
  const wrapping = parted ? null : wrappingOf(cells);
  const each = wrapping !== null || choice.shape === "lines";
  const titled = choice.header ?? (held.length > 1 && isTitle(cells[0] ?? ""));
  const title = titled ? (held[0] ?? null) : null;
  const data = title ? lines.filter((l) => l !== title) : lines;
  const out: ListReading = {
    ...NOTHING,
    wrapping,
    identifiers: [],
    rows: [],
    lines: linesOver(data.filter((l) => l.text.trim() !== "")),
    nameless: [],
  };
  let several = false;
  const unwrapped = new Unwrapped();
  for (const l of data) {
    const whole = clean(l.text);
    const words = each ? [formOf(whole) ?? unwrapped.whole(whole, wrapping)] : wordsOf(l.text);
    const found = words.filter((w) => !isMissing(w.identifier));
    if (found.length > 1) several = true;
    const { line, textLine } = l;
    // A blank line keeps its place in the list and is no value that is missing.
    out.nameless.push(
      ...words
        .filter((w) => w.given !== "" && isMissing(w.identifier))
        .map((w) => ({ line, textLine, cells: [w.given] })),
    );
    for (const word of found) {
      unwrapped.note(word);
      out.identifiers.push(word.identifier);
      // What was given whole, where only a part of it is read.
      out.rows.push({ line, textLine, cells: [word.given] });
    }
  }
  out.unwrapped = unwrapped.all();
  if (several) {
    out.shape = "words";
    out.separator = separatorIn(
      held,
      [...out.rows, ...out.nameless].flatMap((row) => row.cells),
    );
    out.lines = [];
  }
  out.header = title ? [clean(title.text)] : null;
  out.columns = [{ index: 0, title: out.header?.[0] ?? null, examples: firstOf(out.identifiers) }];
  // Rows that are numbers alone may be ranks or counts as well as NCBI gene IDs: only the person knows.
  if (
    out.identifiers.filter((i) => WHOLE.test(i)).length * 2 > out.identifiers.length &&
    !choice.numbers &&
    !/entrez|ncbi/i.test(out.header?.[0] ?? "")
  )
    out.question = { kind: "numbers" };
  return out;
}

/** Gene sets, all of them or the one chosen, each gene beside its set's name. */
function readSets(sets: readonly SetLine[], chosen: number | undefined) {
  const set = chosen !== undefined && chosen in sets ? chosen : null;
  const out: ListReading = {
    ...NOTHING,
    shape: "sets",
    separator: "\t",
    header: ["set", "identifier"],
    column: 1,
    sets: sets.map((s) => ({ name: s.name, size: s.genes.length })),
    set,
    identifiers: [],
    rows: [],
  };
  for (const s of set === null ? sets : sets.slice(set, set + 1))
    for (const gene of s.genes) {
      out.identifiers.push(gene);
      out.rows.push({ line: s.line, textLine: s.textLine, cells: [s.name, gene] });
    }
  out.columns = [{ index: 1, title: "identifier", examples: firstOf(out.identifiers) }];
  return out;
}

/** The text as a table, or null where its lines are none. */
function asTable(held: readonly Line[], remarks: readonly Line[], choice: ListChoice): ListReading | null {
  const table = tableOf(held);
  if (table) {
    const { separator } = table;
    // The titles may stand on a line of remarks (`#gene	log2FC`): the last one before the data.
    const last = remarks.filter((l) => l.line < (held[0]?.line ?? 0)).at(-1);
    const titles = last ? rowOf(last, separator) : null;
    const titled = titles !== null && titles.cells.length === table.lines[0]?.cells.length;
    const read = readTable(
      titled ? [titles, ...table.lines] : table.lines,
      separator,
      titled && choice.header === undefined ? { ...choice, header: true } : choice,
    );
    // Three columns or more of nothing but names, without titles, are a list laid out in rows.
    const grid =
      choice.shape !== "table" &&
      read.question?.kind === "column" &&
      read.header === null &&
      table.lines.every((l) => l.cells.length >= 3 && l.cells.every((c) => c === "" || isWord(c)));
    return grid ? null : read;
  }
  // One line is a list across, unless a measured value on it says it is a row.
  const [alone] = held;
  if (alone && held.length === 1) {
    for (const separator of ["\t", ",", ";", "|"] as const) {
      const row = rowOf(alone, separator);
      const { cells } = row;
      if (cells.length > 1 && (choice.shape === "table" || cells.some((c) => NUMBER.test(c) && !WHOLE.test(c))))
        return readTable([row], separator, choice);
    }
    return null;
  }
  const spaced = splitAlike(held, " ")?.lines;
  if (!spaced) return null;
  const data = hasHeader(spaced.map((l) => l.cells)) ? spaced.slice(1) : spaced;
  // Words in columns are a table only where the columns differ in kind: a column of numbers or of Ensembl IDs.
  const kinds = Array.from({ length: spaced[0]?.cells.length ?? 0 }, (_, c) => {
    const own = data.map((l) => cellKind(l.cells[c] ?? "")).filter((k) => k !== "empty");
    return (["number", "ensembl", "text"] as const).find((k) => most(own.filter((o) => o === k).length, own.length));
  });
  const differ = kinds.every((k) => k !== undefined) && new Set(kinds).size > 1;
  return differ || choice.shape === "table" ? readTable(spaced, " ", choice) : null;
}

/** Whether a line is the head of a sequence in FASTA. */
const isHead = (line: Line | undefined): line is Line => line !== undefined && /^>[A-Za-z]/.test(line.text);

/** The text read as a list. */
export function readList(text: string, choice: ListChoice = {}): ListReading {
  const vector = insideVector(text);
  // What stands inside brackets keeps the lines it has in the text.
  const over = vector === null ? 0 : text.slice(0, text.indexOf(vector)).split(LINE_ENDS).length - 1;
  const every = withoutMarks(linesOf(vector ?? text, over));
  const remarks = every.filter((l) => isRemark(l.text));
  const shown = every.filter((l) => !isRemark(l.text));
  // The heads of FASTA are its list, whatever stands under or in them.
  const heads = isHead(shown.find((l) => l.text.trim() !== "")) ? shown.filter(isHead) : null;
  const lines = heads ?? shown;
  const held = lines.filter((l) => l.text.trim() !== "");
  if (held.length === 0) return { ...NOTHING, identifiers: [], rows: [], lines: [], nameless: [] };
  if (heads)
    return {
      ...readWords(lines, { ...choice, shape: "lines" }),
      sequences: shown.some((l) => l.text.trim() !== "" && !isHead(l)),
    };
  if (vector === null && choice.shape !== "words" && choice.shape !== "lines") {
    const sets = choice.shape === "table" ? null : setsOf(held);
    if (sets) return readSets(sets, choice.set);
    const table = asTable(held, remarks, choice);
    if (table) return table;
  }
  return readWords(lines, vector === null ? choice : { ...choice, shape: "words" });
}

/** The identifiers (1-based places in the list) that hold a control character, which the api refuses. */
export function placesWithControls(identifiers: readonly string[]): number[] {
  const found: number[] = [];
  // eslint-disable-next-line no-control-regex -- control characters are exactly what is looked for
  const control = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
  identifiers.forEach((identifier, i) => {
    if (control.test(identifier)) found.push(i + 1);
  });
  return found;
}

/** The line of the field each name stands on, from 0, where each has one of its own and they lie close enough to be read
 *  beside it (at most `most` names, and no more than as many lines between them); null for any other list. */
export function fieldLines({ identifiers, rows }: ListReading, most: number): number[] | null {
  const lines = identifiers.map((_, place) => (rows[place]?.textLine ?? place + 1) - 1);
  if (identifiers.length > most || new Set(lines).size < identifiers.length) return null;
  return (lines.at(-1) ?? 0) < 2 * most ? lines : null;
}
