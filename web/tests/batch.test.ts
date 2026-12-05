// The batch's list and table read from what was pasted, the rows' notes, their shared answers, the table of one row
// per identifier with its provenance, the list's dating as the page keeps it, and the drawing window of a long table:
// every rule on the form of the data only.
import { describe, expect, it } from "vitest";
import type { BatchResponse, ConversionResult } from "../src/api/types";
import { cellKind, detectHeader, looksLikeSpreadsheetDate, parseTable, splitCells } from "../src/lib/batchList";
import { batchProvenance, rowTable, spreadsheetSafe } from "../src/lib/batchExport";
import { listDatingOf, rangeArgument, rangeOfArgument } from "../src/lib/batchDating";
import { batchRows, filterRows, readKind, sharedAnswers } from "../src/lib/batchTable";
import { windowOf } from "../src/lib/useRowWindow";
import { readVocabulary } from "../src/lib/vocabulary";
import { description, fixture, vocabularyResponse } from "./fixtures";

const vocabulary = readVocabulary(vocabularyResponse());

describe("a list read as a table (parseTable), one identifier a line", () => {
  it("reads one identifier per line and the first cell of a table", () => {
    expect(parseTable("INS\n\n PDX1 \r\nGCG\tglucagon\nNM_000207\tx\nA\tB\n").identifiers).toEqual([
      "INS",
      "PDX1",
      "GCG",
      "NM_000207",
      "A",
    ]);
    expect(parseTable("INS,x\nPDX1,y").identifiers).toEqual(["INS", "PDX1"]);
  });
  it("keeps the order and repeats", () => {
    expect(parseTable("b\na\nb").identifiers).toEqual(["b", "a", "b"]);
  });
});

describe("a pasted table", () => {
  it("splits cells outside quotes and reads quoted cells without their quotes", () => {
    expect(splitCells('"a,b", c ,"say ""x"""', ",")).toEqual(["a,b", "c", 'say "x"']);
    expect(splitCells("a\tb", null)).toEqual(["a\tb"]);
  });

  it("judges cells by their form", () => {
    expect(cellKind("-2.86")).toBe("number");
    expect(cellKind("1,5")).toBe("number");
    expect(cellKind("ENSG00000141510.9")).toBe("ensembl");
    expect(cellKind("ENSMUSG00000051951")).toBe("ensembl");
    expect(cellKind("TP53")).toBe("text");
    expect(cellKind("")).toBe("empty");
  });

  it("takes a first line of text over a column of numbers or Ensembl ids as the header", () => {
    const table = parseTable(
      "Ensembl Gene ID\tAssociated Gene Name\tlog2FC\nENSG00000141510.9\tTP53\t-2.86\nENSG00000012048.13\tBRCA1\t-2.71\n",
    );
    expect(table.header).toEqual(["Ensembl Gene ID", "Associated Gene Name", "log2FC"]);
    expect(table.identifiers).toEqual(["ENSG00000141510.9", "ENSG00000012048.13"]);
    expect(table.rows.map((r) => r.line)).toEqual([2, 3]);
    expect(table.rows[0]?.cells).toEqual(["ENSG00000141510.9", "TP53", "-2.86"]);
    const features = parseTable(
      "gene_id\tgene_name\tfeature_type\nENSMUSG00000051951\tXkr4\tGene Expression\nENSMUSG00000089699\tGm1992\tGene Expression\n",
    );
    expect(features.detected).toEqual({ column: 0, kind: "ensembl" });
    expect(features.identifiers).toHaveLength(2);
    const symbols = parseTable("symbol,log2FC\nINS,1.2\nTP53,-0.4\n");
    expect(symbols.detected).toEqual({ column: 1, kind: "number" });
    expect(symbols.identifiers).toEqual(["INS", "TP53"]);
  });

  it("leaves a list without a header as it is, and follows the person's choice", () => {
    expect(parseTable("INS\nTP53\nBRCA2\n").header).toBeNull();
    expect(detectHeader([["INS"], ["TP53"]], 0)).toBeNull();
    expect(parseTable("gene\nINS\nTP53\n", { header: true }).identifiers).toEqual(["INS", "TP53"]);
    const off = parseTable("Ensembl Gene ID\tx\nENSG00000141510.9\t1\nENSG00000012048.13\t2\n", { header: false });
    expect(off.identifiers[0]).toBe("Ensembl Gene ID");
    expect(parseTable("a\tTP53\nb\tINS\n", { column: 1 }).identifiers).toEqual(["TP53", "INS"]);
    expect(parseTable("a\t\nb\tINS\n", { column: 1 }).skipped).toEqual([1]);
  });

  it("knows the forms a spreadsheet gives a date, and no gene", () => {
    for (const date of ["1-Mar", "2-Sep", "Sep-2", "01-mar-2020", "2023-09-02", "9/2/2023"])
      expect(looksLikeSpreadsheetDate(date)).toBe(true);
    for (const symbol of ["MARCH1", "SEPT2", "MAT1", "TP53", "NM_000207", "1"])
      expect(looksLikeSpreadsheetDate(symbol)).toBe(false);
  });
});

function results(organism: string, name = "batch_json"): ConversionResult[] {
  return (JSON.parse(fixture(organism, name).raw) as BatchResponse).results;
}

const first = results("homo_sapiens")[0];
if (!first) throw new Error("no result in the fixture");
const base: ConversionResult = first;
const make = (over: Partial<ConversionResult>): ConversionResult => ({ ...base, ...over });

describe("the notes of an answer", () => {
  it("are IDTrack's notes of each row, in IDTrack's order; a row needs care where one is a warning", () => {
    for (const organism of ["homo_sapiens", "sus_scrofa"]) {
      const list = results(organism);
      const rows = batchRows(list, vocabulary);
      rows.forEach((row, i) => {
        const result = list[i];
        if (!result) throw new Error("a row without its result");
        expect(row.notes.map((n) => n.code)).toEqual(result.notes.map((n) => n.code));
        expect(row.care).toBe(result.notes.some((n) => n.tone === "warning"));
      });
    }
    const quiet = batchRows([make({ notes: [] })], vocabulary)[0];
    expect(quiet?.notes).toEqual([]);
    expect(quiet?.care).toBe(false);
    const fact = { code: "renamed" as const, tone: "fact" as const, text: "", genes: [], releases: [] };
    expect(batchRows([make({ notes: [fact] })], vocabulary)[0]?.care).toBe(false);
  });

  it("reads the kind of a reading from its match", () => {
    expect(readKind(make({ match: "exact" }))).toBe("written");
    expect(readKind(make({ match: "copy:synonym:exact" }))).toBe("copy");
    expect(readKind(make({ match: "unicode:synonym:case" }))).toBe("synonym");
    expect(readKind(make({ match: "case" }))).toBe("case");
    expect(readKind(make({ match: null }))).toBe("not_read");
  });
});

describe("the rows of a batch", () => {
  const best = base.candidates.find((c) => c.best);
  if (!best) throw new Error("no best candidate in the fixture");
  const answerOf = (query_id: string, target: string) =>
    make({ query_id, no_target: false, candidates: [{ ...best, target, gene: target, best: true }] });
  const list = [answerOf("A", "G1"), answerOf("B", "G1"), answerOf("A", "G1"), answerOf("C", "G2")];

  it("flags an answer shared by different identifiers, not by a repeat of one", () => {
    const rows = batchRows(list, vocabulary);
    expect(rows.map((r) => r.shared)).toEqual([[1], [0, 2], [1], []]);
    expect(sharedAnswers(rows)).toEqual({ answers: 1, rows: 3 });
    expect(filterRows(rows, { statuses: new Set(), shared: true }).map((r) => r.index)).toEqual([0, 1, 2]);
  });

  it("writes one row per identifier with the person's columns and the provenance first", () => {
    const rows = batchRows(list, vocabulary);
    const graph = description("homo_sapiens");
    const request = {
      identifiers: list.map((r) => r.query_id),
      from_release: null,
      to_release: null,
      to_database: null,
      from_database: null,
      explain: false,
      inference: true,
      read_copies: true,
    };
    const source = {
      separator: "\t" as const,
      header: ["id", "log2FC"],
      column: 0,
      rows: list.map((r, i) => ({ line: i + 2, cells: [r.query_id, i === 1 ? "=1+1" : "-0.5"] })),
    };
    const provenance = batchProvenance({
      description: graph,
      version: null,
      request,
      requestId: "r1",
      serverTiming: null,
      answeredAt: "2026-11-27T00:00:00.000Z",
      count: list.length,
      source,
      resolvedTo: 115,
      now: new Date("2026-11-27T01:00:00Z"),
    });
    expect(provenance.request.resolved).toEqual({
      to_release: 115,
      from_release:
        "each identifier by IDTrack's default reading: at the target release where it holds there, else at its latest release",
    });
    // Every key of the provenance is in the api's style (snake case), the dating's too.
    const dated = batchProvenance({
      description: graph,
      version: null,
      request: { ...request, from_release: "66-67" },
      requestId: "r1",
      serverTiming: null,
      answeredAt: null,
      count: list.length,
      source: {
        ...source,
        dated: {
          range: { first: 66, last: 67 },
          sentence: "written at Ensembl 66 to 67",
          datable: true,
          found: 36,
          distinct: 38,
          request_id: "r2",
        },
      },
      resolvedTo: 115,
      now: new Date("2026-11-27T01:00:00Z"),
    });
    const keys = (value: unknown): string[] =>
      value && typeof value === "object"
        ? Object.entries(value).flatMap(([k, v]) => (Array.isArray(value) ? keys(v) : [k, ...keys(v)]))
        : [];
    expect(keys(dated).filter((k) => /[A-Z]/.test(k))).toEqual([]);
    expect(dated.dating).toMatchObject({ range: { first: 66, last: 67 }, found: 36, request_id: "r2" });
    expect(dated.request.resolved.from_release).toBe("66-67");
    // The line of the dating in the table's notes: the range sent, the endpoint, the request id and IDTrack's sentence.
    const datedNotes = rowTable(rows, dated, { ...source, dated: dated.dating }, null)
      .split("\n")
      .filter((l) => l.startsWith("# from_release "));
    expect(datedNotes).toHaveLength(1);
    expect(datedNotes[0]).toContain("66-67");
    expect(datedNotes[0]).toContain("/dating, request id r2");
    expect(datedNotes[0]).toContain("written at Ensembl 66 to 67");
    const text = rowTable(rows, provenance, source, null);
    const lines = text.trimEnd().split("\n");
    const comments = lines.filter((l) => l.startsWith("#"));
    expect(comments.join("\n")).toContain(graph.content_digest ?? "");
    expect(comments.join("\n")).toContain("homo_sapiens");
    const table = lines.filter((l) => !l.startsWith("#"));
    const head = table[0]?.split("\t") ?? [];
    // The page's columns around IDTrack's, IDTrack's by IDTrack's names.
    expect(head.slice(0, 9)).toEqual([
      "index",
      "line",
      "id",
      "log2FC",
      "query",
      "read_as",
      "match",
      "read_at",
      "status",
    ]);
    for (const column of ["gene", "target", "route", "change", "record_answer", "candidates", "notes", "note"])
      expect(head).toContain(column);
    expect(table).toHaveLength(list.length + 1);
    const cell = (row: number, column: string) => table[row]?.split("\t")[head.indexOf(column)];
    // One numbering with the page (#, from 1) beside the line of what was given.
    expect(cell(1, "index")).toBe("1");
    expect(cell(1, "line")).toBe("2");
    expect(cell(1, "log2FC")).toBe("-0.5");
    expect(cell(2, "log2FC")).toBe("'=1+1");
    expect(cell(2, "shared_with")).toBe("1;3");
    // Every code of a note written is defined in the head, with its tone.
    for (const note of rows.flatMap((r) => r.notes))
      expect(comments.some((c) => c.startsWith(`#   ${note.code} (${note.tone}): `))).toBe(true);
    // The same table as CSV: a cell with a comma is quoted.
    const csv = rowTable(
      rows,
      provenance,
      { ...source, rows: source.rows.map((r) => ({ ...r, cells: [r.cells[0] ?? "", "a,b"] })) },
      null,
      null,
      { format: "csv" },
    );
    expect(csv.split("\n").find((l) => l.startsWith("1,"))).toContain('"a,b"');
  });

  it("writes a cell a spreadsheet would read as a formula as text, and numbers as they are", () => {
    expect(spreadsheetSafe("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(spreadsheetSafe("@SUM(1)")).toBe("'@SUM(1)");
    expect(spreadsheetSafe("-2.86")).toBe("-2.86");
    expect(spreadsheetSafe("+1")).toBe("+1");
    expect(spreadsheetSafe("TP53")).toBe("TP53");
  });
});

describe("the drawing window of a long table", () => {
  const offsets = Float64Array.from({ length: 401 }, (_, i) => i * 40);
  it("draws the rows in view and a margin around them, with spacers for the rest", () => {
    const w = windowOf(offsets, 4000, 4800, 5);
    expect(w.start).toBe(95);
    expect(w.end).toBe(126);
    expect(w.above).toBe(95 * 40);
    expect(w.below).toBe((400 - 126) * 40);
  });
  it("reaches the first and the last row, and an empty table", () => {
    expect(windowOf(offsets, 0, 400, 5).start).toBe(0);
    const last = windowOf(offsets, 15600, 17000, 5);
    expect(last.end).toBe(400);
    expect(last.below).toBe(0);
    expect(windowOf(Float64Array.from([0]), 0, 100)).toEqual({ start: 0, end: 0, above: 0, below: 0 });
  });
});

describe("the list's dating as the page keeps it, and the range it sends", () => {
  const date = (range: { first: number; last: number } | null, datable: boolean) => ({
    range,
    assembly: null,
    datable,
    years: null,
    rests_on: "gene ids",
    found: 9,
    distinct: 10,
    margin: null,
    next_best: null,
    by_kind: {},
    changes_if_read_today: null,
    differ_within_range: null,
    sentence: "written at Ensembl 74 to 75",
  });
  it("keeps the range, the sentence, whether it dates the list and what it rests on", () => {
    expect(listDatingOf(date({ first: 74, last: 75 }, true), "r1")).toEqual({
      range: { first: 74, last: 75 },
      sentence: "written at Ensembl 74 to 75",
      datable: true,
      found: 9,
      distinct: 10,
      request_id: "r1",
    });
  });
  it("keeps nothing where IDTrack gives no range", () => {
    expect(listDatingOf(date(null, false), "r1")).toBeNull();
  });
  it("sends a release as a number and a range as first-last, and reads them back", () => {
    expect(rangeArgument({ first: 74, last: 74 })).toBe(74);
    expect(rangeArgument({ first: 74, last: 75 })).toBe("74-75");
    expect(rangeOfArgument(74)).toEqual({ first: 74, last: 74 });
    expect(rangeOfArgument("74-75")).toEqual({ first: 74, last: 75 });
    expect(rangeOfArgument("74–75")).toEqual({ first: 74, last: 75 });
    expect(rangeOfArgument("infer")).toBeNull();
    expect(rangeOfArgument(null)).toBeNull();
  });
});
