// A gene ID's page: its address (lib/genePage.ts, lib/routes.ts), and what it says of the api's answer
// (lib/geneWords.ts).
// The answer is IDTrack's `gene_page` of the cut graph's gene (fixtures/gene_life_cut.json, the end-to-end data's
// `gene`): two versions, two IDs before it at one release step across an assembly, two after it at another.
import { describe, expect, it } from "vitest";
import type { GeneLife } from "../src/api/types";
import { geneAsked, geneHref, isGeneId } from "../src/lib/genePage";
import { geneFound, geneSentences, lastSymbol, noGeneSentence, placeRows } from "../src/lib/geneWords";
import { routeOf } from "../src/lib/routes";
import { pageNameOf } from "../src/lib/title";
import cut from "./fixtures/gene_life_cut.json" with { type: "json" };

/** What the head says where there is room for all of it. */
const geneSentence = (gene: GeneLife, releases: number[]) => sentencesOf(gene, releases)[0] ?? "";
const kinds = { accessions: new Set(["EntrezGene", "Clone_based_vega_gene"]), beyond: new Set(["Uniprot/SWISSPROT"]) };
const sentencesOf = (gene: GeneLife, releases: number[]) => geneSentences(gene, releases, kinds);

// JSON's arrays are read as arrays of any length; the api's ranges are pairs.
const life = cut as unknown as GeneLife;

describe("a gene's address", () => {
  it("is the organism's and the id's, each encoded once", () => {
    expect(geneHref("sus_scrofa", "ENSSSCG00000029247")).toBe("/organisms/sus_scrofa/genes/ENSSSCG00000029247");
    expect(geneHref("sus_scrofa", "ENSSSCG00000029247.2")).toBe("/organisms/sus_scrofa/genes/ENSSSCG00000029247.2");
    expect(geneHref("a b", "x/y")).toBe("/organisms/a%20b/genes/x%2Fy");
  });

  it("reads the id and the version it marks", () => {
    expect(geneAsked("ENSSSCG00000029247")).toEqual({ stable: "ENSSSCG00000029247", version: null });
    expect(geneAsked("ENSSSCG00000029247.2")).toEqual({
      stable: "ENSSSCG00000029247",
      version: "ENSSSCG00000029247.2",
    });
  });

  it("is linked from Ensembl gene IDs only", () => {
    for (const id of ["ENSG00000255800", "ENSG00000255800.3", "ENSSSCG00000029247", "ENSMUSG00000000001.4"])
      expect(isGeneId(id), id).toBe(true);
    for (const id of [
      "ENST00000269305",
      "ENSSSCP00000000001",
      "HSPB1",
      "110259612",
      "ENSG0000025580",
      "ensg00000255800",
    ])
      expect(isGeneId(id), id).toBe(false);
  });

  it("is a page of the site's routes, a trailing slash sent to it, anything deeper no page", () => {
    expect(routeOf("/organisms/sus_scrofa/genes/ENSSSCG00000029247.2")).toEqual({
      page: "gene",
      title: "ENSSSCG00000029247.2",
      organism: "sus_scrofa",
      gene: "ENSSSCG00000029247.2",
    });
    expect(routeOf("/organisms/pig/genes/ENSSSCG00000029247/")).toMatchObject({
      page: "redirect",
      to: "/organisms/pig/genes/ENSSSCG00000029247",
    });
    expect(routeOf("/organisms/pig/genes").page).toBe("none");
    expect(routeOf("/organisms/pig/genes/a/b").page).toBe("none");
    expect(pageNameOf("/organisms/pig/genes/ENSSSCG00000029247")).toBe("ENSSSCG00000029247");
    // Text of the address that is no gene ID never names the tab.
    expect(pageNameOf("/organisms/pig/genes/anything")).toBe("A gene");
  });
});

describe("what the page says of an answer", () => {
  const releases = Array.from({ length: 61 }, (_, i) => 56 + i);
  const named = (names: [string, [number, number][]][], active: [number, number][] = [[56, 116]]): GeneLife => ({
    ...life,
    active,
    retired: null,
    lives: [
      {
        gene: life.gene,
        active,
        versions: [],
        asked: [],
        synonym: [],
        names: names.map(([name, runs]) => ({ name, database: "HGNC Symbol", releases: runs })),
      },
    ],
  });

  it("says the names one after another, then the releases that list it", () => {
    expect(geneSentence(life, releases)).toBe(
      "It has no official symbol in this data. Ensembl lists it in releases 67 to 89 and no longer from 90, when it passed into two other gene IDs.",
    );
    const renamed = named([
      ["OLD", [[56, 84]]],
      ["NEW", [[85, 116]]],
    ]);
    expect(geneSentence(renamed, releases)).toBe(
      "Named OLD in releases 56 to 84, then NEW in 85 to 116. Every release of this data lists it.",
    );
    // In a text, after a sentence that names the gene.
    expect(geneFound(renamed, releases, kinds)).toBe(
      geneSentence(renamed, releases).replace(/^Named /, "It was named "),
    );
    expect(geneFound(life, releases, kinds)).toBe(geneSentence(life, releases));
    expect(lastSymbol(renamed.lives[0])).toBe("NEW");
    // A name with a gap is one name.
    const gap = named([
      ["OLD", [[56, 60]]],
      [
        "NEW",
        [
          [64, 88],
          [91, 116],
        ],
      ],
    ]);
    expect(geneSentence(gap, releases)).toBe(
      "Named OLD in releases 56 to 60, then NEW in 64 to 88 and 91 to 116. Every release of this data lists it.",
    );
    expect(geneSentence(named([["ONE", [[80, 116]]]], [[80, 116]]), releases)).toBe(
      "Its only symbol is ONE, in releases 80 to 116. Ensembl lists it in releases 80 to 116.",
    );
    const many = named([
      ["A", [[56, 60]]],
      ["B", [[58, 70]]],
      ["C", [[71, 116]]],
    ]);
    expect(geneSentence(many, releases)).toBe(
      "It has had three symbols, the latest C. Every release of this data lists it.",
    );
  });

  it("says less where the room is small: the symbols without their releases, then what the gene is today", () => {
    expect(sentencesOf(life, releases).slice(1)).toEqual([
      "Ensembl lists it in releases 67 to 89 and no longer from 90, when it passed into two other gene IDs.",
      "Ensembl no longer lists it from release 90.",
    ]);
    const renamed = named([
      ["OLD", [[56, 84]]],
      ["NEW", [[85, 116]]],
    ]);
    expect(sentencesOf(renamed, releases).slice(1)).toEqual([
      "It has had two symbols, the latest NEW. Every release of this data lists it.",
      "Every release of this data lists it.",
    ]);
  });

  it("names a gene without a symbol by the name another database gives it at its last release", () => {
    const held = (name: string, database: string, from: number, to: number, synonym = false) => ({
      name,
      gene: `${life.gene}.1`,
      database,
      synonym,
      releases: Array.from({ length: to - from + 1 }, (_, i) => from + i),
    });
    const NCBI = "NCBI gene (formerly Entrezgene)";
    const gene = {
      ...named([]),
      names: [
        held("2630", "EntrezGene", 56, 116),
        held("P1", "Uniprot/SWISSPROT", 56, 116),
        held("OLDER", NCBI, 56, 111),
        held("LATER", NCBI, 112, 116),
        held("ALIAS", NCBI, 56, 116, true),
      ],
    };
    expect(geneSentence(gene, releases)).toBe(
      "It has no official symbol in this data; NCBI names it LATER. Every release of this data lists it.",
    );
    expect(geneSentence({ ...gene, names: gene.names.slice(0, 3) }, releases)).toMatch(
      /^It has no official symbol in this data\. /,
    );
  });

  it("gives a place one row, whatever versions lie there, and marks the one the address names", () => {
    const rows = placeRows(life, "ENSSSCG00000029247.2");
    expect(rows.map((r) => [r.versions, r.releases, r.marked])).toEqual([
      [["1"], [[67, 68]], false],
      [["2"], [[69, 89]], true],
    ]);
    const [first] = life.versions;
    if (!first) throw new Error("no version");
    const place = first.places[0];
    if (!place) throw new Error("no place");
    const next = {
      ...first,
      gene: "ENSSSCG00000029247.2",
      places: [{ ...place, releases: [[69, 89]] as [number, number][] }],
    };
    expect(placeRows({ versions: [first, next] }, null)).toEqual([
      { place, versions: ["1", "2"], releases: [[67, 89]], marked: false },
    ]);
  });

  it("says of an ID that ended whether it passed into others, as Ensembl's record has it at that release", () => {
    const ended = (after: GeneLife["after"]): string => geneSentence({ ...life, after }, releases);
    const [step] = life.after;
    if (!step) throw new Error("no event after it");
    expect(ended([step])).toContain("no longer from 90, when it passed into one other gene ID.");
    expect(ended([])).toContain("no longer from 90, with no successor on record.");
    // An event of an earlier release is not what ended it.
    expect(ended([{ ...step, old_release: 70, new_release: 71 }])).toMatch(/ and no longer from 90\.$/);
  });
});

describe("an ID the data does not hold", () => {
  it("is of a gene it knows where the api lists its versions, and else no gene ID of the data", () => {
    const held = ["ENSG1.4", "ENSG1.5", "ENSG1.6", "ENSG1.9"];
    expect(noGeneSentence("ENSG1.99", held, "human")).toBe(
      "The human data has ENSG1 in versions 4 to 6 and 9, not in version 99.",
    );
    expect(noGeneSentence("ENSG1.2", ["ENSG1.1"], "pig")).toBe(
      "The pig data has ENSG1 in version 1, not in version 2.",
    );
    expect(noGeneSentence("TP53", [], "human")).toBe("The human data has no such gene ID.");
  });
});
