// The model reads every field the api's document names (gene places on nodes and history steps among them) and keeps
// a field it does not name, shown with its exact value: nothing it does not know is dropped.
import { describe, expect, it } from "vitest";
import type { ConversionResult } from "../src/api/types";
import { databaseLabel } from "../src/lib/databases";
import { buildModel } from "../src/lib/pathModel";
import { description, fixture, recorded } from "./fixtures";

describe("databases", () => {
  it("names Ensembl's relations in words and every other database as the api sends it", () => {
    expect(databaseLabel("ensembl_gene")).toBe("Ensembl gene (with version)");
    expect(databaseLabel("base_ensembl_gene")).toBe("Ensembl gene (without version)");
    expect(databaseLabel("HGNC Symbol")).toBe("HGNC Symbol");
  });

  it("names a database without the former name Ensembl writes after it, and keeps two databases apart", () => {
    expect(databaseLabel("NCBI gene (formerly Entrezgene)")).toBe("NCBI gene");
    expect(databaseLabel("EntrezGene")).toBe("EntrezGene");
    // A parenthesis that tells two databases apart is no former name: it stays.
    expect(databaseLabel("HGNC (curated)")).toBe("HGNC (curated)");
    expect(databaseLabel("HGNC (automatic)")).toBe("HGNC (automatic)");
    // On every graph recorded, no two databases read alike.
    for (const organism of ["homo_sapiens", "mus_musculus", "sus_scrofa"]) {
      const graph = description(organism);
      const names = [...new Set([...graph.external_databases, ...graph.final_databases])];
      expect(new Set(names.map(databaseLabel)).size, organism).toBe(names.length);
    }
  });

  it("finds no graph prefix in any recorded answer: idtrack names synonyms and their databases as they are", () => {
    for (const organism of ["sus_scrofa", "homo_sapiens"])
      for (const entry of recorded(organism)) expect(entry.raw).not.toContain("synonym_id::");
  });
});

describe("fields the model does not know", () => {
  const recorded = JSON.parse(fixture("homo_sapiens", "convert_handoff").raw) as ConversionResult;
  const withMore = {
    ...recorded,
    path: recorded.path && {
      ...recorded.path,
      nodes: recorded.path.nodes.map((n) => (n.kind === "ensembl_gene" ? { ...n, future_field: [1, 2] } : n)),
      steps: recorded.path.steps.map((s) => ({ ...s, place_overlap: true })),
    },
  } as ConversionResult;

  it("draws the same path with or without them", () => {
    const a = buildModel(recorded);
    const b = buildModel(withMore);
    expect(b.candidates.map((c) => c.steps)).toEqual(a.candidates.map((c) => c.steps));
    expect(b.steps.map((s) => [s.kind, s.sourceRelease, s.targetRelease, s.handoff])).toEqual(
      a.steps.map((s) => [s.kind, s.sourceRelease, s.targetRelease, s.handoff]),
    );
  });
});
