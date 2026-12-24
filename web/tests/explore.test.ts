// What an organism's page reads: what each database name holds, the assemblies' short names; and the parsing rules of the
// generator of idtrack's documentation (scripts/idtrack-docs.ts).
import { describe, expect, it } from "vitest";
import idtrack from "../src/generated/idtrack.json" with { type: "json" };
import { databaseMeaning } from "../src/lib/databaseMeanings";
import { learnRefTitles, plain } from "../scripts/idtrack-docs.ts";

describe("database names", () => {
  it("are described by idtrack's page where it lists them, by the listed name of which they are a kind", () => {
    expect(databaseMeaning("EntrezGene")?.holds).toBe("NCBI's gene id");
    expect(databaseMeaning("NCBI gene (formerly Entrezgene)")?.holds).toBe("NCBI's symbol");
    const predicted = databaseMeaning("RefSeq_mRNA_predicted");
    expect(predicted?.described).toBe("RefSeq_mRNA");
    expect(databaseMeaning("Vega_gene")).toBeNull();
    expect(databaseMeaning("HGNC")).toBeNull();
  });

  it("read the documentation's text for a reader: no reference to the interface, no Python spelling", () => {
    expect(plain("``final_database`` of :py:meth:`idtrack.API.convert` (:ref:`Concepts <concepts>`)")).toBe(
      "`final_database` of `convert` (Concepts)",
    );
  });

  it("show a cross-reference as the title of the section it names, never its bare label", () => {
    learnRefTitles(".. _test-rules:\n\nFour rules of a test\n--------------------\n\nText.\n");
    expect(plain("as the rules say (:ref:`test-rules`)")).toBe("as the rules say (Four rules of a test)");
    expect(plain("(:ref:`an-unknown-label`)")).toBe("(an unknown label)");
    // What the pages show of the documentation names no label of its build.
    expect(idtrack.citation.note).not.toMatch(/\((?:[a-z]+-)+[a-z]+\)/);
  });
});
