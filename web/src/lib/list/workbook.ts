// The sheets of an Excel workbook (.xlsx) as text (./sheet.ts). Only what a list needs is opened: the names of the
// sheets, their cells, the shared texts and the number formats. A formula gives the value the workbook keeps for it;
// nothing is computed, and nothing in the file is run.
//
// A symbol that a spreadsheet took for a date (MARCH1, SEPT2) is a number in the file with a date's format. It is written
// as the sheet shows it (`1-Mar`), which is the form IDTrack knows and answers with the symbols it can have been; a date
// with a year is written with it (`2-Sep-2023`), which IDTrack reads alike.
import { dateForm, dateText, Grid, NO_CELLS, TEXT_MOST, TOO_LARGE, type DateForm, type Sheet } from "./sheet";
import { FileProblem, type Zip } from "./zip";

/** The most a part of a workbook unpacks to (bytes). */
const PART_MOST = 160 * 1024 * 1024;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/** Text of the file as written: its entities, and the escapes Excel writes for characters XML does not hold. */
function decoded(text: string): string {
  if (!text.includes("&") && !text.includes("_x")) return text;
  return text
    .replace(
      /&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|([a-z]{2,4}));/gi,
      (whole, hex?: string, number?: string, name?: string) => {
        if (name !== undefined) return ENTITIES[name] ?? whole;
        const code = hex !== undefined ? Number.parseInt(hex, 16) : Number(number);
        return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
      },
    )
    .replace(/_x([0-9A-F]{4})_/g, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));
}

/** Walk the tags of a part, each with the text before it: a pass over the file without a tree of it. `name` is without
 *  its prefix (`x:row` is `row`), and begins with `/` where the tag closes. */
function walk(xml: string, tag: (name: string, own: string, before: string) => void): void {
  let at = 0;
  for (;;) {
    const open = xml.indexOf("<", at);
    if (open < 0) return;
    const close = xml.indexOf(">", open);
    if (close < 0) return;
    const before = xml.slice(at, open);
    at = close + 1;
    const own = xml.slice(open + 1, close);
    if (own.startsWith("?") || own.startsWith("!")) continue;
    const head = /^(\/?)(?:[\w.-]+:)?([\w.-]+)/.exec(own.slice(0, 80));
    if (!head) continue;
    const name = `${head[1] ?? ""}${head[2] ?? ""}`;
    tag(name, own, before);
    // An empty element closes itself.
    if (own.endsWith("/")) tag(`/${name}`, "", "");
  }
}

const attribute = (own: string, name: string) => {
  const value = new RegExp(`(?:^|\\s)(?:[\\w.-]+:)?${name}="([^"]*)"`).exec(own)?.[1];
  return value === undefined ? undefined : decoded(value);
};

/** The shared texts of a workbook: the runs of each joined, without the readings some languages keep beside a word. */
function sharedTexts(xml: string | null): string[] {
  const texts: string[] = [];
  let text = "";
  let aside = false;
  walk(xml ?? "", (name, _, before) => {
    if (name === "si") text = "";
    else if (name === "rPh") aside = true;
    else if (name === "/rPh") aside = false;
    else if (name === "/t" && !aside) text += before;
    else if (name === "/si") texts.push(decoded(text));
  });
  return texts;
}

/** The form of each style a cell names. */
function dateForms(xml: string | null): DateForm[] {
  const codes = new Map<number, string>();
  const forms: DateForm[] = [];
  let cells = false;
  walk(xml ?? "", (name, own) => {
    if (name === "numFmt") codes.set(Number(attribute(own, "numFmtId")), attribute(own, "formatCode") ?? "");
    else if (name === "cellXfs") cells = true;
    else if (name === "/cellXfs") cells = false;
    else if (name === "xf" && cells) forms.push(dateForm(Number(attribute(own, "numFmtId") ?? 0), codes));
  });
  return forms;
}

/** The column of a cell's place (`AB12` is 27). */
function columnOf(place: string): number {
  let column = 0;
  for (let i = 0; i < place.length && i < 3; i++) {
    const letter = place.charCodeAt(i) - 64;
    if (letter < 1 || letter > 26) break;
    column = column * 26 + letter;
  }
  return column - 1;
}

interface Workbook {
  texts: readonly string[];
  forms: readonly DateForm[];
  from1904: boolean;
}

function sheetText(xml: string, book: Workbook, room: { left: number }): string {
  const grid = new Grid(room);
  let row = -1;
  let column = 0;
  let kind = "";
  let style = 0;
  let value = "";
  const cellText = () => {
    if (kind === "s") return book.texts[Number(value)] ?? "";
    if (kind === "b") return value === "1" ? "TRUE" : "FALSE";
    if (kind !== "" && kind !== "n") return decoded(value);
    const form = value === "" ? null : (book.forms[style] ?? null);
    return form ? dateText(value, form, book.from1904) : value;
  };
  walk(xml, (name, own, before) => {
    if (name === "row") {
      const given = Number(attribute(own, "r"));
      row = Number.isInteger(given) && given > row + 1 ? given - 1 : row + 1;
      grid.reach(row);
      column = 0;
    } else if (name === "c") {
      const place = columnOf(attribute(own, "r") ?? "");
      if (place >= 0) column = place;
      kind = attribute(own, "t") ?? "";
      style = Number(attribute(own, "s") ?? 0);
      value = "";
    } else if (name === "/v" || name === "/t") value += before;
    else if (name === "/c") {
      grid.put(row, column, cellText());
      column++;
    }
  });
  return grid.text();
}

/** The sheets of a workbook that are shown and hold cells, in the workbook's order. */
export async function readWorkbook(zip: Zip): Promise<Sheet[]> {
  const part = (name: string) => zip.text(name, PART_MOST, TOO_LARGE);
  const book = (await part("xl/workbook.xml")) ?? "";
  const targets = new Map<string, string>();
  walk((await part("xl/_rels/workbook.xml.rels")) ?? "", (name, own) => {
    const [id, target] = [attribute(own, "Id"), attribute(own, "Target")];
    if (name === "Relationship" && id && target && (attribute(own, "Type") ?? "").endsWith("/worksheet"))
      targets.set(id, target.startsWith("/") ? target.slice(1) : `xl/${target}`);
  });
  const named: { name: string; path: string }[] = [];
  let from1904 = false;
  walk(book, (name, own) => {
    if (name === "workbookPr") from1904 = /^(1|true)$/.test(attribute(own, "date1904") ?? "");
    if (name !== "sheet" || (attribute(own, "state") ?? "visible") !== "visible") return;
    const path = targets.get(attribute(own, "id") ?? "");
    // A part that several names point to is one sheet.
    if (path && !named.some((n) => n.path === path)) named.push({ name: attribute(own, "name") ?? "", path });
  });
  const workbook: Workbook = {
    texts: sharedTexts(await part("xl/sharedStrings.xml")),
    forms: dateForms(await part("xl/styles.xml")),
    from1904,
  };
  const sheets: Sheet[] = [];
  const room = { left: TEXT_MOST };
  for (const { name, path } of named) {
    const text = sheetText((await part(path)) ?? "", workbook, room);
    if (text.trim() !== "") sheets.push({ name, text });
  }
  if (sheets.length === 0) throw new FileProblem(NO_CELLS);
  return sheets;
}
