// Which columns of a person's table are numbers, for the workbook that gives the table back and for a list's counts:
// quantities are, and nothing that a spreadsheet would change by taking it for one.
import { describe, expect, it } from "vitest";
import { decimalsOf, numbersOf } from "../src/lib/list/numeric";
import { isIdentifierTitle } from "../src/lib/list/read";

const rows = (...cells: string[]) => cells.map((cell) => [cell]);

describe("the numbers of a column", () => {
  it("are read as they are written, and a cell without one is none", () => {
    expect(numbersOf("padj", ["0.05", " 1.2e-300 ", "NA", "", "-3", ".5"], ".")).toEqual([
      0.05,
      1.2e-300,
      null,
      null,
      -3,
      0.5,
    ]);
    expect(numbersOf(null, ["1", "2"], ".")).toEqual([1, 2]);
  });

  it("are none where a cell is anything a number would not give back", () => {
    for (const cells of [
      ["1", "SEPT2"],
      ["00123", "4"],
      ["1", "Inf"],
      ["5%", "6%"],
      ["1,5", "2"],
      ["12345678901234567890", "1"],
      ["1e999", "1"],
      ["1e-999", "1"],
      ["", "NA"],
    ])
      expect(numbersOf("n", cells, "."), cells.join()).toBeNull();
    expect(numbersOf("n", ["0,5", "1.5"], ",")).toBeNull();
  });

  it("are none under a title that identifies something", () => {
    for (const title of ["entrez", "NCBI gene ID", "gene_id", "EntrezID", "HGNC ID", "id", "probe", "taxID"])
      expect(isIdentifierTitle(title), title).toBe(true);
    for (const title of [null, "", "padj", "baseMean", "log2FoldChange", "x", "valid", "grid", "count", "rank"])
      expect(isIdentifierTitle(title), String(title)).toBe(false);
    expect(numbersOf("EntrezGene", ["7157", "3630"], ".")).toBeNull();
  });
});

describe("a table's decimals", () => {
  it("stand after a comma only where a cell can be read in no other way, and none speaks against it", () => {
    expect(decimalsOf(rows("0,5", "1,234", "12"), ";")).toBe(",");
    expect(decimalsOf(rows("1,2E-05"), "\t")).toBe(",");
    expect(decimalsOf(rows("1,234", "12"), ";")).toBe(".");
    expect(decimalsOf(rows("1,5", "0.5"), ";")).toBe(".");
    expect(decimalsOf(rows("1,2", "1,2,3"), "\t")).toBe(".");
    expect(decimalsOf(rows("1,5"), ",")).toBe(".");
    expect(numbersOf("x", ["0,5", "1,234", "12"], ",")).toEqual([0.5, 1.234, 12]);
  });
});
