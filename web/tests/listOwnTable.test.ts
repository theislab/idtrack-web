// A person's own table as it comes back: a row for each of its rows, its cells and titles as they were given, and today's
// columns beside its identifiers.
import { describe, expect, it } from "vitest";
import type { GraphDescription } from "../src/api/types";
import { answersJson, columnText, recordOf, sheetsOf } from "../src/lib/list/export";
import { ownExtension, ownText } from "../src/lib/list/ownTable";
import { readList } from "../src/lib/list/read";
import type { ListRun } from "../src/lib/list/run";
import { takenOf } from "../src/lib/list/taken";
import { listRun, result } from "./listResults";

const RESULTS = [
  result("TP53", [["ENSG00000141510.21", "TP53"]]),
  result("GNB2L1", [["ENSG00000204628.14", "RACK1"]], { change: "renamed" }),
  result("MIR10A", [
    ["ENSG00000284038.1", null],
    ["ENSG00000284567.1", "MIR10A"],
  ]),
  result("RP11-1", [["ENSG00000260000.1", null]]),
  result("GONE", []),
];

/** The run of a text as the form reads it, with the answers of its identifiers. */
function runOf(text: string, over: Partial<ListRun> = {}): ListRun {
  const list = takenOf(readList(text), "my table.csv");
  const given = new Set(list.identifiers);
  return { ...listRun(RESULTS.filter((r) => given.has(r.query_id))), list, different: given.size, ...over };
}
const rowsOf = (run: ListRun, separator = ",") =>
  ownText(run)
    .replace(/\n$/, "")
    .split("\n")
    .map((line) => line.split(separator));
const taken = (run: ListRun) => ({
  run,
  description: { organism: "homo_sapiens", content_digest: "abc", snapshot_release: 116 } as GraphDescription,
  version: null,
  site: "https://example.org",
});

describe("a person's own table", () => {
  it("comes back with its rows, its titles and its cells, and today's columns beside its identifiers", () => {
    const run = runOf("n,gene,log2FC,\n1,TP53,-0.57 ± 0.08,=1+1\n2,GNB2L1,-1.2 (0.3),x\n3,GONE,-,-Inf\n");
    expect(rowsOf(run)).toEqual([
      [
        "n",
        "gene",
        "idtrack_name_today",
        "idtrack_ensembl_gene",
        "idtrack_what_happened",
        "idtrack_certainty",
        "log2FC",
        "",
      ],
      ["1", "TP53", "TP53", "ENSG00000141510.21", "", "settled", "-0.57 ± 0.08", "=1+1"],
      ["2", "GNB2L1", "RACK1", "ENSG00000204628.14", "renamed", "settled", "-1.2 (0.3)", "x"],
      ["3", "GONE", "", "", "no gene", "", "-", "-Inf"],
    ]);
  });

  it("keeps a row without a name and a blank one in their places", () => {
    const run = runOf("gene,n\nTP53,1\n,2\n\nGNB2L1,3\n#N/A,4\n");
    expect(rowsOf(run).map((row) => [row[0], row[1], row[3], row[5]])).toEqual([
      ["gene", "idtrack_name_today", "idtrack_what_happened", "n"],
      ["TP53", "TP53", "", "1"],
      ["", "", "no name given", "2"],
      ["", "", "", ""],
      ["GNB2L1", "RACK1", "renamed", "3"],
      ["#N/A", "", "no name given", "4"],
    ]);
    // The answers have a row for each identifier alone, and its line in the table.
    const { record, rows } = JSON.parse(answersJson(taken(run))) as {
      record: Record<string, unknown>;
      rows: Record<string, unknown>[];
    };
    expect(rows.map((r) => [r["line"], r["query"]])).toEqual([
      [2, "TP53"],
      [5, "GNB2L1"],
    ]);
    expect(record).toMatchObject({ identifiers: 2, rows_without_identifier: 2 });
    expect(columnText(run, "names")).toBe("TP53\n\n\nRACK1\n");
  });

  it("has one row for a cell of several names, with the genes of each", () => {
    const run = runOf('gene\tn\nTP53;GNB2L1\t1\nTP53 /// TP53\t2\nRP11-1\t3\n"MIR10A;GONE"\t4\n');
    const rows = rowsOf(run, "\t").slice(1);
    expect(rows.map((row) => row.slice(0, 4))).toEqual([
      ["TP53;GNB2L1", "TP53;RACK1", "ENSG00000141510.21;ENSG00000204628.14", "GNB2L1: renamed"],
      ["TP53 /// TP53", "TP53", "ENSG00000141510.21", ""],
      // A gene without a name is said to have none; among several its ID stands for the name.
      ["RP11-1", "", "ENSG00000260000.1", "no official symbol"],
      [
        "MIR10A;GONE",
        "ENSG00000284038;MIR10A",
        "ENSG00000284038.1;ENSG00000284567.1",
        "MIR10A: tie of 2 genes; GONE: no gene",
      ],
    ]);
    expect(recordOf(taken(run))).toMatchObject({ rows_with_several_identifiers: 3 });
    // What is copied beside the table says the same.
    expect(columnText(run, "names").split("\n")).toEqual(rows.map((row) => row[1]));
  });

  it("comes back parted as it was, with its decimal commas", () => {
    const run = runOf("Gene ID;log2FC;note\nTP53;-0,57;a;b\n".replace(";a;b", ';"a;b"') + "GNB2L1;1,5;c, d\n");
    expect(ownExtension(run)).toBe("csv");
    const [head, first, second] = ownText(run).split("\n");
    expect(head).toMatch(/^Gene ID;idtrack_name_today;.*;log2FC;note$/);
    expect(first).toMatch(/;-0,57;"a;b"$/);
    expect(second).toMatch(/;1,5;c, d$/);
    expect(ownExtension(runOf("gene\tn\nTP53\t1\nGNB2L1\t2\n"))).toBe("tsv");
  });

  it("keeps titles that are equal, and counts today's where the table was converted before", () => {
    const run = runOf("gene,p,p\nTP53,0.1,0.2\nGNB2L1,0.3,0.4\n");
    expect(rowsOf(run)[0]?.slice(-2)).toEqual(["p", "p"]);
    const again = runOf(ownText(run));
    expect(rowsOf(again)[0]?.slice(0, 5)).toEqual([
      "gene",
      "idtrack_name_today",
      "idtrack_ensembl_gene",
      // Of names and IDs the IDs are read, and the columns stand beside what was read.
      "idtrack_name_today_2",
      "idtrack_ensembl_gene_2",
    ]);
  });

  it("is a column of its own for a pasted list, under its title where it has one", () => {
    expect(rowsOf(runOf("TP53\n\nGNB2L1\n")).map((row) => row.slice(0, 2))).toEqual([
      ["query", "idtrack_name_today"],
      ["TP53", "TP53"],
      ["", ""],
      ["GNB2L1", "RACK1"],
    ]);
    expect(rowsOf(runOf("Gene symbol\nTP53\nGNB2L1\n"))[0]?.[0]).toBe("Gene symbol");
    expect(rowsOf(runOf("TP53, GNB2L1 and GONE")).map((row) => row[0])).toEqual(["query", "TP53", "GNB2L1", "GONE"]);
  });

  it("says of a name that is not answered yet that it is not", () => {
    const run = runOf("TP53\nWAITS\n", { different: 2, answered: 1, state: "running" });
    expect(rowsOf(run)[2]).toEqual(["WAITS", "", "", "not converted yet", ""]);
  });

  it("is the first sheet of the workbook, its numbers numbers, its days days, its identifiers text", () => {
    const run = runOf(
      [
        "gene;p;entrez;old name;when;sampled",
        "TP53;0,05;7157;1E5;;2-Sep-2023",
        "GNB2L1;NA;10399;SEPT2;1-Mar;1-May-2016",
        "GONE;1,5E-10;00123;x;y;NA",
      ].join("\n"),
    );
    const [own, answers, record] = sheetsOf(taken(run));
    const plain = own?.rows.map((r) => [r[0], ...r.slice(5)]);
    expect(own?.name).toBe("Your table");
    expect(plain).toEqual([
      ["gene", "p", "entrez", "old name", "when", "sampled"],
      ["TP53", 0.05, "7157", "1E5", "", new Date(Date.UTC(2023, 8, 2))],
      ["GNB2L1", "NA", "10399", "SEPT2", "1-Mar", new Date(Date.UTC(2016, 4, 1))],
      ["GONE", 1.5e-10, "00123", "x", "y", "NA"],
    ]);
    expect(answers?.rows[0]?.slice(0, 3)).toEqual(["query", "symbol", "shown_name"]);
    // What each column of the answers holds stands in the record.
    for (const name of answers?.rows[0] ?? [])
      expect(
        record?.rows.some(([line]) => String(line).startsWith(`${String(name)}: `)),
        String(name),
      ).toBe(true);
  });
});
