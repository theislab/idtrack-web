// What the page of two lists says of a join, on recorded answers: the sentence, the ways compared, and the file of pairs.
// Its plate has its own tests (joinBridge.test.ts).
import { describe, expect, it } from "vitest";
import type { JoinRow, VersionResponse } from "../src/api/types";
import { groupedInteger } from "../src/lib/numbers";
import { listReading } from "../src/lib/join/dates";
import { PAIR_COLUMNS, pairsTsv } from "../src/lib/join/merge";
import type { OwnList } from "../src/lib/join/own";
import { joinAuthorsPart, joinMethodsText } from "../src/lib/join/methods";
import { rowsOf, type JoinPairs, type Side } from "../src/lib/join/pairs";
import { classTitle, totalOf, wayLines } from "../src/lib/join/report";
import { aloneWords, manyPairsWords, pairWords, resultWords, tiedWords, sizeWords } from "../src/lib/join/words";
import { titleOf } from "../src/lib/vocabulary";
import { oneGene, pairsOf, repeated, REPORTS, vocabulary } from "./joinReports";

const to = 116;
const names = pairsOf("names");
const mixed = pairsOf("mixed");

/** The lists as they were typed: a name a line. */
function ownIn({ features }: JoinPairs): Record<Side, OwnList> {
  const of = (side: Side): OwnList => {
    const cells: string[] = [];
    for (const { rows, query } of features[side]) for (const row of rows) cells[row] = query;
    return { name: null, title: null, lines: cells.map((_, i) => i + 1), cells, columns: [], decimals: "." };
  };
  return { a: of("a"), b: of("b") };
}

describe("the sentence", () => {
  const head = (joined: JoinPairs) => resultWords(joined).head;
  it("says the genes both lists hold and how many an exact join finds", () => {
    expect(resultWords(names)).toEqual({
      head: "20 genes are in both lists. A\u00a0join by name finds 5.",
      wrong: "It also joins two different genes that share the name NAA38.",
    });
    expect(head(pairsOf("nothing_shared"))).toBe("No gene is in both lists.");
    expect(head(pairsOf("ids_and_names"))).toBe(
      "2 genes are in both lists. One list gives names and the other gene IDs, which a plain join cannot compare.",
    );
  });
  it("says where an exact join finds them all, or none", () => {
    const with_ = (both: number, exact: number): JoinPairs => ({
      ...names,
      pairs: [],
      genes: { both, exact, open: 0, tied: 0, copied: 0 },
    });
    expect(head(with_(1, 1))).toBe("1 gene is in both lists. A\u00a0join by name finds it too.");
    expect(head(with_(2, 2))).toBe("2 genes are in both lists. A\u00a0join by name finds both too.");
    expect(head(with_(7, 7))).toBe("7 genes are in both lists. A\u00a0join by name finds them all too.");
    expect(head(with_(7, 0))).toBe("7 genes are in both lists. A\u00a0join by name finds none of them.");
    expect(resultWords(with_(7, 7)).wrong).toBeNull();
  });
  it("leaves out the genes of two ties that meet, and says how many pairs these are", () => {
    // The one name of many genes in both lists, as `Y_RNA` is in every table of a whole genome.
    const tie = { ...REPORTS.names.table[0], gene: "ENSG_1.1;ENSG_2.1;ENSG_3.1", status: "tie" } as JoinRow;
    const row = (side: Side, position: number, more: Partial<JoinRow>) => ({ ...tie, side, position, ...more });
    const report = {
      ...REPORTS.names,
      table: [row("a", 0, { query: "Y_RNA" }), row("b", 0, { query: "Y_RNA" })],
    };
    expect(pairsOf("names", report).genes).toMatchObject({ both: 0, exact: 0, open: 1 });
    expect(tiedWords(pairsOf("names", report))).toBe(
      "1 more pair is a tie in both lists, so nothing shows which gene is meant.",
    );
    // A row that leads to one of them alone settles it.
    const settled = {
      ...report,
      table: [...report.table, row("b", 1, { query: "X", gene: "ENSG_2.1", status: "converted" })],
    };
    expect(pairsOf("names", settled).genes).toMatchObject({ both: 1, open: 0 });
    expect(tiedWords(names)).toBeNull();
  });
  it("names no more than three names that are two genes", () => {
    const [apart] = names.pairs.filter((p) => p.meeting === "apart");
    if (!apart) throw new Error("no such pair");
    const many = (n: number): JoinPairs => ({
      ...names,
      pairs: Array.from({ length: n }, (_, i) => ({ ...apart, a: { ...apart.a, query: `N${String(i)}` } })),
    });
    expect(resultWords(many(2)).wrong).toBe(
      "It also joins two different genes under each of 2 shared names: N0 and N1.",
    );
    expect(resultWords(many(4)).wrong).toBe("It also joins two different genes under each of 4 shared names.");
    // Where both lists hold no gene, there is nothing it finds beside.
    expect(resultWords({ ...many(1), genes: { both: 0, exact: 0, open: 0, tied: 0, copied: 0 } }).wrong).toBe(
      "A\u00a0join by name joins two different genes that share the name N0.",
    );
  });
});

describe("equal names that nothing shows to be one gene", () => {
  const [apart] = names.pairs.filter((p) => p.meeting === "apart");
  if (!apart) throw new Error("no such pair");
  const open = { ...apart, meeting: "unsettled" as const };

  it("are counted as open, beside those that are two genes", () => {
    expect(resultWords({ ...names, pairs: [open] }).wrong).toBe(
      "Of 1 pair with an equal name, nothing shows whether it is one gene or two.",
    );
    expect(resultWords({ ...names, pairs: [apart, open, open] }).wrong).toBe(
      "It also joins two different genes that share the name NAA38. Of 2 other pairs with an equal name, nothing shows whether each is one gene or two.",
    );
  });
  it("are said with the gene each leads to, or with the one that leads to none", () => {
    expect(pairWords(open, null, to)).toMatch(
      /^NAA38 leads to ENSG\d+ \(LSM8\) in list A and to ENSG\d+ \(NAA38\) in list B\. .* does not show that they are two genes\.$/,
    );
    const none = { ...open, b: { ...open.b, genes: [], symbol: "" } };
    expect(pairWords(none, null, to)).toContain("finds no gene for NAA38 in list B");
  });
});

describe("the ways of joining", () => {
  it("are those that apply, each with every row of each list", () => {
    expect(wayLines(REPORTS.names.summary, vocabulary).map((w) => w.code)).toEqual([
      "by_symbol",
      "release_aware",
      "history",
    ]);
    expect(wayLines(REPORTS.ids_and_names.summary, vocabulary).map((w) => w.code)).not.toContain("by_symbol");
    for (const { summary } of Object.values(REPORTS))
      for (const way of wayLines(summary, vocabulary)) {
        expect(way.title).toBe(titleOf(vocabulary, "joinMethods", way.code));
        expect(way.words).not.toBe("");
        for (const side of ["a", "b"] as const)
          expect(totalOf(way.sides[side].rows)).toBe(summary.sides[side]?.features);
      }
  });
  it("give the counts of a list that has them, and none of one that has not", () => {
    for (const way of wayLines(REPORTS.mixed.summary, vocabulary)) {
      expect(way.sides.a.counts).not.toBeNull();
      expect(way.sides.b.counts).toBeNull();
    }
  });
});

describe("what is in one list alone", () => {
  it("says why", () => {
    const words = new Map(mixed.alone.a.map((f) => [f.status, aloneWords(f, to)]));
    expect(words.get("unresolved")).toBe("No gene at release 116");
    expect(words.get("not_found")).toBe("Not found");
    expect(words.get("converted")).toBe("Not in list B");
  });
});

describe("the file of pairs", () => {
  const table = (text: string) =>
    text
      .replace(/\n$/, "")
      .split("\n")
      .map((line) => line.split("\t"));
  it("has one key for both rows of a pair, never two genes under one name", () => {
    const [header, ...rows] = table(pairsTsv(names, ownIn(names)));
    expect(header).toEqual([...PAIR_COLUMNS]);
    expect(rows).toHaveLength(20);
    const naa38 = rows.filter((r) => r[2] === "NAA38" || r[3] === "NAA38");
    expect(naa38.map((r) => [r[2], r[3]])).toEqual([
      ["LSMD1", "NAA38"],
      ["NAA38", "LSM8"],
    ]);
    for (const row of rows) expect(row).toHaveLength(PAIR_COLUMNS.length);
  });
  it("keeps every row of both lists, those without a partner after the pairs", () => {
    const rows = table(pairsTsv(mixed, ownIn(mixed))).slice(1);
    for (const [side, column] of [
      ["a", 4],
      ["b", 5],
    ] as const)
      expect(new Set(rows.flatMap((r) => r[column]?.split(";") ?? []).filter(Boolean)).size).toBe(
        rowsOf(mixed.features[side]),
      );
  });
});

describe("the report", () => {
  it("is read where the api read it, with its dating where it dated the list", () => {
    expect(listReading(REPORTS.dated.summary, "a").range).toEqual({ first: 56, last: 66 });
    expect(listReading(REPORTS.dated.summary, "a").dating).toMatch(/^written at Ensembl 56 /);
    expect(listReading(REPORTS.settings.summary, "a")).toEqual({ range: { first: 56, last: 60 }, dating: null });
    expect(listReading(REPORTS.settings.summary, "b")).toEqual({ range: null, dating: null });
  });
  it("titles every class by the vocabulary", () => {
    for (const code of Object.keys(REPORTS.names.summary.classes["a"] ?? {}))
      expect(classTitle(vocabulary, code)).toBe(vocabulary.reportClasses.get("join")?.get(code)?.title);
  });
});

describe("the sentence for a methods section", () => {
  const made = {
    organism: "homo_sapiens",
    read: {
      a: { range: { first: 75, last: 75 }, dated: true },
      b: { range: { first: 98, last: 99 }, dated: false },
    },
    to: 116,
    version: { idtrack_version: "0.2.0" } as VersionResponse,
    dates: new Map(),
    site: "https://example.org",
    digest: "0c48a186f46a55",
    unpaired: 0,
    at: "2026-12-23T09:00:00Z",
  };
  it("says what was joined, by what, the genes and pairs that came of it, and where each list led", () => {
    expect(joinMethodsText(names, made)).toBe(
      "With IDTrack 0.2.0 [ref], we converted two lists of Homo sapiens to Ensembl release 116 and joined them by gene: 20 genes are in both lists, and 15 of 20 pairs of identifiers were found only through identifier history. List A has 20 gene names, read at Ensembl release 75, the date found from the list itself; each led to one gene. List B has 20 gene names, read at Ensembl releases 98 to 99; each led to one gene (https://example.org; graph 0c48a186f46a; 23 December 2026).",
    );
    expect(joinAuthorsPart(names)).toBeNull();
    expect(joinAuthorsPart(mixed)).toBe("Say what you did with the ties.");
  });
  it("says of a list without a release by which rule it was read, and of lists that share nothing that they do", () => {
    const fits = { first: 54, last: 60 };
    const read = { a: { range: null, dated: false }, b: { range: null, dated: true, fits } };
    const said = joinMethodsText(pairsOf("nothing_shared"), { ...made, read });
    expect(said).toMatch(/List A has .*, read at release 116 or at the last one that had them; /);
    expect(said).toMatch(
      /List B has .*, which fit Ensembl releases 54 to 60 and were read at release 116 or at the last one that had them; /,
    );
    expect(said).toMatch(/: no gene is in both lists\. List A/);
  });
  it("says where the gene of some on the reference sequence could not be asked", () => {
    expect(joinMethodsText(names, { ...made, unpaired: 2 })).toMatch(
      /of 2 identifiers could not be asked, so a gene can/,
    );
  });
});

describe("lists whose pairs multiply", () => {
  it("saves an identifier once however often it is repeated, and says its rows", () => {
    const joined = pairsOf("names", repeated(REPORTS.names, { a: 50, b: 50 }));
    expect(sizeWords(joined.features.a)).toBe(`${groupedInteger(1000)} rows of 20 names`);
    expect(sizeWords(names.features.a)).toBe("20 names");
    expect(manyPairsWords(joined)).toBeNull();
    const [, first] = pairsTsv(joined, ownIn(joined)).split("\n");
    expect(first?.split("\t")[4]?.split(";")).toHaveLength(50);
    expect(pairsTsv(joined, ownIn(joined)).split("\n")).toHaveLength(pairsTsv(names, ownIn(names)).split("\n").length);
  });

  it("counts the identifiers of one gene as pairs, and saves every one", () => {
    const joined = pairsOf("names", oneGene(REPORTS.names, 300));
    expect(joined.pairs).toHaveLength(90_000);
    expect(joined.genes.exact).toBe(0);
    expect(manyPairsWords(joined)).toContain(`${groupedInteger(90_000)} pairs`);
    expect(pairsTsv(joined, ownIn(joined)).split("\n")).toHaveLength(90_002);
  });
});
