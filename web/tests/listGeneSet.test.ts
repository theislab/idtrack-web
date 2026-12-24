// A list as a gene set: each gene once, without what no set can hold.
import { describe, expect, it } from "vitest";
import { geneSetGmt, geneSetOf, geneSetWords } from "../src/lib/list/geneSet";
import { listRun, result } from "./listResults";

const run = listRun([
  result("GNB2L1", [["ENSG00000204628.14", "RACK1"]], { change: "renamed" }),
  result("RACK1", [["ENSG00000204628.14", "RACK1"]]),
  result("ENST00000269305", [["ENSG00000141510.21", "TP53"]]),
  result("DBC1", [
    ["ENSG00000158941.17", "CCAR2"],
    ["ENSG00000078725.13", "BRINP1"],
  ]),
  result("RP11-1", [["ENSG00000260000.1", null]]),
  result("TWO", [["ENSG00000270000.1", "AAA,BBB"]]),
  result("GONE", []),
  result("ERCC-00002", [], { status: "not_found" }),
]);

describe("a gene set", () => {
  it("has each gene once, by its symbol or its ID, and leaves out what gives none", () => {
    const set = geneSetOf(run);
    expect(set).toEqual({ genes: ["RACK1", "TP53", "ENSG00000260000", "AAA"], open: 1, untold: 0, without: 1 });
    expect(geneSetWords(set)).toBe("4 genes; left out: 1 to decide, 1 without a gene");
  });

  it("has the gene that was chosen in a tie", () => {
    const set = geneSetOf({ ...run, chosen: { DBC1: "ENSG00000158941.17" } });
    expect(set.genes).toContain("CCAR2");
    expect(geneSetWords(set)).toBe("5 genes; left out: 1 without a gene");
  });

  it("is a line of GMT under the name of its list", () => {
    const named = { ...run, to: 116, list: { ...run.list, name: "Rody 2011 (S8).xlsx" } };
    expect(geneSetGmt(named)).toBe(
      "Rody_2011_S8\tGene symbols of Ensembl 116, by IDTrack\tRACK1\tTP53\tENSG00000260000\tAAA\n",
    );
    expect(geneSetGmt({ ...named, list: { ...run.list, name: null } })).toMatch(/^gene_set\t/);
  });
});
