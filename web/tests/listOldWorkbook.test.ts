// A workbook in Excel's format of 1997 to 2003 (`.xls`), which most supplements of that time have: opened as a newer one.
import { describe, expect, it } from "vitest";
import { openBytes } from "../src/lib/list/open";
import { compound, joined, oldStream, record, type OldSheet } from "./oldWorkbook";

const opened = (sheets: readonly OldSheet[], settings?: Parameters<typeof oldStream>[1], name = "Workbook") =>
  openBytes(compound(name, oldStream(sheets, settings)));
const problem = (bytes: Uint8Array) =>
  openBytes(bytes).then(
    () => "",
    (error: unknown) => (error instanceof Error ? error.message : ""),
  );
const lines = (text: string | undefined) => text?.split("\n").map((line) => line.split("\t"));

const GENES: OldSheet = {
  name: "Genes",
  rows: [
    ["Table S1"],
    [],
    ["Symbol", "Fold", "n", "ok"],
    ["GNB2L1", 1.5, 3, true],
    [{ date: 40238, form: "day" }, -2.25, -7, false],
    [{ date: 40238, form: "year" }, { formula: 0.5 }, { formula: true }, { error: 0x2a }],
    [{ formula: "MLL2" }, null, { formula: "" }],
    ["β-actin", 1],
    ['a "b"', 2],
  ],
};
const READ = [
  ["Table S1", "", "", ""],
  [""],
  ["Symbol", "Fold", "n", "ok"],
  ["GNB2L1", "1.5", "3", "TRUE"],
  ["1-Mar", "-2.25", "-7", "FALSE"],
  ["1-Mar-2010", "0.5", "TRUE", "#N/A"],
  ["MLL2", "", "", ""],
  ["β-actin", "1", "", ""],
  ['a "b"', "2", "", ""],
];

describe("a workbook of the old format", () => {
  it("gives its cells as the sheet shows them, each on its row", async () => {
    const { sheets, encoding } = await opened([GENES]);
    expect(sheets.map(({ name }) => name)).toEqual(["Genes"]);
    expect(lines(sheets[0]?.text)).toEqual(READ);
    expect(encoding).toBeNull();
  });

  it("is read alike from its large sectors, and opens on its longest list", async () => {
    const long = Array.from({ length: 3000 }, (_, i) => [`GENE${String(i)}`, i / 3]);
    const { sheets, sheet } = await opened([GENES, { name: "Alle Größen", rows: long }]);
    expect(sheet).toBe(1);
    expect(sheets[1]?.name).toBe("Alle Größen");
    expect(lines(sheets[1]?.text)).toEqual(long.map(([gene, n]) => [gene, String(n)]));
  });

  it("goes on with a text that its shared texts break off, whatever the width of its letters", async () => {
    const { sheets } = await opened([{ name: "s", rows: [["TP53", "MARCH1"], ["KIAA1967"]] }], { cut: 5 });
    expect(lines(sheets[0]?.text)).toEqual([
      ["TP53", "MARCH1"],
      ["KIAA1967", ""],
    ]);
  });

  it("counts its days from 1904 where it says so", async () => {
    const day: OldSheet = { name: "s", rows: [[{ date: 38776, form: "year" }]] };
    expect((await opened([day])).sheets[0]?.text).toBe("28-Feb-2006");
    expect((await opened([day], { from1904: true })).sheets[0]?.text).toBe("1-Mar-2010");
  });

  it("is read in the letters of Excel 95 too", async () => {
    const cyrillic = "\u00c3\u00e5\u00ed";
    const { sheets } = await opened(
      [
        {
          name: "Lab",
          rows: [
            [cyrillic, 1],
            ["GNB2L1", 0.5],
          ],
        },
      ],
      { is8: false },
      "Book",
    );
    expect(sheets[0]?.name).toBe("Lab");
    expect(lines(sheets[0]?.text)).toEqual([
      ["Ген", "1"],
      ["GNB2L1", "0.5"],
    ]);
  });

  it("shows no sheet that the workbook hides, and says where none is left", async () => {
    const { sheets } = await opened([{ ...GENES, name: "Old", hidden: true }, GENES]);
    expect(sheets.map(({ name }) => name)).toEqual(["Genes"]);
    expect(await problem(compound("Workbook", oldStream([{ ...GENES, hidden: true }])))).toMatch(/no cells/);
  });

  it("is refused where it is locked, damaged or no workbook", async () => {
    const locked = oldStream([GENES], { more: [record(0x002f, new Uint8Array(6))] });
    expect(await problem(compound("Workbook", locked))).toMatch(/password/);
    expect(await problem(compound("EncryptedPackage", locked))).toMatch(/password/);
    expect(await problem(compound("WordDocument", locked))).toMatch(/Word document/);
    expect(await problem(compound("Contents", locked))).toMatch(/copy its column and paste it/);
    const whole = compound("Workbook", oldStream([GENES]));
    expect(await problem(whole.slice(0, 1200))).toMatch(/is damaged/);
    // A chain of sectors that leads back into itself ends all the same.
    const round = whole.slice();
    new DataView(round.buffer).setUint32(512 + 4, 1, true);
    expect(await problem(round)).toMatch(/is damaged/);
  });

  it("says that it is damaged where a sheet breaks off, and does not give the rows before as the whole", async () => {
    const stream = oldStream([GENES]);
    // The last record of the last sheet is gone, or nothing but zeros stands in its place.
    expect(await problem(compound("Workbook", stream.slice(0, -4)))).toMatch(/is damaged/);
    expect(await problem(compound("Workbook", stream.slice().fill(0, -60)))).toMatch(/is damaged/);
    // A cell where no sheet of this format has a column.
    const far = record(0x0205, new Uint8Array(Uint16Array.of(0, 256, 0).buffer), new Uint8Array(2));
    const at = stream.length - 4;
    expect(await problem(compound("Workbook", joined(stream.slice(0, at), far, stream.slice(at))))).toMatch(
      /is damaged/,
    );
  });

  it("reads a sheet once, however many names point to it", async () => {
    const { sheets } = await opened([GENES], { again: 3 });
    expect(sheets.map(({ name }) => name)).toEqual(["Genes"]);
  });
});
