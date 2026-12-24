// The lines of a count table that stand for no gene: spike-ins and the sums of a counting program.
import { describe, expect, it } from "vitest";
import type { GraphDescription } from "../src/api/types";
import { authorsPart, methodsText, recordOf } from "../src/lib/list/export";
import { noGeneOf } from "../src/lib/list/noGenes";
import { countsOf, inView, isToDecide } from "../src/lib/list/outcome";
import { readList } from "../src/lib/list/read";
import { happened, ledeOf, nounOf, readingWords, titleOf } from "../src/lib/list/words";
import { listRun, result } from "./listResults";

const none = (id: string) => result(id, [], { status: "not_found", graph_id: null });
const IDS = ["ENSG00000141510", "ENSG00000204628"];

describe("the lines of a count table that stand for no gene", () => {
  it("are told by their form", () => {
    for (const id of ["ERCC-00002", "ercc-00171"]) expect(noGeneOf(id), id).toBe("spike");
    for (const id of ["__no_feature", "__alignment_not_unique", "N_unmapped", "N_noFeature"])
      expect(noGeneOf(id), id).toBe("sum");
    for (const id of ["ERCC1", "ERCC-1", "ERCC6L2-AS1", "N_gene", "_x", "NAA38"]) expect(noGeneOf(id), id).toBeNull();
  });

  it("are counted apart, wait for nobody, and are none of the genes of the methods sentence", () => {
    const run = listRun([
      result(IDS[0] ?? "", [["ENSG00000141510.21", "TP53"]]),
      result(IDS[1] ?? "", [["ENSG00000204628.14", "RACK1"]]),
      none("ERCC-00002"),
      none("ERCC-00003"),
      none("__no_feature"),
    ]);
    const rows = [...run.answers.values()];
    const counts = countsOf(rows, {});
    expect(counts).toMatchObject({ all: 2, one: 2, decide: 0, know: 0, lost: 0 });
    expect(rows.filter((row) => inView(row, "apart", {})).map((row) => row.id)).toHaveLength(3);
    expect(rows.some((row) => isToDecide(row, {}))).toBe(false);
    expect(rows.map((row) => happened(row, run)).slice(2)).toEqual([
      "a spike-in, no gene",
      "a spike-in, no gene",
      "a summary row, no gene",
    ]);
    const at = { to: 116, last: 116, dates: { months: new Map() } } as unknown as Parameters<typeof titleOf>[2];
    expect(nounOf(run.list.identifiers)).toEqual({ one: "ID", many: "IDs" });
    expect(titleOf({ ...run, ask: { ...run.ask, from: null } }, counts, at)).toBe(
      "Today each of the 2 IDs leads to one gene.",
    );
    expect(ledeOf(run, counts, at)).toContain("2 spike-ins and 1 summary row are not counted.");
    const taken = {
      run,
      description: { organism: "homo_sapiens", content_digest: "abc", snapshot_release: 116 } as GraphDescription,
      version: null,
      site: "https://example.org",
    };
    expect(methodsText(taken)).toMatch(/ converted 2 gene IDs of .*: each led to one gene \(.*\)\.$/);
    expect(authorsPart(run)).toBeNull();
    expect(recordOf(taken)).toMatchObject({ identifiers: 5, one_gene: 2, spike_ins: 2, summary_rows: 1 });
  });

  it("are named as the list is read, and a note under a table is no identifier", () => {
    const text = `gene,n\n${IDS.join(",1\n")},2\n__no_feature,9\n,\n* Genes also reported in ref. 14.,\n`;
    const reading = readList(text);
    expect(reading.identifiers).toEqual([...IDS, "__no_feature"]);
    expect(reading.nameless.map((row) => [row.line, row.cells[0]])).toEqual([[6, "* Genes also reported in ref. 14."]]);
    expect(readingWords(reading)).toEqual(["column 1, gene", "1 row without an ID", "1 summary row"]);
    // A last row of several names is a row, and so is a line of words among the rows.
    expect(readList("gene,n\nTP53,1\nACTB,2\nDDR1 /// MIR4640 /// ABL1,\n").identifiers).toHaveLength(5);
    expect(readList("gene,n\nTP53,1\nnot a gene name,\nACTB,2\n").identifiers).toHaveLength(3);
  });
});
