// What became of the names of a list: the kinds, the rows to look at, a gene chosen in a tie and where it is written,
// the files and the copies, and the address that holds a list.
import { describe, expect, it } from "vitest";
import type { ConversionResult, GraphDescription } from "../src/api/types";
import { safeText } from "../src/lib/list/cells";
import {
  answersJson,
  answersText,
  authorsPart,
  columnText,
  fileName,
  lookupText,
  methodsText,
  recordOf,
} from "../src/lib/list/export";
import {
  answeredOf,
  AT_DATE,
  choicesOf,
  countsOf,
  datesOf,
  genesOf,
  idsThere,
  inView,
  KINDS,
  ofTodayIn,
  standingOf,
  weightOf,
  isToDecide,
  type Answered,
} from "../src/lib/list/outcome";
import { geneSetOf, geneSetWords } from "../src/lib/list/geneSet";
import { ownText } from "../src/lib/list/ownTable";
import { copyGroups } from "../src/lib/list/parts";
import { shownIds, type ListRun } from "../src/lib/list/run";
import { askOf, settingOfRun } from "../src/lib/list/ask";
import { INFER } from "../src/lib/convertParameters";
import type { ListDate } from "../src/lib/list/date";
import { sourceOfNames } from "../src/lib/list/ofNames";
import { readList } from "../src/lib/list/read";
import { BY_ITS_DATE } from "../src/lib/list/setting";
import { holdsList, packList, unpackList } from "../src/lib/list/share";
import { sharedRows, sharersOf } from "../src/lib/list/shared";
import { addedWords, atDateWords, happened, idsWords, ledeOf, nowOf, titleOf } from "../src/lib/list/words";
import { conversions } from "./fixtures";
import { bearer, certainty, gift, had, listed, listRun, result } from "./listResults";

/** A name that another gene had at other releases. */
const ONCE = result("MEG8", [["ENSG00000225746.15", "MEG8"]], {
  read_at: { first: 116, last: 116 },
  read_at_given: null,
  symbols: { "ENSG00000258399.10": "MIR493HG" },
  certainty: certainty("to_decide", ["named_longest"], { "ENSG00000258399.10": ["named_longest"] }),
  had_by: had(
    bearer("ENSG00000258399", [gift("symbol", [[65, 67]])], ["ENSG00000258399.10"]),
    bearer("ENSG00000225746", [gift("symbol", [[68, 116]])], ["ENSG00000225746.15"]),
  ),
  other_meanings: [
    {
      databases: ["HGNC Symbol"],
      releases: [65, 66, 67],
      named: ["ENSG00000258399"],
      genes: ["ENSG00000258399.10"],
    },
  ],
});

const warning = (code: string) => ({ code, tone: "warning", text: `About ${code}.`, genes: [], releases: [] }) as never;

const RESULTS = [
  result("TP53", [["ENSG00000141510.21", "TP53"]]),
  result("GNB2L1", [["ENSG00000204628.14", "RACK1"]], { notes: [warning("match_synonym")] }),
  result("CTB-1.1", [["ENSG00000200000.1", null]], { from_databases: ["Clone_based_vega_gene"] }),
  result("NBPF12", [
    ["ENSG00000268043.11", "NBPF12"],
    ["ENSG00000269713.11", "NBPF9"],
    ["ENSG00000270629.8", "NBPF14", false],
  ]),
  result("FKSG63", [], { path: listed("ENSG00000236882", 48, 87) }),
  result("RBM27", [["ENSG00000091009.10", "RBM27"]], {
    agreement: "contested",
    notes: [warning("gene_at_old_place")],
    certainty: certainty("noted"),
  }),
  result("1-Mar", [], {
    status: "not_found",
    certainty: certainty("to_decide", ["no_gene"]),
    symbols: { "ENSG00000145416.15": "MARCHF1" },
    other_readings: [
      {
        graph_id: "MARCH1",
        match: "synonym:exact",
        reason: "spreadsheet_date",
        genes: ["ENSG00000145416.15"],
        releases: [],
      },
    ],
  }),
];

const runOf = (over: Partial<ListRun> = {}, results = RESULTS): ListRun => listRun(results, over);

const row = (run: ListRun, id: string): Answered => {
  const found = run.answers.get(id);
  if (!found) throw new Error(`No answer for ${id}.`);
  return found;
};
const taken = (run: ListRun) => ({
  run,
  description: {
    organism: "homo_sapiens",
    snapshot_release: 116,
    content_digest: "abc",
  } as unknown as GraphDescription,
  version: null,
  site: "https://example.org",
  now: new Date("2026-12-23T09:00:00Z"),
});

const AT = { to: 116, last: 116, dates: new Map() };

describe("the kinds of answers", () => {
  it("tell what happened to a name", () => {
    const run = runOf();
    expect(run.list.identifiers.map((id) => row(run, id).kind)).toEqual([
      "same",
      "renamed",
      "unnamed",
      "tie",
      "lost",
      "same",
      "lost",
    ]);
    const ids = [
      result("ENSG00000141510", [["ENSG00000141510.21", "TP53"]]),
      result("ENSG00000250174.1", [["ENSG00000239523.10", "MYLK-AS1"]]),
      result("ENST00000269305", [["ENSG00000141510.21", "TP53"]]),
      result("7157", [["ENSG00000141510.21", "TP53"]], { from_databases: ["EntrezGene"] }),
      result("tp53", [["ENSG00000141510.21", "TP53"]]),
    ];
    expect(ids.map((r) => answeredOf(r).kind)).toEqual(["same", "moved", "found", "found", "same"]);
  });

  it("say what is left to decide and what is good to know, and count both apart", () => {
    const run = runOf();
    const rows = [...run.answers.values()];
    const counts = countsOf(rows, {});
    expect(counts).toMatchObject({ all: 7, one: 4, open: 0, decide: 2, know: 1, ties: 1, lost: 2, proposed: 1 });
    expect(rows.filter((r) => isToDecide(r, {})).map((r) => r.id)).toEqual(["NBPF12", "1-Mar"]);
    expect(rows.filter((r) => inView(r, "know", {})).map((r) => r.id)).toEqual(["RBM27"]);
    expect(rows.filter((r) => inView(r, "renamed", {})).map((r) => r.id)).toEqual(["GNB2L1"]);
    // A name that every object of the language has is a name like another.
    for (const id of ["toString", "constructor", "__proto__"])
      expect(happened({ ...row(run, "FKSG63"), id }, run)).toBe("no gene; its ID ended at 87");
    expect(happened(row(run, "FKSG63"), run)).toBe("no gene; its ID ended at 87");
    expect(happened(row(run, "1-Mar"), run)).toBe("a date: MARCH1?");
    expect(happened(row(run, "RBM27"), run)).toBe("evidence names another gene · 1 more warning");
    expect(happened(row(run, "TP53"), run)).toBe("");
  });

  it("take a gene the person chose, in a tie or for a date, and leave a choice that names no gene of the row", () => {
    const run = runOf();
    const chosen = { NBPF12: "ENSG00000269713.11", "1-Mar": "ENSG00000145416.15", TP53: "ENSG00000000001.1" };
    expect(choicesOf(row(run, "NBPF12"))).toHaveLength(2);
    expect(choicesOf(row(run, "1-Mar")).map((c) => c.as)).toEqual(["MARCH1"]);
    // One press takes the dates of one gene, and a date of two genes waits for a person.
    const several = { ...row(run, "1-Mar"), id: "1-Dec" };
    several.readings = [...several.readings, ...several.readings.map((g) => ({ ...g, gene: "ENSG00000173077.17" }))];
    expect(datesOf([...run.answers.values(), several])).toEqual([["1-Mar", "ENSG00000145416.15"]]);
    expect(genesOf(row(run, "NBPF12"), chosen).map((g) => g.name)).toEqual(["NBPF9"]);
    expect(genesOf(row(run, "TP53"), chosen).map((g) => g.name)).toEqual(["TP53"]);
    const counts = countsOf([...run.answers.values()], chosen);
    expect(counts).toMatchObject({ one: 6, chosen: 2, decide: 0, know: 1 });
    // A row someone chose for is counted as chosen and as no other kind, so that the parts are the whole.
    expect(counts.kinds).toMatchObject({ tie: 0, lost: 1 });
    expect(counts.chosen + KINDS.reduce((sum, kind) => sum + counts.kinds[kind], 0)).toBe(counts.all);
    const rows = [...run.answers.values()];
    expect(rows.filter((r) => inView(r, "chosen", chosen)).map((r) => r.id)).toEqual(["NBPF12", "1-Mar"]);
    expect(rows.filter((r) => inView(r, "lost", chosen)).map((r) => r.id)).toEqual(["FKSG63"]);
  });
});

describe("a name without a gene that is also a synonym", () => {
  const SEC14L2 = "ENSG00000100003.18";
  const reading = { match: "synonym:exact", releases: [], graph_id: "KIAA1658", reason: "synonym_of_another_gene" };
  const lost = result("KIAA1658", [], {
    graph_id: "KIAA1658",
    change: "retired",
    path: listed("ENSG00000268538", 60, 75),
    symbols: { [SEC14L2]: "SEC14L2" },
    certainty: certainty("to_decide", ["no_gene", "name_today"], { [SEC14L2]: ["name_today"] }),
    other_readings: [{ ...reading, genes: [SEC14L2] }],
    had_by: had(
      bearer("ENSG00000268538", [gift("symbol", [[60, 75]])], []),
      bearer("ENSG00000100003", [gift("synonym", [[60, 116]])], [SEC14L2]),
    ),
  } as unknown as Partial<ConversionResult>);
  const run = runOf({}, [lost]);

  it("says so in its row and in the files, and is still without a gene", () => {
    const only = row(run, "KIAA1658");
    expect(only.kind).toBe("lost");
    expect(nowOf(only, run)).toEqual({
      words: "no gene; its ID ended at 75",
      note: "maybe SEC14L2, which has the name at 116",
      waits: true,
    });
    expect(happened(only, run)).toBe("no gene; its ID ended at 75 · maybe SEC14L2, which has the name at 116");
    const table = JSON.parse(answersJson(taken(run))) as { rows: Record<string, unknown>[] };
    expect(table.rows[0]?.["what_to_know"]).toBe(
      "Also a name of SEC14L2. If an author wrote the name, take SEC14L2 (ENSG00000100003).",
    );
    expect(countsOf([only], {})).toMatchObject({ one: 0, decide: 1, lost: 1, proposed: 1 });
  });

  it("offers that gene as a tie offers its own", () => {
    const only = row(run, "KIAA1658");
    const [choice, ...more] = choicesOf(only);
    expect(more).toEqual([]);
    expect(choice).toMatchObject({ key: "ENSG00000100003.18", gene: { name: "SEC14L2" }, as: null });
    const chosen = { KIAA1658: "ENSG00000100003.18" };
    expect(genesOf(only, chosen)).toMatchObject([{ gene: "ENSG00000100003.18", ids: ["ENSG00000100003.18"] }]);
    expect(countsOf([only], chosen)).toMatchObject({ one: 1, chosen: 1, decide: 0 });
  });
});

describe("a list asked for another database", () => {
  /** An answer of these genes with their IDs in RefSeq, as the api sends one. */
  const inRefSeq = (
    id: string,
    genes: [string, string | null, string[]][],
    more: Parameters<typeof result>[2] = {},
  ): ConversionResult => {
    const plain = result(
      id,
      genes.map(([gene, name]) => [gene, name]),
    );
    const candidates = plain.candidates.flatMap((c, i) => (genes[i]?.[2] ?? []).map((target) => ({ ...c, target })));
    const some = candidates.length > 0;
    return {
      ...plain,
      // A gene without an ID there stands in the answer for itself, or has no candidate beside one that has.
      candidates: some ? candidates : plain.candidates,
      status: some ? (candidates.length > 1 ? "tie" : "converted") : "no_target",
      final_database: some ? "RefSeq_mRNA" : "ensembl_gene",
      answers_requested_database: some,
      symbols: Object.fromEntries(genes.map(([gene, name]) => [gene, name ?? ""])),
      ...more,
    };
  };
  const LIST = [
    inRefSeq("TIMM23", [["ENSG00000265354.6", "TIMM23", ["NM_006327"]]]),
    inRefSeq("GNB2L1", [["ENSG00000204628.14", "RACK1", ["NM_1", "NM_2", "NM_3"]]]),
    inRefSeq("MALAT1", [["ENSG00000251562.13", "MALAT1", []]]),
    inRefSeq("TCEB2P1", [["ENSG00000234152.1", "ELOBP1", []]]),
    inRefSeq("MLL2", [
      ["ENSG00000167548.19", "KMT2D", ["NM_4", "NM_5"]],
      ["ENSG00000272333.9", "KMT2B", ["NM_6"]],
    ]),
    inRefSeq("HLA-DRB4", [
      ["ENSG00000227826.10", "HLA-DRB4", ["NM_7"]],
      ["ENSG00000231021.10", "HLA-DRB4", []],
    ]),
    result("FKSG63", [], { path: listed("ENSG00000236882", 48, 87) }),
  ];
  const ask = { from: null, to: null, database: "RefSeq_mRNA", source: null, inference: true };
  const run = runOf({ ask }, LIST);
  const rows = [...run.answers.values()];

  it("counts genes, and beside them how many IDs that database has of each", () => {
    expect(rows.map((r) => [r.kind, idsThere(r, {})])).toEqual([
      ["same", "one"],
      ["renamed", "several"],
      ["same", "none"],
      ["renamed", "none"],
      ["tie", null],
      ["tie", null],
      ["lost", null],
    ]);
    const counts = countsOf(rows, {});
    expect(counts).toMatchObject({ all: 7, one: 4, ids: { one: 1, several: 1, none: 2 }, ties: 2, lost: 1, decide: 2 });
    expect(rows.filter((r) => inView(r, "none", {})).map((r) => r.id)).toEqual(["MALAT1", "TCEB2P1"]);
    expect(rows.filter((r) => inView(r, "several", {})).map((r) => r.id)).toEqual(["GNB2L1"]);
    expect([idsWords("several", "RefSeq_mRNA"), idsWords("none", "HGNC Symbol")]).toEqual([
      "with several RefSeq mRNA IDs",
      "with no HGNC symbol",
    ]);
  });

  it("says so in the title, under it, in the rows and in the sentence for a methods section", () => {
    const counts = countsOf(rows, {});
    expect(titleOf(run, counts, AT)).toBe("Today 4 of 7 names lead to one gene each; 1 has one RefSeq mRNA ID.");
    expect(ledeOf(run, counts, AT, rows)[0]).toBe(
      "Two are for you to decide: MLL2 can mean KMT2B or KMT2D, and HLA-DRB4 is a tie of 2 gene IDs of HLA-DRB4. FKSG63 has no gene today.",
    );
    expect(rows.map((r) => happened(r, run))).toEqual([
      "",
      "renamed · 3 RefSeq mRNA IDs",
      "no RefSeq mRNA ID",
      "renamed · no RefSeq mRNA ID",
      "tie of 2 genes",
      "tie of 2 gene IDs",
      "no gene; its ID ended at 87",
    ]);
    expect(rows.map((r) => nowOf(r, run))).toMatchObject([
      { gene: { name: "TIMM23" }, id: "NM_006327", held: true },
      { gene: { name: "RACK1" }, id: "3 IDs", held: false },
      { gene: { name: "MALAT1" }, id: "no ID", held: false },
      { gene: { name: "ELOBP1" }, id: "no ID", held: false },
      { words: "tie: KMT2B or KMT2D" },
      { words: "tie: 2 gene IDs of HLA-DRB4" },
      { words: "no gene; its ID ended at 87" },
    ]);
    expect(methodsText(taken(run))).toContain(
      "we converted 7 gene names of Homo sapiens to RefSeq mRNA IDs at Ensembl release 116, reading each at that release or at the last one that had it: 4 led to one gene each, 1 to several genes, 1 to several gene IDs that share a symbol and 1 to none (1 without a gene). Of the 4 with one gene, 1 has one RefSeq mRNA ID, 1 has several and 2 have none (https:",
    );
  });

  it("says of a database that has no ID of any gene of a list, and of one that has several of each", () => {
    const of = (list: Parameters<typeof runOf>[1]) => {
      const some = runOf({ ask }, list);
      return [titleOf(some, countsOf([...some.answers.values()], {}), AT), methodsText(taken(some))];
    };
    const [none, method] = of(LIST.slice(2, 4));
    expect(none).toBe("Today each of the 2 names leads to one gene; none has any RefSeq mRNA ID.");
    expect(method).toContain(": each led to one gene. Of the 2 with one gene, none has any RefSeq mRNA ID (");
    expect(of(LIST.slice(1, 3))[0]).toBe(
      "Today each of the 2 names leads to one gene; none has just one RefSeq mRNA ID.",
    );
    expect(of(LIST.slice(0, 1))[0]).toBe("Today this name leads to one gene, with one RefSeq mRNA ID.");
    expect(of(LIST.slice(2, 3))[0]).toBe("Today this name leads to one gene, which has no RefSeq mRNA ID.");
  });

  it("gives the gene in every file, and a cell without an ID where that database has none", () => {
    const table = JSON.parse(answersJson(taken(run))) as { rows: Record<string, unknown>[] };
    expect(table.rows.map((r) => [r["symbol"], r["gene"], r["target"]])).toEqual([
      ["TIMM23", "ENSG00000265354.6", "NM_006327"],
      ["RACK1", "ENSG00000204628.14", "NM_1,NM_2,NM_3"],
      ["MALAT1", "ENSG00000251562.13", ""],
      ["ELOBP1", "ENSG00000234152.1", ""],
      ["KMT2D;KMT2B", "ENSG00000167548.19;ENSG00000272333.9", "NM_4,NM_5;NM_6"],
      ["HLA-DRB4;HLA-DRB4", "ENSG00000227826.10;ENSG00000231021.10", "NM_7;"],
      ["", "", ""],
    ]);
    expect(lookupText(run, "python")).toContain('"MALAT1": None,  # MALAT1 has no ID there\n');
    expect(authorsPart(run)).toBe(
      "Say what you did with the ties, with the identifiers that gave no gene and with the genes of several RefSeq mRNA IDs or none.",
    );
  });

  it("lets a person take a gene of a tie, or one ID of a gene that has several", () => {
    const tied = row(run, "MLL2");
    expect(choicesOf(tied).map((c) => c.key)).toEqual(["ENSG00000167548.19", "ENSG00000272333.9"]);
    expect(choicesOf(row(run, "GNB2L1")).map((c) => c.key)).toEqual(["NM_1", "NM_2", "NM_3"]);
    expect(choicesOf(row(run, "MALAT1"))).toEqual([]);
    const chosen = { MLL2: "ENSG00000272333.9", GNB2L1: "NM_2", MALAT1: "NM_9" };
    expect(genesOf(tied, chosen)).toEqual([
      { gene: "ENSG00000272333.9", name: "KMT2B", official: true, ids: ["NM_6"] },
    ]);
    expect(happened(tied, { ...run, chosen })).toBe("your choice, of 2");
    expect(happened(row(run, "GNB2L1"), { ...run, chosen })).toBe("your choice, of 3");
    expect(countsOf(rows, chosen)).toMatchObject({ one: 5, chosen: 2, ids: { one: 3, several: 0, none: 2 } });
  });

  it("holds no Ensembl gene ID as an ID of that database, whatever the answer's status", () => {
    const tie = (asked: boolean) =>
      result(
        "ADORA3",
        [
          ["ENSG00000282608.3", "ADORA3"],
          ["ENSG00000121933.20", "TMIGD3"],
        ],
        { answers_requested_database: asked },
      );
    expect(answeredOf(tie(false)).best.map((g) => g.ids)).toEqual([[], []]);
    expect(answeredOf(tie(true)).best.map((g) => g.ids)).toEqual([["ENSG00000282608.3"], ["ENSG00000121933.20"]]);
  });
});

describe("what is taken away", () => {
  const chosen = { NBPF12: "ENSG00000269713.11" };

  it("a table names the answer first, and the gene chosen in a tie as the row's gene", () => {
    const text = answersText(taken(runOf({ chosen })));
    const [head, ...rows] = text
      .trimEnd()
      .split("\n")
      .filter((l) => !l.startsWith("# "));
    expect(head?.split("\t").slice(0, 10)).toEqual([
      "query",
      "symbol",
      "shown_name",
      "gene",
      "target",
      "what_happened",
      "certainty",
      "because",
      "rivals",
      "chosen",
    ]);
    expect(rows[3]).toMatch(
      /^NBPF12\tNBPF9\t\tENSG00000269713\.11\tENSG00000269713\.11\tyour choice, of 2\tto_decide\ttie\t\tyes\t\tENSG00000268043\.11;ENSG00000270629\.8\t/,
    );
    expect(rows[1]).toMatch(/^GNB2L1\tRACK1\t\tENSG00000204628\.14\tENSG00000204628\.14\trenamed\tsettled\t\t\t\t/);
  });

  it("a row names the other identifiers that lead to its gene, and no repeat of its own", () => {
    const run = runOf({}, [
      result("IL8", [["ENSG00000169429.11", "CXCL8"]]),
      result("CXCL8", [["ENSG00000169429.11", "CXCL8"]]),
      result("TP53", [["ENSG00000141510.20", "TP53"]]),
      result("BOTH", [
        ["ENSG00000141510.20", "TP53"],
        ["ENSG00000169429.11", "CXCL8"],
      ]),
    ]);
    run.list = { ...run.list, identifiers: ["IL8", "TP53", "CXCL8", "IL8", "TP53", "BOTH"] };
    const shared = (of: ListRun) =>
      (JSON.parse(answersJson(taken(of))) as { rows: { same_gene_as: string }[] }).rows.map((r) => r.same_gene_as);
    expect(shared(run)).toEqual(["CXCL8", "", "IL8", "CXCL8", "", ""]);
    // The page counts the same, and shows them together where the first of them stands.
    const all = [...run.answers.values()].map((row) => ({ name: { id: row.id }, row }));
    const ids = (chosen: ListRun["chosen"]) =>
      sharedRows(all, sharersOf(run.answers.values(), chosen)).map(({ name }) => name.id);
    expect(ids({})).toEqual(["IL8", "CXCL8"]);
    expect(ids({ BOTH: "ENSG00000141510.20" })).toEqual(["IL8", "CXCL8", "TP53", "BOTH"]);
    // The sentence and the record count different identifiers, as the page does.
    const again = taken({ ...run, different: 4 });
    expect(methodsText(again)).toMatch(
      / converted 4 different gene names of .*: 3 led to one gene each and 1 to several genes \(.*\)\.$/,
    );
    expect(recordOf(again)).toMatchObject({ identifiers: 6, different_identifiers: 4, one_gene: 3 });
    // A tie leads to one gene once that is chosen.
    expect(shared({ ...run, chosen: { BOTH: "ENSG00000169429.11" } })).toEqual([
      "CXCL8;BOTH",
      "",
      "IL8;BOTH",
      "CXCL8;BOTH",
      "",
      "IL8;CXCL8",
    ]);
  });

  it("a TSV begins with its record, and a JSON holds it", () => {
    const text = answersText(taken(runOf({ chosen })));
    const lines = text.split("\n");
    expect(lines[1]).toBe("# A list of gene identifiers converted by IDTrack's web app.");
    // Its first line says how it is read, and skips to the titles.
    const skip = Number(/skip = (\d+)/.exec(lines[0] ?? "")?.[1]);
    expect(lines[0]).toBe(
      `# To read this table: read.delim("idtrack_my_genes_ensembl116_answers.tsv", skip = ${String(skip)}) in R, pandas.read_csv("idtrack_my_genes_ensembl116_answers.tsv", sep="\\t", skiprows=${String(skip)}) in Python.`,
    );
    expect(lines[skip]).toMatch(/^query\tsymbol\t/);
    expect(lines.slice(0, skip).every((l) => l.startsWith("# "))).toBe(true);
    expect(text).toContain("# chosen by hand: NBPF12 = ENSG00000269713.11");
    expect(text).toContain("# from_release: 74-75");
    const json = JSON.parse(answersJson(taken(runOf({ chosen })))) as {
      record: { chosen: unknown };
      rows: { chosen: string }[];
    };
    expect(json.record.chosen).toEqual(chosen);
    expect(json.rows.map((r) => r.chosen)).toEqual(["", "", "", "yes", "", "", ""]);
  });

  it("the words of a file are in plain signs, and its record counts one thing once", () => {
    const run = runOf({ different: 9 });
    const text = answersText(taken(run));
    expect(text).toContain("\tevidence names another gene; 1 more warning\t");
    // eslint-disable-next-line no-control-regex -- every sign beyond ASCII is what is looked for
    expect(text).not.toMatch(/[^\u0000-\u007f]/);
    expect(text).not.toContain("# answered:");
    expect(text).toContain("# not_converted_yet: 2");
    expect(answersText(taken(runOf()))).not.toContain("not_converted_yet");
    // Its name says it too, for the table alone holds no record, and so does a lookup.
    expect(fileName(run, "csv")).toBe("idtrack_my_genes_ensembl116_partial.csv");
    expect(fileName(run, "tsv", "answers")).toBe("idtrack_my_genes_ensembl116_partial_answers.tsv");
    expect(lookupText(run, "python").split("\n")[0]).toMatch(/, the 7 of 9 answered so far$/);
  });

  it("two identifiers of one row stand on it together, their names and IDs in two columns", () => {
    const run = runOf({}, RESULTS.slice(0, 2));
    run.list.lines = { of: [2, 2], all: [2, 3] };
    expect(columnText(run, "both")).toBe("TP53;RACK1\tENSG00000141510.21;ENSG00000204628.14\n\t");
  });

  it("a lookup for R and for Python gives nothing for a tie that nobody decided", () => {
    expect(lookupText(runOf(), "r")).toContain('"NBPF12" = NA');
    expect(lookupText(runOf({ chosen }), "r")).toContain('"NBPF12" = "ENSG00000269713.11"');
    // A name without a gene says why beside it.
    expect(lookupText(runOf(), "python")).toContain('"NBPF12": None,  # tie: NBPF9 or NBPF12\n');
    expect(lookupText(runOf(), "python")).toContain('"FKSG63": None,  # no gene; its ID ended at 87\n');
    expect(lookupText(runOf(), "r")).toMatch(/"1-Mar" = NA {2}# a date: MARCH1\?\n\)\n$/);
    expect(lookupText(runOf(), "python").split("\n")[0]).toMatch(/answered at Ensembl 116$/);
    expect(lookupText(runOf(), "python")).toContain('"TP53": "ENSG00000141510.21",');
  });

  it("the methods sentence counts the choices", () => {
    expect(methodsText(taken(runOf()))).toBe(
      "With IDTrack [ref], we converted 7 gene names of Homo sapiens, read at Ensembl releases 74 to 75, to release 116: 4 led to one gene each, 1 to several genes and 2 to none (1 without a gene, 1 spreadsheet date) (https://example.org; graph abc; 23 December 2026).",
    );
    expect(methodsText(taken(runOf({ chosen })))).toContain(
      "5 led to one gene each (1 of them chosen by hand) and 2 to none (",
    );
    // Without a release, by the rule a name is read by then.
    expect(methodsText(taken(runOf({ ask: { ...runOf().ask, from: null } })))).toContain(
      "we converted 7 gene names of Homo sapiens to Ensembl release 116, reading each at that release or at the last one that had it: ",
    );
  });

  it("the sentence leaves to its author what was done with the ties and with what gave no gene", () => {
    expect(authorsPart(runOf())).toBe("Say what you did with the ties and with the identifiers that gave no gene.");
    expect(authorsPart(runOf({ chosen }))).toBe("Say what you did with the identifiers that gave no gene.");
    expect(authorsPart(runOf({}, RESULTS.slice(0, 2)))).toBeNull();
  });

  it("a file is named by its list, and a cell never runs as a formula", () => {
    expect(fileName(runOf(), "xlsx")).toBe("idtrack_my_genes_ensembl116.xlsx");
    expect(["=A1", "@x", "-a", "+(1)"].map(safeText)).toEqual(["'=A1", "'@x", "'-a", "'+(1)"]);
    // What nothing would compute is left as it is: numbers, what R writes for one, and the marks of a strand.
    for (const cell of ["TP53", "-1.5e3", "-1,234.5", "-Inf", "+", "-", "---", "", "5%"])
      expect(safeText(cell)).toBe(cell);
  });
});

describe("a list in an address", () => {
  it("comes back as it was, with the setting of its form and its choices", async () => {
    const run = runOf({ chosen: { NBPF12: "ENSG00000269713.11" } });
    const shared = {
      organism: run.organism,
      name: "α list",
      identifiers: run.list.identifiers,
      setting: { ...settingOfRun(run), inference: false },
      chosen: run.chosen,
    };
    const fragment = await packList(shared);
    expect(fragment).toMatch(/^#list=[\w-]+$/);
    expect(holdsList(fragment)).toBe(true);
    expect(await unpackList(fragment)).toEqual(shared);
    const names = Array.from({ length: 3000 }, (_, i) => `ENSG${String(100000 + i * 37).padStart(11, "0")}`);
    expect((await packList({ ...shared, identifiers: names })).length).toBeLessThan(30_000);
  });

  it("is dated again where the sender's was, though it was read as today", async () => {
    // Its names fit 48 to 88, and no release of these is the one to read it at.
    const date = { range: { first: 48, last: 88 }, readAt: null } as ListDate;
    const run = runOf({ ask: { from: null, to: 100, database: null, source: "HGNC Symbol", inference: true }, date });
    const setting = settingOfRun(run);
    const { organism, list, chosen } = run;
    const fragment = await packList({ organism, name: null, identifiers: list.identifiers, setting, chosen });
    const held = await unpackList(fragment);
    expect(held?.setting).toEqual({ written: INFER, to: "100", database: "", source: "HGNC Symbol", inference: true });
    // The receiver's form asks what the sender's did.
    expect(held && askOf(held.setting, date)).toEqual(run.ask);
  });

  it("stands in the field as the same identifiers", () => {
    const back = (identifiers: string[]) => {
      const { text, choice } = sourceOfNames(identifiers, null);
      return readList(text, choice);
    };
    for (const identifiers of [["TP53", "INS"], ["672", "675", "7157"], ["gene", "TP53"], ["a,b", "c d"], ["HLA-A"]])
      expect(back(identifiers).identifiers).toEqual(identifiers);
    expect(back(["672", "675", "7157"]).question).toBeNull();
    expect(sourceOfNames(["TP53", "INS"], "mine.txt")).toMatchObject({ name: "mine.txt", choice: {}, card: false });
  });

  it("is nothing where it is cut, or something else", async () => {
    const fragment = await packList({
      organism: "homo_sapiens",
      name: null,
      identifiers: ["TP53", "INS"],
      setting: BY_ITS_DATE,
      chosen: {},
    });
    expect(await unpackList(fragment.slice(0, -4))).toBeNull();
    expect(await unpackList("#list=%%")).toBeNull();
    expect(await unpackList("#answers")).toBeNull();
  });
});

describe("the names that go in one request", () => {
  it("are an item with its numbered copies", () => {
    expect(copyGroups(["INS", "TP53", "INS-1", "INS-1-1", "TP53", "HLA-A", "RP11-1"])).toEqual([
      ["INS", "INS-1", "INS-1-1"],
      ["TP53"],
      ["HLA-A"],
      ["RP11-1"],
    ]);
  });
});

describe("an answer with another gene beside it", () => {
  const undated = { from: null, to: null, database: null, source: null, inference: true };
  const rival = "ENSG00000258399.10";

  it("is left to decide, names that gene and why, and is no gene that the title counts", () => {
    const run = runOf({ ask: undated }, [...RESULTS.slice(0, 1), ONCE]);
    const once = row(run, "MEG8");
    expect(nowOf(once, run)).toMatchObject({
      gene: { name: "MEG8" },
      note: "or MIR493HG, which had the name the longest",
      warned: true,
    });
    expect(nowOf(row(run, "TP53"), run)).toMatchObject({ note: null, warned: false });
    expect(once.cautions.map((c) => c.text)).toEqual([
      "MEG8 has been the symbol of ENSG00000225746 since release 68; it was the symbol of MIR493HG (ENSG00000258399) at releases 65 to 67. If your data is older, give its release.",
    ]);
    const counts = countsOf([...run.answers.values()], {});
    expect(counts).toMatchObject({ one: 1, open: 1, decide: 1, know: 0 });
    expect(titleOf(run, counts, AT)).toMatch(/Today 1 of 2 names leads to one gene\.$/);
    expect(ledeOf(run, counts, AT, [...run.answers.values()])[0]).toBe(
      "One is for you to decide: MEG8 can mean MEG8 or MIR493HG.",
    );
    expect([...run.answers.values()].filter((r) => inView(r, "decide", {}))).toEqual([once]);
  });

  it("is settled by the person, for its own gene or for the other", () => {
    const run = runOf({ ask: undated }, [ONCE]);
    const once = row(run, "MEG8");
    expect(choicesOf(once).map((c) => c.gene.name)).toEqual(["MEG8", "MIR493HG"]);
    for (const [key, name] of [
      ["ENSG00000225746.15", "MEG8"],
      [rival, "MIR493HG"],
    ] as const) {
      const chosen = { MEG8: key };
      expect(genesOf(once, chosen)).toMatchObject([{ gene: key, name }]);
      expect(countsOf([once], chosen)).toMatchObject({ one: 1, open: 0, decide: 0, chosen: 1 });
      expect(happened(once, { ...run, chosen })).toBe("your choice, of 2");
    }
  });

  it("says so in the files, the lookup, the gene set and the sentence for a methods section", () => {
    const run = runOf({ ask: undated }, [...RESULTS.slice(0, 1), ONCE]);
    const table = JSON.parse(answersJson(taken(run))) as { rows: Record<string, unknown>[] };
    expect(table.rows.map((r) => [r["gene"], r["certainty"], r["because"], r["rivals"]])).toEqual([
      ["ENSG00000141510.21", "settled", "", ""],
      ["ENSG00000225746.15", "to_decide", "named_longest", rival],
    ]);
    expect(lookupText(run, "r")).toContain(
      '"MEG8" = "ENSG00000225746.15"  # to decide: or MIR493HG, which had the name the longest\n',
    );
    expect(geneSetWords(geneSetOf(run))).toBe("1 gene; left out: 1 to decide");
    expect(methodsText(taken(run))).toContain(
      ": 1 led to one gene; 1 was left undecided, because it can mean another gene too (",
    );
    expect(authorsPart(run)).toBe("Say what you did with the answers left to decide.");
  });

  it("comes first among what is left to decide where the name is that gene's today, and a tie after it", () => {
    const today = result("HBG", [["ENSG00000000002.1", "HBD"]], {
      certainty: certainty("to_decide", ["symbol_today"], { [rival]: ["symbol_today"] }),
    });
    const run = runOf({ ask: undated }, [...RESULTS, ONCE, today]);
    const weights = [...run.answers.values()].map((r): [string, number] => [r.id, weightOf(r, {})]);
    const first = weights.filter(([, weight]) => weight > 0).sort(([, a], [, b]) => b - a);
    expect(first.map(([id]) => id)).toEqual(["HBG", "MEG8", "NBPF12", "1-Mar"]);
    expect(weightOf(row(run, "HBG"), { HBG: rival })).toBe(0);
  });

  it("stands by its ID where it is called as the answer is, or as the text", () => {
    const words = (symbol: string) => {
      const alike = { ...ONCE, symbols: { ...ONCE.symbols, [rival]: symbol } };
      const run = runOf({ ask: undated }, [alike]);
      return happened(row(run, "MEG8"), run);
    };
    const [answer] = row(runOf({ ask: undated }, [ONCE]), "MEG8").best;
    expect(words(answer?.name ?? "")).toContain("or ENSG00000258399, which had the name the longest");
    expect(words("meg8")).toContain("or ENSG00000258399, which had the name the longest");
    expect(words("MIR493HG")).toContain("or MIR493HG, which had the name the longest");
  });

  it("is proposed for a name without a gene", () => {
    const lost = result("OLD1", [], {
      certainty: certainty("to_decide", ["no_gene", "symbol_today"], { [rival]: ["symbol_today"] }),
      symbols: { [rival]: "MIR493HG" },
    });
    const run = runOf({ ask: undated }, [lost]);
    const only = row(run, "OLD1");
    expect(happened(only, run)).toBe("no gene · maybe MIR493HG, whose symbol it is at 116");
    expect(choicesOf(only).map((c) => c.key)).toEqual([rival]);
  });

  it("without a gene as it was read says to which its last release leads", () => {
    const run = listRun([
      result("ENSG00000000011", [], {
        certainty: certainty("to_decide", ["no_gene", "last_release"], { "ENSG00000204628.14": ["last_release"] }),
        symbols: { "ENSG00000204628.14": "RACK1" },
      }),
    ]);
    const [only] = [...run.answers.values()];
    expect(only && happened(only, run)).toBe("no gene · maybe RACK1, to which it leads from its last release");
  });
});

describe("a name that was another gene's at its list's date", () => {
  const noted = { ...ONCE, certainty: certainty("noted", ["another_gene_then"]) };
  const then = "ENSG00000258399.10";
  const dated = { ...ONCE, certainty: certainty("to_decide", [AT_DATE, "another_gene_then"], { [then]: [AT_DATE] }) };

  it("is left to decide, that gene the first beside the answer", () => {
    const row = answeredOf(dated);
    expect(row.certainty).toMatchObject({
      code: "to_decide",
      because: [AT_DATE, "another_gene_then"],
      rivals: [{ gene: { gene: then, name: "MIR493HG" }, claims: [AT_DATE] }],
    });
    const run = runOf({}, [dated]);
    expect(happened(row, run)).toBe("or MIR493HG, which had the name at the list’s date");
    expect(choicesOf(row).map(({ key }) => key)).toEqual(["ENSG00000225746.15", then]);
    // It comes before a name that is another gene's today.
    const today = result("HBG", [["ENSG00000206178.3", "HBZP1"]], {
      certainty: certainty("to_decide", ["symbol_today", "named_longest"], {
        [then]: ["symbol_today", "named_longest"],
      }),
    });
    expect(weightOf(row, {})).toBeGreaterThan(weightOf(answeredOf(today), {}));
    expect(atDateWords([row], { one: "name", many: "names" }, "2011 to 2012", true)).toBe(
      "One name was another gene’s in 2011 to 2012: MEG8 was MIR493HG’s.",
    );
    expect(ofTodayIn([row, answeredOf(noted)])).toEqual([["MEG8", "ENSG00000225746.15"]]);
  });
});

describe("a row of a gene beside which another has the name", () => {
  const said = (name: string) => {
    const answer = conversions().find(({ entry }) => entry.name === `convert_${name}`)?.result;
    if (!answer) throw new Error("no such answer");
    return happened(answeredOf(answer), runOf({}, [answer]));
  };

  it("says in few words whose the name is, or was, or to which gene its number leads", () => {
    expect(said("became_named_today_too")).toBe("also a name of BRIP1");
    expect(said("became_named_then_too")).toBe("also a name of MSANTD7 at release 95");
    expect(said("became_number_of_another")).toMatch(
      /^another name · or RBAKDN, to which the number in the name leads · also once a name of RBAK-RBAKDN/,
    );
    // Once, though a line of the answer says it as well.
    expect(said("became_number_given_up")).toBe("another name · this gene has another entry in the database");
    expect(said("became_number_kept")).toBe("another name");
  });
});

describe("the ties of a gene ID that still stands", () => {
  it("are found with the gene of that ID, and no other tie is", () => {
    const tie = (id: string) =>
      result(id, [
        ["ENSG00000268043.11", "NBPF12"],
        ["ENSG00000269713.11", "NBPF9"],
      ]);
    const run = runOf({}, [tie("ENSG00000269713"), tie("ENSG00000268043.2"), tie("ENSG00000000009"), tie("NBPF9")]);
    expect(standingOf(run.answers.values())).toEqual([
      ["ENSG00000269713", "ENSG00000269713.11"],
      ["ENSG00000268043.2", "ENSG00000268043.11"],
    ]);
  });
});

describe("gene IDs asked without their versions", () => {
  it("stand so in every file", () => {
    const run = runOf({ ask: { ...runOf().ask, database: "base_ensembl_gene" } }, [
      result("TP53", [["ENSG00000141510.21", "TP53"]], {
        final_database: "base_ensembl_gene",
        candidates: result("TP53", [["ENSG00000141510.21", "TP53"]]).candidates.map((c) => ({
          ...c,
          target: "ENSG00000141510",
        })),
      }),
    ]);
    const { rows } = JSON.parse(answersJson(taken(run))) as { rows: Record<string, unknown>[] };
    expect([rows[0]?.["gene"], rows[0]?.["target"]]).toEqual(["ENSG00000141510", "ENSG00000141510"]);
    expect(answersText(taken(run)).split("\n").at(-2)).not.toContain("ENSG00000141510.");
  });
});

describe("the IDs of a list's genes in one more database", () => {
  const more = {
    database: "Uniprot/SWISSPROT",
    ids: new Map([
      ["ENSG00000141510.21", ["P04637"]],
      ["ENSG00000204628.14", ["P63244", "Q00001"]],
    ]),
  };
  const run = runOf({ more: [more] }, RESULTS.slice(0, 4));

  it("stand in a column of their own in every file, named after the database", () => {
    const { record, rows } = JSON.parse(answersJson(taken(run))) as {
      record: Record<string, unknown>;
      rows: Record<string, unknown>[];
    };
    expect(rows.map((r) => r["Uniprot_SWISSPROT"])).toEqual(["P04637", "P63244,Q00001", "", ";"]);
    expect(record["more_databases"]).toEqual(["Uniprot/SWISSPROT"]);
    const [head, first] = ownText(run).split("\n");
    expect(head).toMatch(/,idtrack_Uniprot_SWISSPROT,idtrack_what_happened,/);
    expect(first).toMatch(/,P04637,/);
    expect(columnText(run, more).split("\n").slice(0, 2)).toEqual(["P04637", "P63244,Q00001"]);
  });

  it("stand in the table in place of the gene IDs when they are shown", () => {
    expect(RESULTS.slice(0, 3).map((r) => nowOf(answeredOf(r), run, more))).toMatchObject([
      { id: "P04637", held: true },
      { id: "2 IDs", held: false },
      {},
    ]);
    expect(shownIds({ ...run, shown: "Uniprot/SWISSPROT" })).toBe(more);
    expect(shownIds({ ...run, shown: null })).toBeNull();
  });

  it("are counted by the genes that have them", () => {
    expect(addedWords(more, new Set(["ENSG00000141510.21", "ENSG00000204628.14", "x"]))).toBe("2 of 3 genes");
    expect(addedWords(more, new Set(["ENSG00000141510.21"]))).toBe("every gene");
  });
});
