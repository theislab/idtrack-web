// The batch's rules read from its answer: a name its database calls otherwise at the target, the line under the
// answer and the range IDTrack's dating gave the list, every note code of the table defined, and the sentence for a
// methods section written from the run.
import { describe, expect, it } from "vitest";
import type { Candidate, ConversionResult, ListDate } from "../src/api/types";
import { bandWords, countsOf, foundAnywhere, fromListWords, listLineMode, sentenceLine } from "../src/lib/batchDating";
import { settingPieces, type SettingFacts } from "../src/lib/settingWords";
import { NO_DATES } from "../src/lib/releaseDates";
import { batchProvenance, methodsSentence } from "../src/lib/batchExport";
import { batchRows, readingOf, renamedRows } from "../src/lib/batchTable";
import { readVocabulary } from "../src/lib/vocabulary";
import { description, fixture, vocabularyResponse } from "./fixtures";

/** The settings line as plain text, as the pages draw its pieces (one piece after another, " · " between). */
const plainSetting = (facts: SettingFacts, brief = false) =>
  settingPieces(facts, brief)
    .map((piece) => piece.map((p) => p.text).join(""))
    .join(" · ");

const vocabulary = readVocabulary(vocabularyResponse());
const all = (JSON.parse(fixture("sus_scrofa", "batch_json").raw) as { results: ConversionResult[] }).results;
const base = all.find((r) => r.candidates.length > 0);
if (!base) throw new Error("the fixture holds a result with a candidate");
const first = base.candidates[0];
if (!first) throw new Error("the fixture holds a candidate");

const candidate = (over: Partial<Candidate>): Candidate => ({ ...first, ...over });
const result = (over: Partial<ConversionResult>): ConversionResult => ({ ...base, ...over });

describe("a name its database calls otherwise at the target", () => {
  const rows = batchRows(
    [
      result({
        query_id: "SEPT9",
        graph_id: "SEPT9",
        status: "converted",
        from_databases: ["HGNC Symbol"],
        no_target: false,
        candidates: [candidate({ gene: "G1", target: "G1", best: true })],
      }),
      result({
        query_id: "TP53",
        graph_id: "TP53",
        status: "converted",
        from_databases: ["HGNC Symbol"],
        no_target: false,
        candidates: [candidate({ gene: "G2", target: "G2", best: true })],
      }),
      result({
        query_id: "ENSG1",
        graph_id: "ENSG1.1",
        status: "converted",
        from_databases: [],
        no_target: false,
        candidates: [candidate({ gene: "G3", target: "G3", best: true })],
      }),
    ],
    vocabulary,
  );
  const names = new Map<string, string[] | null>([
    ["G1", ["SEPTIN9"]],
    ["G2", ["TP53"]],
    ["G3", ["X"]],
  ]);
  it("counts a name read in the database whose answer the database names otherwise, nothing else", () => {
    expect(renamedRows(rows, "HGNC Symbol", names)).toEqual([{ index: 0, read: "SEPT9", now: ["SEPTIN9"] }]);
  });
  it("reads the names from the answers where the batch answered in that database", () => {
    expect(renamedRows(rows, "HGNC Symbol", null).map((r) => r.read)).toEqual(["SEPT9", "TP53"]);
  });
});

describe("the list's dating, as the page reads it", () => {
  const dating: ListDate = {
    range: { first: 74, last: 75 },
    assembly: "GRCh37",
    datable: true,
    years: null,
    rests_on: "gene ids and symbols",
    found: 38,
    distinct: 40,
    margin: 4,
    next_best: 73,
    by_kind: {
      "gene ids": {
        mode: "release",
        band: [74, 75],
        margin: 4,
        counts: [
          [74, 30],
          [75, 30],
          [73, 26],
        ],
        identifiers: 30,
        not_found: 0,
      },
      symbols: { mode: "release", band: [70, 75], margin: null, counts: [[74, 8]], identifiers: 8, not_found: 2 },
    },
    changes_if_read_today: null,
    differ_within_range: null,
    sentence: "written at Ensembl 74 to 75",
  };
  it("counts the identifiers found under every kind, and reads a kind's counts by release", () => {
    expect(foundAnywhere(dating)).toBe(38);
    const kind = dating.by_kind["gene ids"];
    if (!kind) throw new Error("a kind of the dating");
    expect(countsOf(kind).get(73)).toBe(26);
  });
  it("writes a band as runs of releases, and IDTrack's sentence as a line", () => {
    expect(bandWords([66, 67, 68])).toBe("66–68");
    expect(bandWords([48, 49, 50, 76])).toBe("48–50, 76");
    expect(sentenceLine("written at Ensembl 74 to 75")).toBe("Written at Ensembl 74 to 75.");
    expect(sentenceLine("Written at Ensembl 74.")).toBe("Written at Ensembl 74.");
  });
  it("says a range taken from the dating, never as given", () => {
    const dated = {
      range: { first: 64, last: 67 },
      sentence: "",
      datable: true,
      found: 38,
      distinct: 40,
      request_id: "r",
    };
    expect(fromListWords(dated)).toBe("the range IDTrack's dating of the list gave it, 64–67");
    const row = {
      read: "written" as const,
      result: {
        graph_id: "X",
        read_at: { first: 64, last: 67 },
        read_at_given: { first: 64, last: 67 },
        read_at_fallback: false,
      },
    } as never;
    expect(readingOf(row, dated.range).release).toBe("at 64–67, from the list");
    expect(readingOf(row, null).release).toBe("at 64–67, as given");
  });
  it("holds the line under the answer for the reading, a list mostly from another graph, or the dating", () => {
    const request = (ids: string[], from: number | string | null) => ({
      identifiers: ids,
      from_release: from,
      to_release: null,
      to_database: null,
      from_database: null,
      explain: true,
      inference: true,
      read_copies: true,
    });
    const result = (status: string) => ({ status }) as never;
    const ten = Array.from({ length: 10 }, (_, i) => `G${String(i)}`);
    const dated = {
      range: { first: 74, last: 75 },
      sentence: "",
      datable: true,
      found: 10,
      distinct: 10,
      request_id: null,
    };
    const source = { separator: null, header: null, column: 0, rows: [], dated };
    expect(
      listLineMode(
        request(ten, "74-75"),
        ten.map(() => result("converted")),
        source,
      ),
    ).toBe("trace");
    // A range other than the dated one is a range given, not the list's.
    expect(
      listLineMode(
        request(ten, "73-75"),
        ten.map(() => result("converted")),
        source,
      ),
    ).toBe(null);
    expect(
      listLineMode(
        request(ten, null),
        ten.map((_, i) => result(i < 5 ? "not_found" : "converted")),
        null,
      ),
    ).toBe("elsewhere");
    expect(
      listLineMode(
        request(ten, null),
        ten.map(() => result("converted")),
        null,
      ),
    ).toBe("dating");
    expect(
      listLineMode(
        request(ten.slice(0, 9), null),
        ten.slice(0, 9).map(() => result("converted")),
        null,
      ),
    ).toBe(null);
  });
});

describe("the settings in one line", () => {
  it("says every setting in force, the defaults too, in one wording for one identifier and a list", () => {
    const facts = {
      from: "",
      to: "",
      snapshot: 115,
      releases: Array.from({ length: 68 }, (_, i) => 48 + i),
      dates: NO_DATES,
      finalDatabase: null,
      fromDatabase: null,
      allowBridges: true,
      many: true,
    };
    expect(plainSetting(facts)).toBe(
      "each from its own release to 115 · Ensembl gene · read in any database · bridges allowed",
    );
    expect(plainSetting({ ...facts, many: false, from: "67", allowBridges: false, paths: "none" })).toBe(
      "from 67 to 115 · Ensembl gene · read in any database · no bridges · no path",
    );
  });
});

describe("the files of a batch", () => {
  it("define every note code they can write", () => {
    // The codes of notes are IDTrack's; the api's vocabulary says each in words, with its tone.
    const read = readVocabulary(vocabularyResponse());
    expect(read.notes.size).toBeGreaterThan(0);
    for (const [code, term] of read.notes) {
      expect(term.meaning?.length ?? 0, code).toBeGreaterThan(20);
      expect(["warning", "fact"], code).toContain(read.noteFacts.get(code)?.tone);
    }
  });
  it("give a sentence for a methods section written from the run", () => {
    const request = {
      identifiers: ["A", "B", "C"],
      from_release: 67 as number | string,
      to_release: null,
      to_database: null,
      from_database: null,
      explain: true,
      inference: true,
      read_copies: true,
    };
    const provenance = batchProvenance({
      description: description("homo_sapiens"),
      version: { api_version: "0.1.2", idtrack_version: "0.1.2", idtrack_commit: "x" } as never,
      request,
      requestId: "r",
      serverTiming: null,
      answeredAt: "2026-11-27T10:00:00.000Z",
      count: 3,
      source: null,
      resolvedTo: 115,
    });
    const sentence = methodsSentence({
      provenance,
      organismName: "Homo sapiens",
      counts: [
        ["converted", 2],
        ["unresolved", 1],
      ],
      statusWords: (status, n) => `${status} ${String(n)}`,
      databaseWords: "as Ensembl genes",
    });
    expect(sentence).toContain("3 gene identifiers of Homo sapiens were converted from Ensembl release 67 to");
    expect(sentence).toContain("Ensembl release 115");
    expect(sentence).toContain("IDTrack 0.1.2");
    // The server's API named as an answer's methods sentence names it.
    expect(sentence).toContain("(API 0.1.2;");
    expect(sentence).not.toMatch(/\bapi\b/);
    expect(sentence).toContain("on 2026-11-27");
    expect(sentence).toContain("converted 2, unresolved 1.");
    expect(sentence).toContain("IDTrack's inferences read beside Ensembl's record");
    // Read at the range the list's dating gave it, and asked in parts: both said.
    const dated = {
      range: { first: 64, last: 67 },
      sentence: "",
      datable: true,
      found: 3,
      distinct: 3,
      request_id: "s",
    };
    const parts = [
      { identifiers: 2, requestId: "p1", serverTiming: null, graphDigest: "d", answeredAt: "t" },
      { identifiers: 1, requestId: "p2", serverTiming: null, graphDigest: "d", answeredAt: "t" },
    ];
    const made = batchProvenance({
      description: description("homo_sapiens"),
      version: null,
      request: { ...request, from_release: "64-67", inference: false },
      requestId: null,
      serverTiming: null,
      answeredAt: "2026-11-27T10:00:00.000Z",
      count: 3,
      source: { separator: null, header: null, column: 0, rows: [], dated },
      resolvedTo: 115,
      parts,
    });
    expect(made.answer.parts?.map((p) => p.request_id)).toEqual(["p1", "p2"]);
    const inParts = methodsSentence({
      provenance: made,
      organismName: "Homo sapiens",
      counts: [["converted", 3]],
      statusWords: (status, n) => `${status} ${String(n)}`,
      databaseWords: "as Ensembl genes",
    });
    expect(inParts).toContain("from Ensembl releases 64 to 67 (the range IDTrack's dating of the list gave it, 64–67)");
    expect(inParts).toContain("through its web server in 2 requests");
    expect(inParts).toContain("Ensembl's record alone");
    // For a paper's methods each release is written with its month from the API's table (GET /releases); a release
    // the table does not date is its number alone.
    const dates = new Map([
      [64, { release: 64, year: 2011, month: 9, sources: [] }],
      [67, { release: 67, year: 2012, month: 5, sources: [] }],
      [115, { release: 115, year: 2025, month: 9, sources: [] }],
    ]);
    const withDates = methodsSentence({
      provenance: made,
      organismName: "Homo sapiens",
      counts: [["converted", 3]],
      statusWords: (status, n) => `${status} ${String(n)}`,
      databaseWords: "as Ensembl genes",
      dates,
    });
    expect(withDates).toContain(
      "from Ensembl releases 64 (September 2011) to 67 (May 2012; the range IDTrack's dating of the list gave it, 64–67) to Ensembl release 115 (September 2025)",
    );
    const undated = methodsSentence({
      provenance: made,
      organismName: "Homo sapiens",
      counts: [["converted", 3]],
      statusWords: (status, n) => `${status} ${String(n)}`,
      databaseWords: "as Ensembl genes",
      dates: new Map([[115, { release: 115, year: 2025, month: 9, sources: [] }]]),
    });
    expect(undated).toContain("from Ensembl releases 64 to 67 (the range IDTrack's dating");
  });
});
