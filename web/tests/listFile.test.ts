// @vitest-environment node
// A file a person drops, opened by its bytes: text in every common encoding, gzip, an Excel workbook, and each kind that
// is refused, in words that say what to do. The workbook written for a download is read back by the same reader.
import { deflateRawSync, gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { decodeText, FILE_MOST, openBytes } from "../src/lib/list/open";
import { readList } from "../src/lib/list/read";
import { columnLetters, writeWorkbook } from "../src/lib/list/workbookWrite";
import { FileProblem, gunzipped, unpacked, Zip } from "../src/lib/list/zip";
import { bgzip } from "./gzipFiles";

const utf8 = (text: string) => new TextEncoder().encode(text);
const bytes = (...parts: (Uint8Array | number[])[]) => new Uint8Array(parts.flatMap((p) => [...p]));

/** A ZIP file of these parts, the way an office program packs one. */
function zip(parts: Record<string, string>, flags = 0): Uint8Array {
  const locals: Uint8Array[] = [];
  const entries: Uint8Array[] = [];
  let at = 0;
  for (const [name, text] of Object.entries(parts)) {
    const own = utf8(name);
    const packed = deflateRawSync(utf8(text));
    const local = new Uint8Array(30 + own.length + packed.length);
    const l = new DataView(local.buffer);
    l.setUint32(0, 0x04034b50, true);
    l.setUint16(26, own.length, true);
    local.set(own, 30);
    local.set(packed, 30 + own.length);
    const entry = new Uint8Array(46 + own.length);
    const e = new DataView(entry.buffer);
    e.setUint32(0, 0x02014b50, true);
    e.setUint16(8, flags, true);
    e.setUint16(10, 8, true);
    e.setUint32(20, packed.length, true);
    e.setUint16(28, own.length, true);
    e.setUint32(42, at, true);
    entry.set(own, 46);
    locals.push(local);
    entries.push(entry);
    at += local.length;
  }
  const end = new Uint8Array(22);
  const v = new DataView(end.buffer);
  v.setUint32(0, 0x06054b50, true);
  v.setUint16(10, entries.length, true);
  v.setUint32(16, at, true);
  return bytes(...locals, ...entries, end);
}

/** A workbook as Excel writes one: shared texts, styles, a hidden sheet, a page of words first. */
function workbook(rows: string, { styles = "", texts = "" } = {}): Uint8Array {
  const type = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet";
  return zip({
    "[Content_Types].xml": "<Types/>",
    "xl/workbook.xml": `<?xml version="1.0"?><workbook><sheets><sheet name="Read &amp; me" sheetId="1" r:id="rId1"/><sheet name="Old" sheetId="2" state="hidden" r:id="rId2"/><sheet name="Table S2" sheetId="3" r:id="rId3"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships><Relationship Id="rId1" Type="${type}" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${type}" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="${type}" Target="/xl/worksheets/sheet3.xml"/></Relationships>`,
    "xl/sharedStrings.xml": `<sst>${texts}</sst>`,
    "xl/styles.xml": `<styleSheet>${styles}</styleSheet>`,
    "xl/worksheets/sheet1.xml": `<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>The genes that differ between the groups</t></is></c></row></sheetData></worksheet>`,
    "xl/worksheets/sheet2.xml": `<worksheet><sheetData><row r="1"><c r="A1"><v>1</v></c></row></sheetData></worksheet>`,
    "xl/worksheets/sheet3.xml": `<worksheet><sheetData>${rows}</sheetData></worksheet>`,
  });
}

const problem = async (given: Uint8Array) => {
  try {
    await openBytes(given);
  } catch (error) {
    if (error instanceof FileProblem) return error.message;
    throw error;
  }
  return null;
};

describe("a text file", () => {
  it("is read in the encoding of its bytes", () => {
    const utf16 = (text: string, little: boolean) =>
      Array.from(text).flatMap((c) => (little ? [c.charCodeAt(0), 0] : [0, c.charCodeAt(0)]));
    expect(decodeText(utf8("TP53\nINS"))).toEqual({ text: "TP53\nINS", encoding: "UTF-8" });
    expect(decodeText(bytes([0xff, 0xfe], utf16("TP53", true)))).toMatchObject({ text: "TP53", encoding: "UTF-16LE" });
    expect(decodeText(bytes([0xfe, 0xff], utf16("TP53", false)))).toMatchObject({ text: "TP53", encoding: "UTF-16BE" });
    expect(decodeText(bytes(utf16("TP53\nINS", true)))).toMatchObject({ text: "TP53\nINS", encoding: "UTF-16LE" });
    expect(decodeText(bytes([0xff, 0xfe, 0, 0], [0x54, 0, 0, 0]))).toEqual({ text: "T", encoding: "UTF-32LE" });
    expect(decodeText(bytes([0, 0, 0xfe, 0xff], [0, 0, 0, 0x54]))).toEqual({ text: "T", encoding: "UTF-32BE" });
    expect(decodeText(bytes(utf8("TNF"), [0xe1]))).toEqual({ text: "TNFá", encoding: "windows-1252" });
  });

  it("is unpacked from the blocks of bgzip (members without a length are the browser's to tell: e2e/listFiles.spec.ts)", async () => {
    const text = async (given: Uint8Array) => (await openBytes(given)).sheets[0]?.text;
    expect(await text(bgzip("TP53\nINS\n", "MYC\n"))).toBe("TP53\nINS\nMYC\n");
    // The bound is of all members together.
    await expect(gunzipped(bgzip("A".repeat(600), "B".repeat(600)), 1000, "is too much.")).rejects.toThrow(
      "is too much.",
    );
    expect(await problem(bgzip("TP53\n").subarray(0, 25))).toMatch(/is damaged/);
  });

  it("is unpacked from gzip, whatever its name", async () => {
    const opened = await openBytes(gzipSync("ENSG00000243485\tMIR1302-2HG\tGene Expression\r\n"));
    expect(opened).toEqual({
      sheets: [{ name: "", text: "ENSG00000243485\tMIR1302-2HG\tGene Expression\n" }],
      sheet: 0,
      encoding: "UTF-8",
    });
  });
});

describe("a workbook", () => {
  const shared = (...texts: string[]) => texts.map((t) => `<si><t>${t}</t></si>`).join("");

  it("gives the sheets it shows, and opens on the one that holds a list", async () => {
    const opened = await openBytes(
      workbook(
        `<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>1.5</v></c></row><row r="4"><c r="A4" t="s"><v>3</v></c></row>`,
        {
          texts: `${shared("Gene", "log2FC", "GNB2L1")}<si><r><t>HLA</t></r><r><t>-A</t></r><rPh sb="0"><t>x</t></rPh></si>`,
        },
      ),
    );
    expect(opened.sheets.map((s) => s.name)).toEqual(["Read & me", "Table S2"]);
    expect(opened.sheet).toBe(1);
    expect(opened.sheets[1]?.text).toBe("Gene\tlog2FC\nGNB2L1\t1.5\n\nHLA-A\t");
    expect(readList(opened.sheets[1]?.text ?? "").identifiers).toEqual(["GNB2L1", "HLA-A"]);
  });

  it("opens on the sheet with the longest list, after one of notes that has a column of words too", async () => {
    const notes = [
      ["Project", "A panel"],
      ["Contact", "The lab"],
      ["Genome", "hg38"],
    ];
    const genes = [["Gene", "note"], ...Array.from({ length: 12 }, (_, i) => [`GENE${String(i)}`, "x"])];
    const blob = await writeWorkbook([
      { name: "Notes", rows: notes, widths: [9, 9] },
      { name: "Genes", rows: genes, widths: [9, 9] },
    ]);
    expect((await openBytes(new Uint8Array(await blob.arrayBuffer()))).sheet).toBe(1);
  });

  it("is written with a filter over the titles of each table, and none over lines of text", async () => {
    const blob = await writeWorkbook([
      {
        name: "Table",
        rows: [
          ["gene", "n"],
          ["TP53", 1],
          ["MYC", 2],
        ],
        widths: [9, 9],
      },
      { name: "Record", rows: [["one line"]], widths: [90], plain: true },
    ]);
    const parts = new Zip(new Uint8Array(await blob.arrayBuffer()));
    const sheet = (nth: number) => parts.text(`xl/worksheets/sheet${String(nth)}.xml`, 10_000, "is too much.");
    expect(await sheet(1)).toContain('</sheetData><autoFilter ref="A1:B3"/></worksheet>');
    expect(await sheet(2)).not.toMatch(/autoFilter|<pane/);
  });

  it("shows a symbol that became a date as the sheet shows it, and keeps a formula's value", async () => {
    const styles = `<numFmts><numFmt numFmtId="170" formatCode="dd/mm/yyyy"/><numFmt numFmtId="171" formatCode="d\\-mmm;@"/><numFmt numFmtId="172" formatCode="&quot;day&quot; 0.0"/><numFmt numFmtId="173" formatCode="[$-409]mmm\\-yy;@"/></numFmts><cellStyleXfs><xf numFmtId="14"/></cellStyleXfs><cellXfs><xf numFmtId="0"/><xf numFmtId="16"/><xf numFmtId="170"/><xf numFmtId="171"/><xf numFmtId="172"/><xf numFmtId="17"/><xf numFmtId="173"/></cellXfs>`;
    const opened = await openBytes(
      workbook(
        `<row><c><v>43160</v></c></row><row><c s="1"><v>43160</v></c></row><row><c s="2"><v>43710</v></c></row><row><c s="3"><v>59</v></c></row><row><c s="4"><v>5</v></c></row><row><c t="str"><f>A1&amp;"x"</f><v>TP53 &lt;x&gt;</v></c></row><row><c t="e"><v>#N/A</v></c></row><row><c t="b"><v>1</v></c></row><row><c s="5"><v>38596</v></c></row><row><c s="6"><v>37134</v></c></row>`,
        { styles },
      ),
    );
    expect(opened.sheets[1]?.text.split("\n")).toEqual([
      "43160",
      "1-Mar",
      "2-Sep-2019",
      "28-Feb",
      "5",
      "TP53 <x>",
      "#N/A",
      "TRUE",
      "Sep-05",
      "Aug-01",
    ]);
  });

  it("is refused past its bounds, where it is damaged, and where it is locked", async () => {
    const far = Array.from(
      { length: 6000 },
      (_, r) => `<row r="${String(r + 1)}"><c r="XFD${String(r + 1)}"><v>1</v></c></row>`,
    );
    expect(await problem(workbook(far.join("")))).toMatch(/^is too large/);
    expect(await problem(workbook(`<row r="1048576000"><c><v>1</v></c></row>`))).toMatch(/^is too large/);
    const whole = workbook("");
    expect(await problem(whole.slice(0, whole.length - 30))).toMatch(/^is damaged/);
    expect(await problem(zip({ "xl/workbook.xml": "<workbook/>" }, 1))).toMatch(/password/);
    expect(await problem(zip({ "xl/workbook.xml": "<workbook/>" }))).toMatch(/no cells/);
  });

  it("holds every identifier as text when it is written, and reads back", async () => {
    const rows = [
      ["You gave", "Row"],
      ["SEPT2", 1],
      ['a "b" <c> & \u0001', 2],
      ["_x0041_", 3],
      ["1-Mar", 4],
      ["", null],
      ["0012", 6],
      ["day", new Date(Date.UTC(2016, 4, 1))],
    ];
    const blob = await writeWorkbook([
      { name: "Answers", rows, widths: [20, 8] },
      { name: "About", rows: [["x"], ["y"]], widths: [90] },
    ]);
    const opened = await openBytes(new Uint8Array(await blob.arrayBuffer()));
    expect(opened.sheets.map((s) => s.name)).toEqual(["Answers", "About"]);
    expect(opened.sheets[0]?.text.split("\n")).toEqual([
      "You gave\tRow",
      "SEPT2\t1",
      'a "b" <c> & \ufffd\t2',
      "_x0041_\t3",
      "1-Mar\t4",
      "",
      "0012\t6",
      // A date in the file, which shows its month in letters.
      "day\t1-May-2016",
    ]);
    expect([0, 25, 26, 701, 702].map(columnLetters)).toEqual(["A", "Z", "AA", "ZZ", "AAA"]);
  });
});

describe("a file that is no list", () => {
  it.each([
    ["a damaged workbook of the old format", bytes([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), /is damaged/],
    ["an AnnData file", bytes([0x89, 0x48, 0x44, 0x46, 0x0d]), /adata\.var_names/],
    ["a PDF", utf8("%PDF-1.7"), /is a PDF/],
    ["an object of R", gzipSync(bytes(utf8("RDX3\nX\n"), [0, 0])), /writeLines\(rownames/],
    ["a matrix's counts", utf8("%%MatrixMarket matrix"), /features\.tsv/],
    ["an archive in gzip", gzipSync(bytes(new Uint8Array(257), utf8("ustar"))), /archive of several files/],
    ["an archive", zip({ "a.txt": "TP53" }), /archive of several files/],
    ["a Word document", zip({ "word/document.xml": "<x/>" }), /Word document/],
    ["bytes that are no text", bytes([1, 0, 0, 5, 9]), /not a text file/],
    ["nothing", utf8(" \n"), /is empty/],
    ["damaged gzip", bytes([0x1f, 0x8b, 8, 0, 1, 2, 3]), /is damaged/],
  ])("%s", async (_, given, words) => {
    expect(await problem(given)).toMatch(words);
  });

  it("a small file that unpacks to more than is read", async () => {
    await expect(unpacked(gzipSync(new Uint8Array(3_000_000)), "gzip", 1_000_000, "is too much.")).rejects.toThrow(
      "is too much.",
    );
    expect(await problem(new Uint8Array(FILE_MOST + 1))).toMatch(/larger than 64 MB/);
  });
});
