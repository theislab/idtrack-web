// An Excel workbook (.xlsx) written from rows of cells: a list's answers as a spreadsheet opens them, every identifier a
// cell of text, so that no program makes a date of SEPT2 or a number of an accession. The first row of a sheet is its
// titles: it stands in bold, stays in view and has a filter over each column; a day is a date. The browser's own `CompressionStream` does the packing.

export interface SheetRows {
  name: string;
  /** The first row holds the titles. */
  rows: readonly (readonly (string | number | Date | null)[])[];
  /** The width of each column, in characters. */
  widths: readonly number[];
  /** Lines of text under each other: no titles stay in view, and nothing is to be filtered. */
  plain?: boolean;
}

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const RELATIONS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PACKAGE = "http://schemas.openxmlformats.org/package/2006";

/** What XML 1.0 holds no character for: control characters but the tab and the line ends, half a pair, and two that are none. */
const NOT_IN_XML = /(?![\t\n\r])\p{Cc}|\p{Cs}|[\ufffe\uffff]/gu;

/** Text as XML holds it: without the control characters it cannot, and an escape of Excel's own (`_x0041_`) escaped. */
function escaped(text: string): string {
  return text
    .replace(NOT_IN_XML, "\ufffd")
    .replace(/_(?=x[0-9A-F]{4}_)/g, "_x005F_")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** A column's letters (0 is `A`, 27 is `AB`). */
export function columnLetters(column: number): string {
  let letters = "";
  for (let n = column + 1; n > 0; n = Math.floor((n - 1) / 26))
    letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
  return letters;
}

/** The most characters a cell of Excel holds. */
const CELL_MOST = 32_767;

const DAY_MS = 86_400_000;
/** A day as a sheet counts it, from the last of 1899; right from March 1900 on. */
const serialOf = (day: Date) => String(Math.round((day.getTime() - Date.UTC(1899, 11, 30)) / DAY_MS));

function sheetXml({ rows, widths, plain = false }: SheetRows): string {
  const letters = Array.from({ length: Math.max(1, ...rows.map((r) => r.length)) }, (_, c) => columnLetters(c));
  const out = [
    `${HEAD}<worksheet xmlns="${MAIN}"><sheetViews><sheetView workbookViewId="0">${plain ? "" : '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>'}</sheetView></sheetViews><cols>`,
    ...widths.map(
      (w, c) => `<col min="${String(c + 1)}" max="${String(c + 1)}" width="${String(w)}" customWidth="1"/>`,
    ),
    "</cols><sheetData>",
  ];
  rows.forEach((row, r) => {
    const cells = row.map((value, c) => {
      if (value === null || value === "") return "";
      const place = `r="${letters[c] ?? ""}${String(r + 1)}"`;
      if (typeof value === "number") return `<c ${place}><v>${String(value)}</v></c>`;
      if (value instanceof Date) return `<c ${place} s="3"><v>${serialOf(value)}</v></c>`;
      return `<c ${place} s="${r === 0 ? "2" : "1"}" t="inlineStr"><is><t xml:space="preserve">${escaped(value.slice(0, CELL_MOST))}</t></is></c>`;
    });
    out.push(`<row r="${String(r + 1)}">${cells.join("")}</row>`);
  });
  out.push("</sheetData>");
  if (!plain) out.push(`<autoFilter ref="A1:${letters.at(-1) ?? "A"}${String(Math.max(1, rows.length))}"/>`);
  out.push("</worksheet>");
  return out.join("");
}

// Style 1 is text (format 49, `@`), so that a cell stays text when it is edited; style 2 the bold titles; style 3 a day, written as
// `2-Sep-2023`, which no country reads otherwise.
const STYLES = `${HEAD}<styleSheet xmlns="${MAIN}"><numFmts count="1"><numFmt numFmtId="164" formatCode="d\\-mmm\\-yyyy"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="49" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

function partsOf(sheets: readonly SheetRows[]): [string, string][] {
  const each = <T>(of: (sheet: SheetRows, n: string) => T) => sheets.map((sheet, i) => of(sheet, String(i + 1)));
  const types = `${PACKAGE}/content-types`;
  const kind = "application/vnd.openxmlformats-officedocument.spreadsheetml";
  return [
    [
      "[Content_Types].xml",
      `${HEAD}<Types xmlns="${types}"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${kind}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${kind}.styles+xml"/>${each((_, n) => `<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="${kind}.worksheet+xml"/>`).join("")}</Types>`,
    ],
    [
      "_rels/.rels",
      `${HEAD}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${RELATIONS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ],
    [
      "xl/workbook.xml",
      `${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${RELATIONS}"><sheets>${each((s, n) => `<sheet name="${escaped(s.name)}" sheetId="${n}" r:id="rId${n}"/>`).join("")}</sheets></workbook>`,
    ],
    [
      "xl/_rels/workbook.xml.rels",
      `${HEAD}<Relationships xmlns="${PACKAGE}/relationships">${each((_, n) => `<Relationship Id="rId${n}" Type="${RELATIONS}/worksheet" Target="worksheets/sheet${n}.xml"/>`).join("")}<Relationship Id="rId${String(sheets.length + 1)}" Type="${RELATIONS}/styles" Target="styles.xml"/></Relationships>`,
    ],
    ["xl/styles.xml", STYLES],
    ...each((s, n): [string, string] => [`xl/worksheets/sheet${n}.xml`, sheetXml(s)]),
  ];
}

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = (CRC[(c ^ b) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

async function deflated(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// 1 January 1980, the first day a ZIP file knows: a workbook of the same answers is the same file.
const DAY = 0x21;

/** The workbook of these sheets, as the bytes of a file. */
export async function writeWorkbook(sheets: readonly SheetRows[]): Promise<Blob> {
  const parts: BlobPart[] = [];
  const entries: Uint8Array<ArrayBuffer>[] = [];
  let at = 0;
  for (const [name, text] of partsOf(sheets)) {
    const own = new TextEncoder().encode(name);
    const bytes = new TextEncoder().encode(text);
    const packed = await deflated(bytes);
    // What the local record and the directory both say of a part, from its version on.
    const said = new DataView(new ArrayBuffer(26));
    said.setUint16(0, 20, true);
    said.setUint16(4, 8, true);
    said.setUint16(8, DAY, true);
    said.setUint32(10, crc32(bytes), true);
    said.setUint32(14, packed.length, true);
    said.setUint32(18, bytes.length, true);
    said.setUint16(22, own.length, true);
    const local = new Uint8Array(30 + own.length);
    new DataView(local.buffer).setUint32(0, 0x04034b50, true);
    local.set(new Uint8Array(said.buffer), 4);
    local.set(own, 30);
    const entry = new Uint8Array(46 + own.length);
    const view = new DataView(entry.buffer);
    view.setUint32(0, 0x02014b50, true);
    view.setUint16(4, 20, true);
    entry.set(new Uint8Array(said.buffer), 6);
    view.setUint32(42, at, true);
    entry.set(own, 46);
    entries.push(entry);
    parts.push(local, packed);
    at += local.length + packed.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(
    12,
    entries.reduce((n, e) => n + e.length, 0),
    true,
  );
  end.setUint32(16, at, true);
  return new Blob([...parts, ...entries, end.buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}
