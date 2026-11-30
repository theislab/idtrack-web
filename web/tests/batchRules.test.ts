// The batch's rules read from its answer: a name its database calls otherwise at the target, a gene put before another
// gene by Ensembl's score alone, the release a list comes from, every evidence code of the table defined, and the
// sentence for a methods section written from the run.
import { describe, expect, it } from "vitest";
import type { Candidate, ConversionResult } from "../src/api/types";
import {
  notCountedWords,
  assembliesOver,
  bandWords,
  everyReleaseEqual,
  fromListWords,
  listLineMode,
  maximaOf,
  readInference,
  readingOf,
} from "../src/lib/batchInference";
import { settingPieces, type SettingFacts } from "../src/lib/settingWords";
import { NO_DATES } from "../src/lib/releaseDates";
import { batchProvenance, methodsSentence } from "../src/lib/batchExport";
import { batchRows, decidedByScoreAmongGenes, renamedRows } from "../src/lib/batchTable";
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

describe("a gene put before another gene by Ensembl's score alone", () => {
  const scored = (runnerGene: string) =>
    batchRows(
      [
        result({
          status: "converted",
          decided_by: "score",
          no_target: false,
          candidates: [
            candidate({ gene: "A", target: "A", best: true, score: 0.92713 }),
            candidate({ gene: runnerGene, target: runnerGene, best: false, score: 0.921403 }),
          ],
        }),
      ],
      vocabulary,
    )[0];
  it("is a converted answer decided by score whose runner-up is another gene", () => {
    const other = scored("B");
    const same = scored("A");
    expect(other && decidedByScoreAmongGenes(other)).toBe(true);
    expect(same && decidedByScoreAmongGenes(same)).toBe(false);
  });
});

describe("the release a list comes from", () => {
  it("reads the band, the margin and the counts of mode release, and nothing of another mode", () => {
    const answer = {
      organism: "homo_sapiens",
      inference: {
        mode: "release",
        band: [67, 66, 68],
        margin: 6,
        counts: [
          [67, 40],
          [66, 37],
          [68, 36],
          [70, 31],
        ],
        identifiers: 40,
        not_found: 0,
      },
    } as never;
    const read = readInference(answer);
    expect(read?.band[0]).toBe(67);
    expect(read?.counts.get(70)).toBe(31);
    expect(bandWords(read?.band ?? [])).toBe("66–68");
    expect(bandWords([48, 49, 50, 76])).toBe("48–50, 76");
    expect(readInference({ organism: "x", inference: { mode: "assembly_release", band: [[37, 67]] } } as never)).toBe(
      null,
    );
  });
});

describe("a release singled out only where the counts single it out", () => {
  const of = (counts: [number, number][], band: number[], margin: number | null) => {
    const read = readInference({
      organism: "homo_sapiens",
      inference: { mode: "release", band, margin, counts, identifiers: 12, not_found: 0 },
    } as never);
    if (!read) throw new Error("not an inference of mode release");
    return read;
  };
  it("names the one release that finds the most and fills it in where the margin dates the list", () => {
    const one = of(
      [
        [67, 12],
        [66, 10],
        [80, 4],
      ],
      [67, 66],
      8,
    );
    expect(maximaOf(one)).toEqual([67]);
    expect(readingOf(one)).toEqual({ release: 67, tied: false });
  });
  it("says a tie at the most as a run and offers its first release, never filled in by itself", () => {
    // The documentation's 'old' list: releases 50 to 74 and 76 to 78 each find all 12.
    const counts: [number, number][] = [];
    for (let r = 48; r <= 115; r++)
      counts.push([r, (r >= 50 && r <= 74) || (r >= 76 && r <= 78) ? 12 : r < 88 ? 9 : 7]);
    const tie = of(
      counts,
      Array.from({ length: 40 }, (_, i) => 48 + i),
      5,
    );
    expect(bandWords(maximaOf(tie))).toBe("50–74, 76–78");
    expect(readingOf(tie)).toEqual({ release: 50, tied: true });
  });
  it("offers no release where the margin is null, and knows a list every release finds alike", () => {
    const releases = [48, 49, 50];
    const flat = of(
      [
        [48, 300],
        [49, 300],
        [50, 300],
      ],
      releases,
      null,
    );
    expect(readingOf(flat)).toBe(null);
    expect(everyReleaseEqual(flat, releases)).toBe(true);
    expect(
      everyReleaseEqual(
        of(
          [
            [48, 300],
            [49, 299],
            [50, 300],
          ],
          releases,
          null,
        ),
        releases,
      ),
    ).toBe(false);
  });
  it("names the assemblies a band lies on", () => {
    const run = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
    const assemblies = [
      { assembly: 38, name: "GRCh38", serves: run(76, 115) },
      { assembly: 36, name: "NCBI36", serves: run(48, 54) },
      { assembly: 37, name: "GRCh37", serves: run(55, 75) },
    ];
    expect(assembliesOver(run(48, 87), assemblies)).toBe("NCBI36 to GRCh38");
    expect(assembliesOver([77], assemblies)).toBe("GRCh38");
  });
  it("says a release inferred from the list, never as given", () => {
    const inferred = { release: 67, band: [64, 65, 66, 67], margin: 5, identifiers: 38, not_found: 2, request_id: "r" };
    expect(fromListWords(inferred)).toBe(
      "inferred from the list by IDTrack's source inference; releases 64–67 cannot be told apart",
    );
  });
  it("holds the line under the answer for the reading, a list mostly from another graph, or a list's inference", () => {
    const request = (ids: string[], from: number | null) => ({
      identifiers: ids,
      from_release: from,
      to_release: null,
      final_database: null,
      from_database: null,
      explain: true,
      allow_bridges: true,
      read_copies: true,
    });
    const result = (status: string) => ({ status }) as never;
    const ten = Array.from({ length: 10 }, (_, i) => `G${String(i)}`);
    const inferred = { release: 67, band: [67], margin: 3, identifiers: 10, not_found: 0, request_id: null };
    const source = { separator: null, header: null, column: 0, rows: [], inferred };
    expect(
      listLineMode(
        request(ten, 67),
        ten.map(() => result("converted")),
        source,
      ),
    ).toBe("trace");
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
    ).toBe("inference");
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
  it("define every evidence code they can write", () => {
    // The evidence codes are the api's cautions; the api's vocabulary says each in words.
    for (const [kind, term] of readVocabulary(vocabularyResponse()).cautions)
      expect(term.meaning.length, kind).toBeGreaterThan(20);
  });
  it("give a sentence for a methods section written from the run", () => {
    const request = {
      identifiers: ["A", "B", "C"],
      from_release: 67,
      to_release: null,
      final_database: null,
      from_database: null,
      explain: true,
      allow_bridges: true,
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
        ["no_conversion", 1],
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
    expect(sentence).toContain("converted 2, no_conversion 1.");
    // Read at the release the list's source inference gave it, and asked in parts: both said.
    const inferred = { release: 67, band: [64, 65, 66, 67], margin: 5, identifiers: 3, not_found: 0, request_id: "s" };
    const parts = [
      { identifiers: 2, requestId: "p1", serverTiming: null, graphDigest: "d", answeredAt: "t" },
      { identifiers: 1, requestId: "p2", serverTiming: null, graphDigest: "d", answeredAt: "t" },
    ];
    const made = batchProvenance({
      description: description("homo_sapiens"),
      version: null,
      request,
      requestId: null,
      serverTiming: null,
      answeredAt: "2026-11-27T10:00:00.000Z",
      count: 3,
      source: { separator: null, header: null, column: 0, rows: [], inferred },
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
    expect(inParts).toContain(
      "from Ensembl release 67 (inferred from the list by IDTrack's source inference; releases 64–67 cannot be told apart)",
    );
    expect(inParts).toContain("through its web server in 2 requests");
    // For a paper's methods each release is written with its month from the API's table (GET /releases); a release
    // the table does not date is its number alone.
    const dates = new Map([
      [67, { release: 67, year: 2012, month: 5, sources: [] }],
      [115, { release: 115, year: 2025, month: 9, sources: [] }],
    ]);
    const dated = methodsSentence({
      provenance: made,
      organismName: "Homo sapiens",
      counts: [["converted", 3]],
      statusWords: (status, n) => `${status} ${String(n)}`,
      databaseWords: "as Ensembl genes",
      dates,
    });
    expect(dated).toContain(
      "from Ensembl release 67 (May 2012; inferred from the list by IDTrack's source inference; releases 64–67 cannot be told apart) to Ensembl release 115 (September 2025)",
    );
    const undated = methodsSentence({
      provenance: made,
      organismName: "Homo sapiens",
      counts: [["converted", 3]],
      statusWords: (status, n) => `${status} ${String(n)}`,
      databaseWords: "as Ensembl genes",
      dates: new Map([[115, { release: 115, year: 2025, month: 9, sources: [] }]]),
    });
    expect(undated).toContain("from Ensembl release 67 (inferred from the list");
  });
});

describe("the strings a list's inference counts at no release", () => {
  it("are said in the api's meaning and named, never called not found (a synonym is converted)", () => {
    const read = readInference({
      organism: "homo_sapiens",
      inference: { mode: "release", band: [115], margin: null, counts: [[115, 2]], identifiers: 2, not_found: 2 },
      not_counted: ["p53", "zzzz_nothing"],
    } as never);
    if (!read) throw new Error("not an inference of mode release");
    const words = notCountedWords(read);
    expect(words).toBe(
      "2 of the list's 4 distinct strings count at no release (not in the graph, or only a synonym): p53, zzzz_nothing.",
    );
    expect(words).not.toMatch(/not found/);
    expect(notCountedWords({ ...read, notFound: 1, identifiers: 3, notCounted: ["a"] })).toMatch(
      /^1 of the list's 4 distinct strings counts at no release/,
    );
    expect(notCountedWords({ ...read, notFound: 5, notCounted: ["a", "b", "c", "d", "e"] })).toMatch(
      /: a, b, c and 2 more\.$/,
    );
    expect(notCountedWords({ ...read, notFound: 0, notCounted: [] })).toBe("");
  });
});
