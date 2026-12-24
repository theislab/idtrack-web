// The sheets of a workbook in Excel's format of 1997 to 2003 (.xls) as text (./sheet.ts), which most supplements of that
// time have. The file is a small file system (Compound File Binary), of which one stream is opened: the workbook, a run
// of records (BIFF8, or BIFF5 of Excel 95). Of these only what a list needs is read: the names of the sheets, the shared
// texts, the number formats and the cells. A formula gives the value the file keeps for it. Macros, drawings and links lie in
// other streams and records, and none of them is read. The file is not trusted: every place it names is checked, every
// chain in it ends, and the text it gives is bounded.
import { dateForm, dateText, Grid, LOCKED, NO_CELLS, TEXT_MOST, type DateForm, type Sheet } from "./sheet";
import { FileProblem } from "./zip";

const DAMAGED = "is damaged: its parts are not where it says. Save it again.";
const damaged = () => new FileProblem(DAMAGED);

/* The file system */

/** From here on a number in a table of sectors is a mark: free, the end of a chain, a sector of the table itself. */
const MARKS = 0xfffffffa;
const [STREAM, ROOT] = [2, 5];

/** The streams of a compound file by name. */
class Compound {
  readonly #bytes: Uint8Array;
  readonly #view: DataView;
  readonly #size: number;
  /** After each sector the next of its chain; the same for the small sectors, which lie in one stream of the root's. */
  readonly #next: Uint32Array;
  readonly #nextSmall: Uint32Array;
  readonly #small: Uint8Array;
  readonly #smallSize: number;
  readonly #smallUnder: number;
  readonly #streams = new Map<string, { start: number; size: number }>();

  constructor(bytes: Uint8Array) {
    if (bytes.length < 512) throw damaged();
    this.#bytes = bytes;
    this.#view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const [shift, smallShift] = [this.#view.getUint16(30, true), this.#view.getUint16(32, true)];
    if (shift < 9 || shift > 12 || smallShift !== 6) throw damaged();
    this.#size = 1 << shift;
    this.#smallSize = 1 << smallShift;
    this.#smallUnder = this.#view.getUint32(56, true);
    this.#next = this.#table();
    this.#nextSmall = numbers(this.#chain(this.#view.getUint32(60, true)));
    const directory = this.#chain(this.#view.getUint32(48, true));
    const view = new DataView(directory.buffer);
    let root = { start: MARKS, size: 0 };
    for (let at = 0; at + 128 <= directory.length; at += 128) {
      const length = Math.min(64, view.getUint16(at + 64, true));
      const name = new TextDecoder("utf-16le").decode(directory.subarray(at, at + Math.max(0, length - 2)));
      const own = { start: view.getUint32(at + 116, true), size: view.getUint32(at + 120, true) };
      const kind = directory[at + 66];
      if (kind === ROOT) root = own;
      else if (kind === STREAM && !this.#streams.has(name.toLowerCase())) this.#streams.set(name.toLowerCase(), own);
    }
    this.#small = this.#chain(root.start).subarray(0, root.size);
  }

  has(name: string): boolean {
    return this.#streams.has(name.toLowerCase());
  }

  stream(name: string): Uint8Array | null {
    const own = this.#streams.get(name.toLowerCase());
    if (!own) return null;
    const whole =
      own.size < this.#smallUnder
        ? chained(own.start, this.#nextSmall, this.#small, this.#smallSize, 0)
        : this.#chain(own.start);
    if (whole.length < own.size) throw damaged();
    return whole.subarray(0, own.size);
  }

  #chain(start: number): Uint8Array {
    return chained(start, this.#next, this.#bytes, this.#size, this.#size);
  }

  /** The table of all sectors: the sectors that hold it are listed in the header, and past 109 of them in a chain. */
  #table(): Uint32Array {
    const most = Math.ceil(this.#bytes.length / this.#size);
    const places: number[] = [];
    for (let at = 76; at < 512; at += 4) places.push(this.#view.getUint32(at, true));
    let next = this.#view.getUint32(68, true);
    for (let i = 0; next < MARKS; i++) {
      const at = (next + 1) * this.#size;
      // Each sector of this chain names as many of the table's as it has room for, so that it is short.
      if (i * (this.#size / 4 - 1) > most || at + this.#size > this.#bytes.length) throw damaged();
      for (let k = 0; k < this.#size - 4; k += 4) places.push(this.#view.getUint32(at + k, true));
      next = this.#view.getUint32(at + this.#size - 4, true);
    }
    const held = places.filter((place) => place < MARKS);
    if (held.length > most) throw damaged();
    const table = new Uint8Array(held.length * this.#size);
    held.forEach((place, i) => {
      const at = (place + 1) * this.#size;
      table.set(this.#bytes.subarray(at, at + this.#size), i * this.#size);
    });
    return numbers(table);
  }
}

function numbers(bytes: Uint8Array): Uint32Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return Uint32Array.from({ length: Math.floor(bytes.length / 4) }, (_, i) => view.getUint32(i * 4, true));
}

/** The sectors of a chain, one after another: `first` is where sector 0 stands. A chain holds no sector twice, so it is
 *  never longer than what it lies in. The last sector of a file may be cut. */
function chained(start: number, next: Uint32Array, from: Uint8Array, size: number, first: number): Uint8Array {
  const places: number[] = [];
  const most = Math.ceil(from.length / size);
  for (let sector = start; sector < MARKS; sector = next[sector] ?? MARKS) {
    if (places.length >= most || first + sector * size >= from.length) throw damaged();
    places.push(first + sector * size);
  }
  const whole = new Uint8Array(places.length * size);
  places.forEach((at, i) => {
    whole.set(from.subarray(at, at + size), i * size);
  });
  return whole;
}

/* The records */

const RECORD = {
  bof: 0x0809,
  eof: 0x000a,
  locked: 0x002f,
  codepage: 0x0042,
  from1904: 0x0022,
  sheet: 0x0085,
  texts: 0x00fc,
  continued: 0x003c,
  format: 0x041e,
  style: 0x00e0,
  text: 0x0204,
  richText: 0x00d6,
  sharedText: 0x00fd,
  number: 0x0203,
  small: 0x027e,
  smalls: 0x00bd,
  formula: 0x0006,
  formulaText: 0x0207,
  truthOrError: 0x0205,
} as const;
const BIFF8 = 0x0600;

interface BiffRecord {
  type: number;
  data: Uint8Array;
  view: DataView;
  /** Where the next one stands. */
  next: number;
}

function recordAt(bytes: Uint8Array, at: number): BiffRecord | null {
  if (at + 4 > bytes.length) return null;
  const head = new DataView(bytes.buffer, bytes.byteOffset + at, 4);
  const next = at + 4 + head.getUint16(2, true);
  if (next > bytes.length) return null;
  const data = bytes.subarray(at + 4, next);
  return { type: head.getUint16(0, true), data, view: new DataView(data.buffer, data.byteOffset, data.length), next };
}

/** A record's own data and those of the records that continue it. */
function piecesFrom(bytes: Uint8Array, first: BiffRecord): Uint8Array[] {
  const pieces = [first.data];
  for (let at = first.next; ;) {
    const more = recordAt(bytes, at);
    if (more?.type !== RECORD.continued) return pieces;
    pieces.push(more.data);
    at = more.next;
  }
}

/** Reads on through the pieces of a record. */
class Reading {
  readonly #pieces: readonly Uint8Array[];
  #piece = 0;
  #at: number;

  constructor(pieces: readonly Uint8Array[], at = 0) {
    this.#pieces = pieces;
    this.#at = at;
  }

  /** What is left of this piece; the next piece where nothing is. */
  #left(): Uint8Array {
    while (this.#at >= (this.#pieces[this.#piece]?.length ?? Infinity)) {
      this.#at -= this.#pieces[this.#piece]?.length ?? 0;
      this.#piece++;
    }
    const piece = this.#pieces[this.#piece];
    if (!piece) throw damaged();
    return piece.subarray(this.#at);
  }

  byte(): number {
    const [value = 0] = this.#left();
    this.#at++;
    return value;
  }

  number(bytes: 1 | 2 | 4): number {
    let value = 0;
    for (let i = 0; i < bytes; i++) value += this.byte() * 256 ** i;
    return value;
  }

  skip(bytes: number): void {
    this.#at += bytes;
  }

  /** Characters of one byte each (the low byte of UTF-16) or of two. In a next piece they begin with their mark anew. */
  characters(count: number, wide: boolean): string {
    const parts: string[] = [];
    let [left, two] = [count, wide];
    while (left > 0) {
      if (this.#at >= (this.#pieces[this.#piece]?.length ?? 0)) two = (this.byte() & 1) === 1;
      const piece = this.#left();
      const n = Math.min(left, Math.floor(piece.length / (two ? 2 : 1)));
      if (n === 0) throw damaged();
      parts.push(charactersOf(piece.subarray(0, two ? 2 * n : n), two));
      this.#at += two ? 2 * n : n;
      left -= n;
    }
    return parts.join("");
  }

  /** A text as BIFF8 writes it, without the fonts of its parts and the readings beside it. */
  text(lengthBytes: 1 | 2): string {
    const count = this.number(lengthBytes);
    const marks = this.byte();
    const fonts = marks & 8 ? this.number(2) : 0;
    const beside = marks & 4 ? this.number(4) : 0;
    const text = this.characters(count, (marks & 1) === 1);
    this.skip(4 * fonts + beside);
    return text;
  }
}

/** The low bytes of UTF-16 are not Windows-1252, as which a browser's decoder reads `latin1`: each is its own code. */
function charactersOf(bytes: Uint8Array, wide: boolean): string {
  if (wide) return new TextDecoder("utf-16le").decode(bytes);
  let text = "";
  for (let i = 0; i < bytes.length; i += 4096) text += String.fromCharCode(...bytes.subarray(i, i + 4096));
  return text;
}

/** The letters of a text of Excel 95, by the number of its code page. */
function lettersOf(page: number): TextDecoder {
  try {
    return new TextDecoder(page === 10_000 || page === 32_768 ? "macintosh" : `windows-${String(page)}`);
  } catch {
    return new TextDecoder("windows-1252");
  }
}

const ERRORS: Partial<Record<number, string>> = {
  0x00: "#NULL!",
  0x07: "#DIV/0!",
  0x0f: "#VALUE!",
  0x17: "#REF!",
  0x1d: "#NAME?",
  0x24: "#NUM!",
  0x2a: "#N/A",
};
const truthOrError = (value: number, isError: boolean) =>
  isError ? (ERRORS[value] ?? "#N/A") : value ? "TRUE" : "FALSE";

/** A number in four bytes: a whole one, or the upper half of another; either may stand for its hundredth. */
function smallNumber(view: DataView, at: number): number {
  const held = view.getInt32(at, true);
  let value = held >> 2;
  if (!(held & 2)) {
    const double = new DataView(new ArrayBuffer(8));
    double.setInt32(4, held & ~3, true);
    value = double.getFloat64(0, true);
  }
  return held & 1 ? value / 100 : value;
}

interface Book {
  is8: boolean;
  letters: TextDecoder;
  from1904: boolean;
  texts: readonly string[];
  forms: readonly DateForm[];
  sheets: readonly { name: string; at: number }[];
}

/** A text in a record of its own from `at` on: after a length of one byte or two. */
function textIn(
  bytes: Uint8Array,
  record: BiffRecord,
  at: number,
  book: Pick<Book, "is8" | "letters">,
  size: 1 | 2 = 2,
) {
  if (book.is8) return new Reading(piecesFrom(bytes, record), at).text(size);
  const length = size === 1 ? record.view.getUint8(at) : record.view.getUint16(at, true);
  return book.letters.decode(record.data.subarray(at + size, at + size + length));
}

/** What the workbook says of all its sheets. */
function bookOf(bytes: Uint8Array): Book {
  const first = recordAt(bytes, 0);
  if (first?.type !== RECORD.bof) throw damaged();
  const is8 = first.view.getUint16(0, true) === BIFF8;
  const book = { is8, letters: lettersOf(1252), from1904: false };
  const codes = new Map<number, string>();
  const styles: number[] = [];
  const texts: string[] = [];
  const named = new Map<number, string>();
  for (let record = recordAt(bytes, first.next); record?.type !== RECORD.eof;) {
    if (!record) throw damaged();
    const { type, view, data } = record;
    if (type === RECORD.locked) throw new FileProblem(LOCKED);
    else if (type === RECORD.codepage) book.letters = lettersOf(view.getUint16(0, true));
    else if (type === RECORD.from1904) book.from1904 = view.getUint16(0, true) === 1;
    else if (type === RECORD.style) styles.push(view.getUint16(2, true));
    else if (type === RECORD.format) codes.set(view.getUint16(0, true), textIn(bytes, record, 2, book, is8 ? 2 : 1));
    else if (type === RECORD.sheet) {
      // Shown, and a sheet of cells (not a chart, nor a module of macros).
      const at = view.getUint32(0, true);
      if (((data[4] ?? 0) & 3) === 0 && data[5] === 0)
        // Of several names for one place the first is a sheet.
        named.set(at, named.get(at) ?? textIn(bytes, record, 6, book, 1));
    } else if (type === RECORD.texts) {
      const reading = new Reading(piecesFrom(bytes, record), 8);
      const count = view.getUint32(4, true);
      if (count > bytes.length) throw damaged();
      for (let i = 0; i < count; i++) texts.push(reading.text(2));
    }
    record = recordAt(bytes, record.next);
  }
  const sheets = [...named].map(([at, name]) => ({ name, at }));
  return { ...book, texts, sheets, forms: styles.map((id) => dateForm(id, codes)) };
}

function sheetText(bytes: Uint8Array, start: number, book: Book, room: { left: number }): string {
  const grid = new Grid(room);
  const first = recordAt(bytes, start);
  if (first?.type !== RECORD.bof) throw damaged();
  /** The cell of a formula whose text follows in a record of its own. */
  let waits: { row: number; column: number } | null = null;
  /** The parts within the sheet that have a beginning and an end of their own: its charts. */
  let within = 0;
  const numberText = (value: number, style: number) => {
    const form = book.forms[style] ?? null;
    return form ? dateText(String(value), form, book.from1904) : String(value);
  };
  for (let record = recordAt(bytes, first.next); ; record = recordAt(bytes, record.next)) {
    // Every sheet ends in a record of its own: one that breaks off has lost rows.
    if (!record) throw damaged();
    const { type, view, data } = record;
    if (type === RECORD.bof) within++;
    else if (type === RECORD.eof) {
      if (within-- === 0) break;
    }
    if (within > 0) continue;
    if (type === RECORD.formulaText) {
      if (waits) grid.put(waits.row, waits.column, textIn(bytes, record, 0, book));
      waits = null;
      continue;
    }
    if (!CELLS.has(type)) continue;
    const [row, column, style] = [view.getUint16(0, true), view.getUint16(2, true), view.getUint16(4, true)];
    if (column >= COLUMNS) throw damaged();
    const put = (value: string) => {
      grid.put(row, column, value);
    };
    if (type === RECORD.sharedText) put(book.texts[view.getUint32(6, true)] ?? "");
    else if (type === RECORD.text || type === RECORD.richText) put(textIn(bytes, record, 6, book));
    else if (type === RECORD.number) put(numberText(view.getFloat64(6, true), style));
    else if (type === RECORD.small) put(numberText(smallNumber(view, 6), style));
    else if (type === RECORD.truthOrError) put(truthOrError(view.getUint8(6), view.getUint8(7) === 1));
    else if (type === RECORD.smalls)
      for (let at = 4, i = 0; at + 8 <= data.length; at += 6, i++)
        grid.put(row, column + i, numberText(smallNumber(view, at + 2), view.getUint16(at, true)));
    else if (view.getUint16(12, true) !== 0xffff) put(numberText(view.getFloat64(6, true), style));
    else if (view.getUint8(6) === 0) waits = { row, column };
    else if (view.getUint8(6) < 3) put(truthOrError(view.getUint8(8), view.getUint8(6) === 2));
  }
  return grid.text();
}
/** The columns a sheet of this format has. */
const COLUMNS = 256;
const CELLS: ReadonlySet<number> = new Set([
  RECORD.sharedText,
  RECORD.text,
  RECORD.richText,
  RECORD.number,
  RECORD.small,
  RECORD.smalls,
  RECORD.formula,
  RECORD.truthOrError,
]);

/** The sheets of an old workbook that are shown and hold cells, in the workbook's order. */
export function readOldWorkbook(bytes: Uint8Array): Sheet[] {
  try {
    const file = new Compound(bytes);
    const stream = file.stream("Workbook") ?? file.stream("Book");
    if (!stream) {
      if (file.has("EncryptedPackage")) throw new FileProblem(LOCKED);
      if (file.has("WordDocument"))
        throw new FileProblem("is a Word document. Copy the identifiers out of it and paste them.");
      throw new FileProblem(
        "has no table that can be read here. Save it as .xlsx or CSV, or copy its column and paste it.",
      );
    }
    const book = bookOf(stream);
    const room = { left: TEXT_MOST };
    const sheets = book.sheets
      .map(({ name, at }) => ({ name, text: sheetText(stream, at, book, room) }))
      .filter(({ text }) => text.trim() !== "");
    if (!sheets.length) throw new FileProblem(NO_CELLS);
    return sheets;
  } catch (error) {
    // A record shorter than what it has to hold.
    throw error instanceof RangeError ? damaged() : error;
  }
}
