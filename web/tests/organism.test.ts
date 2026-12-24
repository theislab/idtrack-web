// The rules of Explore and the organism pages: what each database name holds for one organism (from idtrack's
// documentation and the graph's symbol databases), the databases by release, the generator's rules for idtrack's documentation, and the cached formatter.
import { describe, expect, it } from "vitest";
import type { DatabasesResponse } from "../src/api/types";
import { describeDatabase, projectionOfOwnAuthority, sourceOf, symbolRole } from "../src/lib/databaseMeanings";
import { organismNamed } from "../src/lib/explore/organismAddress";
import { databaseRows } from "../src/lib/databaseRows";
import { groupedInteger } from "../src/lib/numbers";
import {
  completePart,
  isDocumentation,
  namesOf,
  projectionsOf,
  searchBudgetOf,
  sourcesOf,
} from "../scripts/idtrack-docs.ts";
import { description, fixture } from "./fixtures";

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

describe("idtrack's documentation, read by the generator", () => {
  it("completes a part of one word in the first part's place", () => {
    expect(completePart("The Ensembl gene id with version (default)", "without")).toBe(
      "The Ensembl gene id without version",
    );
    expect(completePart("NCBI's gene id", "NCBI's symbol")).toBe("NCBI's symbol");
  });

  it("reads data sources and projections as written, and tells documentation from code", () => {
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

  it("reads the default budget of states from the section labelled so, and refuses a page without it", () => {
    const section = (text: string) =>
      `Known costs\n-----------\n\n.. _limitation-budget:\n\nA budget of states bounds every search\n${"~".repeat(38)}\n\n${text}\n`;
    expect(
      searchBudgetOf(section("Every search has a budget (``budget_states``: 10,000,000 search\nstates by default).")),
    ).toBe(10_000_000);
    expect(() => searchBudgetOf(section("Every search has a budget."))).toThrow(/no default budget_states/);
    expect(() => searchBudgetOf("Known costs\n-----------\n")).toThrow(/limitation-budget/);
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

describe("The databases of an organism, as rows", () => {
  const read = (organism: string) => JSON.parse(fixture(organism, "databases").raw) as DatabasesResponse;

  it("are every database but Ensembl's own two, those of some releases apart, each over its releases", () => {
    for (const organism of ["homo_sapiens", "sus_scrofa"]) {
      const data = read(organism);
      const { some, every } = databaseRows(data, null);
      const rows = [...some, ...every];
      expect(rows.map((r) => r.key).sort()).toEqual([...description(organism).external_databases].sort());
      for (const row of rows) {
        const releases = data.databases.find((d) => d.name === row.key)?.releases ?? [];
        expect(row.runs.flatMap(({ from, to }) => Array.from({ length: to - from + 1 }, (_, i) => from + i))).toEqual([
          ...releases,
        ]);
      }
      const all = data.releases.length;
      const held = (key: string) => data.databases.find((d) => d.name === key)?.releases.length;
      for (const row of some) expect(held(row.key)).toBeLessThan(all);
      for (const row of every) expect(held(row.key)).toBe(all);
    }
  });

  it("say what each holds for this organism, and its releases in words", () => {
    const words = (organism: string, name: string | null, key: string) => {
      const { some, every } = databaseRows(read(organism), name);
      return [...some, ...every].find((r) => r.key === key)?.lines;
    };
    expect(words("homo_sapiens", "human", "HGNC Symbol")).toContain(
      "The symbols of the organism’s own name authority.",
    );
    expect(words("sus_scrofa", "pig", "HGNC Symbol")?.join(" ")).toMatch(
      /projected onto the genes of pig.*VGNC Symbol/,
    );
  });
});
