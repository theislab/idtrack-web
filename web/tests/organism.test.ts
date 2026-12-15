// The rules of Explore and the organism pages: what each database name holds for one organism (from idtrack's
// documentation and the graph's symbol databases), what each count of the build is, the history's shares, tallest
// columns and the server's cases on it, the generator's rules for idtrack's documentation, and the cached formatter.
import { describe, expect, it } from "vitest";
import type { ConversionResult, DatabasesResponse, HistoryResponse } from "../src/api/types";
import docs from "../src/generated/idtrack_docs.json";
import { describeDatabase, projectionOfOwnAuthority, sourceOf, symbolRole } from "../src/lib/databaseMeanings";
import {
  caseMarks,
  casesThrough,
  changed,
  columnWords,
  fansCounted,
  historyColumns,
  kindWords,
  largestFan,
  shares,
  tallest,
} from "../src/lib/explore/history";

import { organismNamed } from "../src/lib/explore/organismAddress";
import { matrixPlaceholder, readMatrix } from "../src/lib/explore/databaseMatrix";
import { countDecades } from "../src/lib/explore/countAxis";
import { groupedInteger } from "../src/lib/numbers";
import {
  buildCostsOf,
  completePart,
  countMeaningsOf,
  csvRows,
  eventsOf,
  isDocumentation,
  namesOf,
  projectionsOf,
  searchBudgetOf,
  sourcesOf,
} from "../scripts/idtrack-docs.ts";
import { conversions, description, fixture } from "./fixtures";
import { journeySteps } from "../src/lib/path/steps";

describe("database names, for one organism", () => {
  it("call only the organism's own first symbol database its name authority", () => {
    expect(symbolRole("HGNC Symbol", ["HGNC Symbol"], "human")).toEqual({ role: "authority" });
    expect(symbolRole("VGNC Symbol", ["VGNC Symbol", "HGNC Symbol"], "pig")).toEqual({ role: "authority" });
    expect(symbolRole("MGI Symbol", ["MGI Symbol"], "mouse")).toEqual({ role: "authority" });
  });

  it("say that HGNC's symbols on pig and macaque genes are projected, in idtrack's words, naming the authority", () => {
    const pig = symbolRole("HGNC Symbol", ["VGNC Symbol", "HGNC Symbol"], "pig");
    expect(pig).toMatchObject({ role: "projected", authority: "VGNC Symbol" });
    expect(pig?.role === "projected" ? pig.phrase : "").toBe(
      "the HGNC symbols projected onto the genes of pig, the macaques, marmoset, chimpanzee, gorilla, rabbit and mouse lemur",
    );
    expect(symbolRole("HGNC Symbol", ["VGNC Symbol", "HGNC Symbol"], "crab-eating macaque")?.role).toBe("projected");
    expect(symbolRole("HGNC Symbol", ["VGNC Symbol", "HGNC Symbol"], "mouse lemur")?.role).toBe("projected");
    expect(symbolRole("HGNC Symbol", ["MGI Symbol", "HGNC Symbol"], "mouse")?.role).toBe("other");
  });

  it("say a symbol database of another organism is not the authority where the organism lists it not", () => {
    expect(symbolRole("HGNC Symbol", ["MGI Symbol"], "mouse")).toEqual({
      role: "other",
      of: "human",
      authority: "MGI Symbol",
    });
  });

  it("describe what idtrack's page describes, each of a pair by its own words, and leave the rest undescribed", () => {
    const graph = { symbolDatabases: ["HGNC Symbol"], commonName: "human" };
    expect(describeDatabase("ensembl_gene", graph).meaning?.holds).toBe("The Ensembl gene id with version (default)");
    expect(describeDatabase("base_ensembl_gene", graph).meaning?.holds).toBe("The Ensembl gene id without version");
    expect(describeDatabase("CCDS", graph).meaning?.holds).toBe("the accessions of CCDS");
    expect(describeDatabase("CCDS label", graph).meaning?.holds).toBe("the labels of CCDS");
    expect(describeDatabase("UniProtKB/Swiss-Prot", graph).meaning?.note).toBe("UniProt's entry names");
    expect(describeDatabase("RefSeq DNA predicted", graph).meaning?.described).toBe("RefSeq DNA");
    expect(describeDatabase("Havana gene", graph).meaning).toBeNull();
  });

  it("name each resource by idtrack's data sources, from the name or from what it holds", () => {
    expect(sourceOf("Uniprot/SPTREMBL", null)?.resources[0]?.name).toBe("UniProt");
    expect(sourceOf("EntrezGene", "NCBI's gene id")?.resources.map((r) => r.name)).toContain("NCBI Gene");
    expect(sourceOf("Havana transcript", null)?.resources.map((r) => r.name)).toContain("Havana");
    expect(sourceOf("RFAM label", null)?.resources.map((r) => r.name)).toContain("Rfam");
    expect(sourceOf("IMGT/GENE-DB", null)).toBeNull();
  });
});

describe("the counts of a build", () => {
  it("each take what idtrack says of the thing of its name, never a sentence about one node", () => {
    const builder = 'counts = {\n  "nodes": n,\n  "places": p,\n  "history_edges": h,\n  "merged": m,\n}';
    const graph =
      '    def places(self, node: str) -> tuple:\n        """Return where a gene lies: on which assembly.\n\n' +
      '    def history_edges(self, node: str) -> tuple:\n        """Return the edges that leave a node.\n\n';
    const record = "";
    const concepts =
      "The graph\n---------\n\nIts nodes are identifiers: ids. Its edges are of two kinds:\n\n* **history**: the history;\n";
    const out = countMeaningsOf(builder, graph, record, concepts);
    expect(out.find((c) => c.key === "places")?.meaning).toBe("Where a gene lies: on which assembly.");
    expect(out.find((c) => c.key === "nodes")?.meaning).toBe("Identifiers: ids.");
    expect(out.find((c) => c.key === "history_edges")?.meaning).toBe("The history.");
    expect(out.find((c) => c.key === "merged")?.meaning).toBeNull();
  });

  it("are generated for every count the builder records", () => {
    expect(docs.counts.items.map((c) => c.key)).toContain("carried_places");
    expect(docs.counts.items.find((c) => c.key === "history_edges")?.meaning).not.toMatch(/\ba node\b/);
  });
});

describe("idtrack's documentation, read by the generator", () => {
  it("completes a part of one word in the first part's place", () => {
    expect(completePart("The Ensembl gene id with version (default)", "without")).toBe(
      "The Ensembl gene id without version",
    );
    expect(completePart("NCBI's gene id", "NCBI's symbol")).toBe("NCBI's symbol");
  });

  it("reads data sources, projections, events and limitations as written", () => {
    const authors =
      "Data Sources\n~~~~~~~~~~~~\n\n.. list-table::\n\n    * - Database\n      - Description\n    * - `Rfam <https://rfam.org/>`_, Havana and Vega\n      - RNA families\n";
    expect(sourcesOf(authors)).toEqual([
      {
        resources: [
          { name: "Rfam", url: "https://rfam.org/" },
          { name: "Havana", url: null },
          { name: "Vega", url: null },
        ],
        description: "RNA families",
      },
    ]);
    expect(
      projectionsOf("the HGNC symbols projected onto the genes of pig, the macaques and mouse lemur\n  were")[0]
        ?.organisms,
    ).toEqual(["pig", "macaques", "mouse lemur"]);
    const concepts =
      "History travel and Ensembl's scores\n-----------------------------------\n\n.. list-table::\n\n    * - Event\n      - What\n" +
      "    * - ``a``\n      - A.\n    * - ``b``, ``c``\n      - B or C.\n    * - ``d``\n      - D.\n    * - ``e``\n      - E.\n";
    expect(eventsOf(concepts).map((e) => e.reasons)).toEqual([["a"], ["b", "c"], ["d"], ["e"]]);
    expect(isDocumentation("docs/limitations.rst")).toBe(true);
    expect(isDocumentation("idtrack/api.py")).toBe(false);
  });
  it("gives names joined by 'and' the note after them, and one entry to a name given for two groups", () => {
    const cell =
      "``HGNC Symbol`` (human, rabbit), ``MGI Symbol`` (mouse), ``VGNC Symbol`` and ``HGNC Symbol`` (pig), and " +
      "``RefSeq_mRNA`` with its ``_predicted`` form";
    expect(namesOf(cell)).toEqual([
      { name: "HGNC Symbol", note: "human, rabbit; pig" },
      { name: "MGI Symbol", note: "mouse" },
      { name: "VGNC Symbol", note: "pig" },
      { name: "RefSeq_mRNA", note: null },
    ]);
  });

  it("reads the build's cost from the performance table, leaving out what was not measured", () => {
    const organisms =
      "Supported organisms\n-------------------\n\n.. list-table::\n\n    * - Organism\n      - Names\n" +
      '    * - Pig\n      - ``"sus_scrofa"`` or ``"pig"``\n    * - Lemur\n      - ``"microcebus_murinus"`` or ``"mouse lemur"``\n';
    const table =
      '"","Pig","Mouse lemur"\n"First build (Ensembl\'s tables on disk)","10 min","not measured"\n' +
      '"Peak memory of the build: first / with the derived tables stored","1.8 / 1.7 GB","not measured"\n';
    expect(csvRows('"a ""b""","c"\n')).toEqual([['a "b"', "c"]]);
    expect(buildCostsOf(table, organisms)).toEqual({ sus_scrofa: { time: "10 min", memory: "1.8 GB" } });
  });

  it("reads the default budget of states and the largest search of each organism from the section labelled so", () => {
    const organisms =
      "Supported organisms\n-------------------\n\n.. list-table::\n\n    * - Organism\n      - Names\n" +
      '    * - Pig\n      - ``"sus_scrofa"`` or ``"pig"``\n    * - Lemur\n      - ``"microcebus_murinus"`` or ``"mouse lemur"``\n';
    const section = (header: string) =>
      "Known costs\n-----------\n\n.. _limitation-budget:\n\nA budget of states bounds every search\n" +
      "~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~\n\nEvery search has a budget (``budget_states``: 10,000,000 search states " +
      "by default; a state is a gene).\n\n.. list-table::\n    :header-rows: 1\n\n" +
      `    * - Organism\n      - Askings\n      - ${header}\n      - What it is\n` +
      "    * - Pig\n      - 698,400\n      - 230,348\n      - a family's accession read at release 60 (a tie)\n" +
      "    * - Mouse lemur\n      - 694,020\n      - 11,809\n      - an identifier that reaches no gene\n\n" +
      "The next cost\n~~~~~~~~~~~~~\n\n.. list-table::\n\n    * - Organism\n      - 1\n      - 2\n      - 3\n";
    expect(searchBudgetOf(section("States of the largest search"), organisms)).toEqual({
      title: "A budget of states bounds every search",
      budget: 10_000_000,
      items: {
        sus_scrofa: { states: 230_348, what: "a family's accession read at release 60 (a tie)" },
        microcebus_murinus: { states: 11_809, what: "an identifier that reaches no gene" },
      },
    });
    // A table of another kind is refused, never read as this one.
    expect(() => searchBudgetOf(section("Seconds"), organisms)).toThrow(/not of the largest search/);
    expect(() => searchBudgetOf("Known costs\n-----------\n", organisms)).toThrow(/limitation-budget/);
  });
});

describe("Ensembl's id history, read for a person", () => {
  const history: HistoryResponse = {
    organism: "x",
    content_digest: null,
    releases: [
      { release: 1, genes_active: 10, versions_active: 10, created: 10 },
      { release: 2, genes_active: 20, versions_active: 20, created: 5 },
      { release: 3, genes_active: 20, versions_active: 20, created: 0 },
    ],
    transitions: [
      { from_release: 1, to_release: 2, version_changes: 6, id_changes: 2, same_version: 0, retired: 2, scored: 8 },
      { from_release: 2, to_release: 3, version_changes: 1, id_changes: 0, same_version: 0, retired: 0, scored: 1 },
    ],
    compute_seconds: 0.1,
  };

  it("measures what changed into a release by the ids active before it, and ids created by those active", () => {
    const columns = historyColumns(history);
    expect(columns.map(changed)).toEqual([0, 10, 1]);
    // The server sent no fan counts: they stay unknown, never a zero.
    expect(shares(columns)).toEqual([
      { changed: null, created: null, fanOut: null, fanIn: null },
      { changed: 1, created: 0.25, fanOut: null, fanIn: null },
      { changed: 0.05, created: 0, fanOut: null, fanIn: null },
    ]);
    expect(fansCounted(columns)).toBe(false);
  });

  it("counts the fan of Ensembl's mapping per release and keeps the edges that keep an id apart from the changes", () => {
    const fanned: HistoryResponse = {
      ...history,
      transitions: history.transitions.map((t, i) => ({
        ...t,
        same_version: 7 * (i + 1),
        one_to_many: i + 1,
        many_to_one: 2 * (i + 1),
      })),
    };
    const columns = historyColumns(fanned);
    expect(fansCounted(columns)).toBe(true);
    expect(largestFan(columns)?.release).toBe(3);
    expect(columns.map((c) => [c.fanOut, c.fanIn, c.kept])).toEqual([
      [0, 0, 0],
      [1, 2, 7],
      [2, 4, 14],
    ]);
    // What changed into a release leaves out the edges that keep an id and its version (a re-mapping to itself).
    expect(columns.map(changed)).toEqual([0, 10, 1]);
    expect(shares(columns)[1]).toEqual({ changed: 1, created: 0.25, fanOut: 0.1, fanIn: 0.2 });
    const second = columns[1];
    expect(second).toBeDefined();
    if (!second) return;
    const words = columnWords(second);
    expect(words).toContain("10 history edges change or retire an id (8 changed, 2 retired)");
    expect(words).toContain("7 keep it and its version (re-mapped to itself)");
    expect(words).toContain("1 version is mapped to two or more, 2 receive two or more");
  });

  it("says a case's kind in the gallery's words, never its code", () => {
    expect(kindWords("handoff")).toBe("Across a genome assembly");
    expect(kindWords("lineage")).toBe("A lineage across assemblies");
    expect(kindWords("other_release")).toBe("A name with another meaning");
    expect(kindWords("not_a_kind")).toBe("not a kind");
  });

  it("names the tallest columns and whether the serving assembly changes there", () => {
    const columns = historyColumns(history);
    expect(tallest(columns, { "1": 7, "2": 8, "3": 8 })).toEqual([
      { release: 2, changed: 10, newAssembly: true },
      { release: 3, changed: 1, newAssembly: false },
    ]);
  });

  it("places each case at the release of the step that makes it its kind, and finds the cases through a release", () => {
    const split = conversions().find((c) =>
      journeySteps(c.result).some((s) => s.reason === "split" || s.reason === "split_and_merge"),
    );
    expect(split).toBeDefined();
    if (!split) return;
    const result: ConversionResult = split.result;
    const marks = caseMarks([{ kind: "split", query: { identifier: "x" } as never, result, error: null }]);
    const release = marks[0]?.release ?? null;
    expect(release).not.toBeNull();
    expect(casesThrough(marks, release ?? 0)).toHaveLength(1);
    expect(caseMarks([{ kind: "tie", query: { identifier: "x" } as never, result, error: null }])[0]?.release).toBe(
      null,
    );
  });
});

describe("counts", () => {
  it("are grouped with thin spaces by one formatter", () => {
    expect(groupedInteger(1234567)).toBe("1\u202f234\u202f567");
    expect(groupedInteger(12)).toBe("12");
  });
});

describe("An address of Explore that names a graph by another of its names", () => {
  const answer = {
    organisms: [{ organism: "sus_scrofa" }, { organism: "homo_sapiens" }] as never,
    names: [
      { organism: "sus_scrofa", aliases: ["pig"] },
      { organism: "homo_sapiens", aliases: ["human"] },
      { organism: "mus_musculus", aliases: ["mouse"] },
    ],
  };

  it("reads the name as the api reads its path: the production name in any case or with spaces, or a short name", () => {
    expect(organismNamed("sus_scrofa", answer)).toBe("sus_scrofa");
    expect(organismNamed("PIG", answer)).toBe("sus_scrofa");
    expect(organismNamed("Homo sapiens", answer)).toBe("homo_sapiens");
    expect(organismNamed("Homo_Sapiens", answer)).toBe("homo_sapiens");
    expect(organismNamed(" human ", answer)).toBe("homo_sapiens");
  });

  it("names no graph for a name of an organism the server does not hold, or of none", () => {
    expect(organismNamed("mouse", answer)).toBeNull();
    expect(organismNamed("xenopus_laevis", answer)).toBeNull();
    expect(organismNamed("", answer)).toBeNull();
  });
});

describe("A note on the projections of a name authority", () => {
  it("holds on a graph whose name authority is another, not on the authority's own organism", () => {
    expect(projectionOfOwnAuthority("HGNC's projections", "HGNC Symbol")).toBe(true);
    expect(projectionOfOwnAuthority("HGNC's projections", "VGNC Symbol")).toBe(false);
    expect(projectionOfOwnAuthority("UniProt's entry names", "HGNC Symbol")).toBe(false);
    expect(projectionOfOwnAuthority(null, "HGNC Symbol")).toBe(false);
  });

  it("is not said for HGNC (curated) on the human graph, and is said on pig's", () => {
    const human = describeDatabase("HGNC (curated)", { symbolDatabases: ["HGNC Symbol"], commonName: "human" });
    const pig = describeDatabase("HGNC (curated)", {
      symbolDatabases: ["VGNC Symbol", "HGNC Symbol"],
      commonName: "pig",
    });
    expect(human.meaning?.note ?? null).toBeNull();
    expect(pig.meaning?.note).toBe("HGNC's projections");
  });
});

describe("The composition's axis", () => {
  it("runs from the decade at or below the smallest count to the one at or above the largest", () => {
    // The human graph's counts run from 579 to 8 703 895: 10^2 to 10^7, no decade below the smallest.
    expect(countDecades([579, 8_703_895, 0])).toEqual([2, 7]);
    expect(countDecades([1000, 1000])).toEqual([3, 4]);
    expect(countDecades([0])).toEqual([0, 1]);
    for (const organism of ["homo_sapiens", "sus_scrofa"]) {
      const values = Object.values(description(organism).counts).filter((v) => v > 0);
      const [low, high] = countDecades(values);
      expect(10 ** low).toBeLessThanOrEqual(Math.min(...values));
      expect(10 ** (low + 1)).toBeGreaterThan(Math.min(...values));
      expect(10 ** high).toBeGreaterThanOrEqual(Math.max(...values));
    }
  });
});

describe("The database matrix's room before its rows come", () => {
  it("has the shape of the api's matrix: its rows and those of some releases only", () => {
    for (const organism of ["homo_sapiens", "sus_scrofa"]) {
      const d = description(organism);
      const matrix = readMatrix(JSON.parse(fixture(organism, "databases").raw) as DatabasesResponse);
      const held = matrixPlaceholder(d);
      expect(held.databases.length).toBe(matrix.databases.length);
      expect(held.partial).toBe(matrix.partial);
      expect(held.releases).toEqual(matrix.releases);
    }
  });
});
