// A file a person drops or chooses, opened as text: by its first bytes, never by its name. Text in any common encoding,
// gzip around it (the `features.tsv.gz` of Cell Ranger), and an Excel workbook, also of the old format; every other kind is refused in words
// that say what to do instead. A file is not trusted: its size and what it unpacks to are bounded, and nothing in it
// is run. It runs in the list's worker (./listWorker.ts).
import { isMissing, normalizeLines, readList, type ListChoice, type ListReading } from "./read";
import type { Sheet } from "./sheet";
import { readWorkbook } from "./workbook";
import { readOldWorkbook } from "./xls";
import { FileProblem, gunzipped, Zip } from "./zip";

export type Encoding = "UTF-8" | "UTF-16LE" | "UTF-16BE" | "UTF-32LE" | "UTF-32BE" | "windows-1252";

export interface OpenedText {
  /** The sheets of a workbook; one without a name for a text. */
  sheets: Sheet[];
  /** The sheet that looks like a list (its place in `sheets`). */
  sheet: number;
  /** How a text's bytes were read; null for a workbook. */
  encoding: Encoding | null;
}

/** What the list's worker is asked, and what it tells. */
export type ListAsk =
  { ask: "open"; bytes: ArrayBuffer } | { ask: "read"; text: string; choice: ListChoice; most: number };
export type ListTold =
  | { told: "opened"; opened: OpenedText }
  | { told: "read"; reading: ListReading; total: number }
  | { told: "refused"; problem: string }
  | { told: "failed" };

/** The largest file opened, and the most text it may unpack to, in bytes. */
export const FILE_MOST = 64 * 1024 * 1024;
const LARGE = "is larger than 64 MB. Save its column of identifiers in a file of its own.";

const NAMES_OF_ANNDATA = `pathlib.Path("genes.txt").write_text("\\n".join(adata.var_names))`;

/** Kinds of file by their first bytes, and what to do with each. */
const REFUSED: readonly (readonly [string, readonly number[], string])[] = [
  [
    "HDF5",
    [0x89, 0x48, 0x44, 0x46],
    `is an HDF5 file (.h5ad, .h5). Write its gene names to a text file first, in Python: ${NAMES_OF_ANNDATA}`,
  ],
  ["PDF", [0x25, 0x50, 0x44, 0x46], "is a PDF. Copy the identifiers out of it and paste them."],
  ["RTF", [0x7b, 0x5c, 0x72, 0x74, 0x66], "is a formatted document. Save it as plain text."],
  ["bzip2", [0x42, 0x5a, 0x68], "is packed with bzip2. Unpack it first."],
  ["xz", [0xfd, 0x37, 0x7a, 0x58], "is packed with xz. Unpack it first."],
  ["zstd", [0x28, 0xb5, 0x2f, 0xfd], "is packed with Zstandard. Unpack it first."],
  ["PNG", [0x89, 0x50, 0x4e, 0x47], "is a picture."],
  ["JPEG", [0xff, 0xd8, 0xff], "is a picture."],
  [
    "Matrix Market",
    [0x25, 0x25, 0x4d, 0x61, 0x74, 0x72, 0x69, 0x78],
    "has the counts of a matrix. Its genes are in the file beside it, features.tsv or genes.tsv.",
  ],
];

/** The compound file that Excel wrote its workbooks in to 2003. */
const OLD_WORKBOOK = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

const startsWith = (bytes: Uint8Array, signature: readonly number[]) => signature.every((b, i) => bytes[i] === b);

/** R's own objects (`.rds`, `.RData`) once unpacked: `X` or `RDX3` and a line's end. */
const isOfR = (bytes: Uint8Array) =>
  startsWith(bytes, [0x58, 0x0a, 0x00]) || (startsWith(bytes, [0x52, 0x44, 0x58]) && bytes[4] === 0x0a);
/** An archive of several files (`tar`): its mark stands at byte 257. */
const isTar = (bytes: Uint8Array) => startsWith(bytes.subarray(257, 262), [0x75, 0x73, 0x74, 0x61, 0x72]);

/** Text in UTF-32 (the browser's decoders do not read it): four bytes a character after the mark. */
function utf32(bytes: Uint8Array, little: boolean): string {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length % 4 !== 0) throw new FileProblem("is cut off: its last character is not whole. Save it as UTF-8.");
  const parts: string[] = [];
  for (let i = 4; i < bytes.length; i += 4) {
    const code = view.getUint32(i, little);
    if (code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff))
      throw new FileProblem("begins as UTF-32 but has a value that is no character. Save it as UTF-8.");
    parts.push(String.fromCodePoint(code));
  }
  return parts.join("");
}

/** Bytes as text. A byte-order mark names UTF-32, UTF-16 or UTF-8; a NUL in every other byte is UTF-16 without one; any
 *  other NUL is no text; what is not valid UTF-8 is read as Windows-1252, which spreadsheets on Windows write. */
export function decodeText(bytes: Uint8Array): { text: string; encoding: Encoding } {
  // UTF-32's marks first: its little-endian mark begins with UTF-16's.
  if (startsWith(bytes, [0xff, 0xfe, 0x00, 0x00])) return { text: utf32(bytes, true), encoding: "UTF-32LE" };
  if (startsWith(bytes, [0x00, 0x00, 0xfe, 0xff])) return { text: utf32(bytes, false), encoding: "UTF-32BE" };
  const utf16 = (label: "utf-16le" | "utf-16be") => new TextDecoder(label).decode(bytes);
  const little = {
    get text() {
      return utf16("utf-16le");
    },
    encoding: "UTF-16LE" as const,
  };
  const big = {
    get text() {
      return utf16("utf-16be");
    },
    encoding: "UTF-16BE" as const,
  };
  if (startsWith(bytes, [0xff, 0xfe])) return { ...little };
  if (startsWith(bytes, [0xfe, 0xff])) return { ...big };
  const sample = bytes.subarray(0, 4096);
  const nul = { even: 0, odd: 0 };
  sample.forEach((b, i) => {
    if (b === 0) nul[i % 2 ? "odd" : "even"]++;
  });
  const mostly = sample.length * 0.3;
  if (nul.odd > mostly && nul.even === 0) return { ...little };
  if (nul.even > mostly && nul.odd === 0) return { ...big };
  if (nul.even + nul.odd > 0) throw new FileProblem("is not a text file. Give a text, CSV, TSV or Excel file.");
  try {
    return { text: new TextDecoder("utf-8", { fatal: true }).decode(bytes), encoding: "UTF-8" };
  } catch {
    return { text: new TextDecoder("windows-1252").decode(bytes), encoding: "windows-1252" };
  }
}

function refuseKinds(bytes: Uint8Array): void {
  for (const [, signature, words] of REFUSED) if (startsWith(bytes, signature)) throw new FileProblem(words);
  if (isTar(bytes)) throw new FileProblem("is an archive of several files. Unpack it and give the one with the genes.");
  if (isOfR(bytes))
    throw new FileProblem(
      'is an object of R. Write its gene names to a text file first: writeLines(rownames(x), "genes.txt")',
    );
}

/** How much a sheet reads as a list: by how many different words it holds as identifiers where most of its values are
 *  such words; less where it is a table whose column has to be asked for; not at all for anything else. */
function likeness({ text }: Sheet): number {
  const read = readList(text.slice(0, 200_000));
  const held = read.identifiers.filter((i) => !isMissing(i));
  const words = held.filter((i) => !/\s/.test(i) && /\p{L}/u.test(i));
  if (held.length > 1 && words.length * 2 > held.length) return new Set(words).size;
  return read.shape === "table" && read.question?.kind === "column" ? 0.5 : 0;
}

/** The sheet that reads most as a list, the first of those alike: notes and a legend, which often come first in a paper's
 *  workbook, hold fewer words than the list they explain. */
function likelySheet(sheets: readonly Sheet[]): number {
  const by = sheets.map(likeness);
  return by.indexOf(Math.max(...by));
}

async function openZip(bytes: Uint8Array): Promise<OpenedText> {
  const zip = new Zip(bytes);
  if (zip.has("xl/workbook.xml")) {
    const sheets = await readWorkbook(zip);
    return { sheets, sheet: likelySheet(sheets), encoding: null };
  }
  if (zip.has("xl/workbook.bin")) throw new FileProblem("is a binary workbook (.xlsb). Save it as .xlsx or CSV.");
  if (zip.has("word/document.xml"))
    throw new FileProblem("is a Word document. Copy the identifiers out of it and paste them.");
  if (zip.has("content.xml")) throw new FileProblem("is an OpenDocument file. Save it as .xlsx or CSV.");
  throw new FileProblem("is an archive of several files. Unpack it and give the one with the genes.");
}

/** A file's bytes as text, or a `FileProblem` that says why not. */
export async function openBytes(given: Uint8Array): Promise<OpenedText> {
  if (given.length > FILE_MOST) throw new FileProblem(LARGE);
  let bytes = given;
  if (startsWith(bytes, [0x1f, 0x8b]))
    bytes = await gunzipped(
      bytes,
      FILE_MOST,
      "unpacks to more than 64 MB. Save its column of identifiers in a file of its own.",
    );
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04])) return openZip(bytes);
  if (startsWith(bytes, OLD_WORKBOOK)) {
    const sheets = readOldWorkbook(bytes);
    return { sheets, sheet: likelySheet(sheets), encoding: null };
  }
  if (startsWith(bytes, [0x50, 0x4b, 0x05, 0x06])) throw new FileProblem("is an empty archive.");
  refuseKinds(bytes);
  const { text, encoding } = decodeText(bytes);
  if (text.trim() === "") throw new FileProblem("is empty.");
  return { sheets: [{ name: "", text: normalizeLines(text) }], sheet: 0, encoding };
}
