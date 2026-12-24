// A workbook in Excel's format of 1997 to 2003, or of Excel 95, written for a test: the records of its stream, and the
// compound file around them.
const u8 = (...values: number[]) => Uint8Array.from(values);
const u16 = (...values: number[]) => new Uint8Array(Uint16Array.from(values).buffer);
const u32 = (...values: number[]) => new Uint8Array(Uint32Array.from(values).buffer);
const double = (value: number) => new Uint8Array(Float64Array.of(value).buffer);
export const joined = (...parts: Uint8Array[]): Uint8Array => {
  const whole = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
  let at = 0;
  for (const part of parts) {
    whole.set(part, at);
    at += part.length;
  }
  return whole;
};
const low = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));
const wide = (text: string) => u16(...Array.from({ length: text.length }, (_, i) => text.charCodeAt(i)));

export const record = (type: number, ...parts: Uint8Array[]) => {
  const data = joined(...parts);
  return joined(u16(type, data.length), data);
};
const isLow = (text: string) => !/[^\u0000-\u00ff]/.test(text); // eslint-disable-line no-control-regex -- a byte each
/** A text of BIFF8 after a length of one byte or two. */
const text8 = (text: string, size: 1 | 2) =>
  joined(
    size === 1 ? u8(text.length) : u16(text.length),
    u8(isLow(text) ? 0 : 1),
    isLow(text) ? low(text) : wide(text),
  );
const text5 = (text: string, size: 1 | 2) => joined(size === 1 ? u8(text.length) : u16(text.length), low(text));

export type OldCell =
  | string
  | number
  | boolean
  | { date: number; form: "day" | "year" }
  | { formula: string | number | boolean }
  | { error: number };
export interface OldSheet {
  name: string;
  rows: (OldCell | null)[][];
  hidden?: boolean;
}

const STYLE = { day: 1, year: 2 };
/** A number whose bytes are the kind of a formula's value that is none: its mark stands in the last two. */
const notNumber = (kind: number, value: number) => u8(kind, 0, value, 0, 0, 0, 0xff, 0xff);

function cellRecords(row: number, column: number, cell: OldCell, texts: string[], is8: boolean): Uint8Array[] {
  const at = (style = 0) => u16(row, column, style);
  if (typeof cell === "string") {
    if (!is8) return [record(0x0204, at(), text5(cell, 2))];
    if (!texts.includes(cell)) texts.push(cell);
    return [record(0x00fd, at(), u32(texts.indexOf(cell)))];
  }
  // Whole numbers as four bytes, others as eight.
  if (typeof cell === "number")
    return [
      Number.isInteger(cell) ? record(0x027e, at(), u32(((cell << 2) | 2) >>> 0)) : record(0x0203, at(), double(cell)),
    ];
  if (typeof cell === "boolean") return [record(0x0205, at(), u8(Number(cell), 0))];
  if ("date" in cell) return [record(0x0203, at(STYLE[cell.form]), double(cell.date))];
  if ("error" in cell) return [record(0x0205, at(), u8(cell.error, 1))];
  const { formula } = cell;
  const rest = u8(0, 0, 0, 0, 0, 0, 0, 0);
  if (typeof formula === "number") return [record(0x0006, at(), double(formula), rest)];
  if (typeof formula === "boolean") return [record(0x0006, at(), notNumber(1, Number(formula)), rest)];
  return [record(0x0006, at(), notNumber(0, 0), rest), record(0x0207, is8 ? text8(formula, 2) : text5(formula, 2))];
}

/** The stream of a workbook. `cut`: the shared texts go on in a next record after so many characters of the last.
 *  `again`: so many more names point to each sheet. */
export function oldStream(
  sheets: readonly OldSheet[],
  { is8 = true, from1904 = false, cut = 0, again = 0, more = [] as Uint8Array[] } = {},
): Uint8Array {
  const bof = (kind: number) => record(0x0809, u16(is8 ? 0x0600 : 0x0500, kind, 0, 0));
  const eof = record(0x000a);
  const texts: string[] = [];
  const bodies = sheets.map(({ rows }) =>
    joined(
      bof(0x10),
      ...rows.flatMap((cells, row) =>
        cells.flatMap((cell, column) => (cell === null ? [] : cellRecords(row, column, cell, texts, is8))),
      ),
      // A chart in the sheet, with an end of its own.
      bof(0x20),
      record(0x0203, u16(0, 0, 0), double(9)),
      eof,
      eof,
    ),
  );
  const shared = () => {
    const whole = joined(u32(texts.length, texts.length), ...texts.map((text) => text8(text, 2)));
    if (!cut) return record(0x00fc, whole);
    // The rest of the last text goes on in the other width, after a mark of its own.
    const last = (texts.at(-1) ?? "").slice(-cut);
    return joined(record(0x00fc, whole.subarray(0, whole.length - cut)), record(0x003c, u8(1), wide(last)));
  };
  const style = (id: number) => record(0x00e0, u16(0, id), new Uint8Array(16));
  const head = (starts: readonly number[]) =>
    joined(
      bof(0x05),
      ...more,
      record(0x0042, u16(is8 ? 1200 : 1251)),
      record(0x0022, u16(Number(from1904))),
      record(0x041e, u16(164), is8 ? text8('d/m/yyyy "y"', 2) : text5("d/m/yyyy", 1)),
      style(0),
      style(16),
      style(164),
      ...sheets.flatMap(({ name, hidden }, i) =>
        Array<Uint8Array>(1 + again).fill(
          record(0x0085, u32(starts[i] ?? 0), u8(Number(hidden ?? false), 0), is8 ? text8(name, 1) : text5(name, 1)),
        ),
      ),
      ...(is8 ? [shared()] : []),
      eof,
    );
  const { length } = head([]);
  const starts = bodies.map((_, i) => bodies.slice(0, i).reduce((n, body) => n + body.length, length));
  return joined(head(starts), ...bodies);
}

const [END, FREE, TABLE] = [0xfffffffe, 0xffffffff, 0xfffffffd];
const padded = (bytes: Uint8Array, to: number) => joined(bytes, new Uint8Array((to - (bytes.length % to)) % to));

/** The compound file of one stream. A short one lies in small sectors. */
export function compound(name: string, stream: Uint8Array): Uint8Array {
  const small = stream.length < 4096;
  const body = padded(stream, small ? 64 : 512);
  const held = padded(body, 512);
  const sectors = held.length / 512;
  const chain = (n: number, from: number) => Array.from({ length: n }, (_, i) => (i === n - 1 ? END : from + i + 1));
  const full = (values: number[]) => u32(...values, ...Array<number>((128 - (values.length % 128)) % 128).fill(FREE));
  const smallTable = small ? full(chain(body.length / 64, 0)) : new Uint8Array(0);
  // The sectors: the table, the directory, the table of small ones, the stream.
  const tables = Math.ceil((sectors + 8) / 127);
  const start = tables + 1 + smallTable.length / 512;
  const table = full([
    ...Array<number>(tables).fill(TABLE),
    END,
    ...chain(smallTable.length / 512, tables + 1),
    ...chain(sectors, start),
  ]);
  const entry = (title: string, kind: number, at: number, size: number) =>
    joined(
      padded(joined(wide(`${title}\0`), new Uint8Array(1)), 64),
      u16(2 * title.length + 2),
      u8(kind, 1),
      u32(FREE, FREE, 1),
      new Uint8Array(36),
      u32(at, size, 0),
    );
  const directory = padded(
    joined(
      entry("Root Entry", 5, small ? start : END, small ? held.length : 0),
      entry(name, 2, small ? 0 : start, stream.length),
    ),
    512,
  );
  const header = joined(
    u8(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1),
    new Uint8Array(16),
    u16(0x3e, 3, 0xfffe, 9, 6, 0, 0, 0),
    u32(0, tables, tables, 0, 4096, small ? tables + 1 : END, smallTable.length / 512, END, 0),
    u32(...Array.from({ length: 109 }, (_, i) => (i < tables ? i : FREE))),
  );
  return joined(header, table, directory, smallTable, held);
}
