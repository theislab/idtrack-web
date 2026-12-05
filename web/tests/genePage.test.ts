// A gene id's page: its address (lib/genePage.ts, lib/routes.ts), and what it draws and writes of the api's answer.
// The answer is IDTrack's `gene_page` of the cut graph's gene (fixtures/gene_life_cut.json, the end-to-end data's
// `gene`): two versions, two ids before it at one release step across an assembly, two after it at another.
import { describe, expect, it } from "vitest";
import type { GeneLife } from "../src/api/types";
import {
  geneAsked,
  geneHref,
  geneSummary,
  geneView,
  isGeneId,
  listedText,
  rangesText,
  versionRows,
  versionSuffix,
} from "../src/lib/genePage";
import { routeOf } from "../src/lib/routes";
import { pageNameOf } from "../src/lib/title";
import cut from "./fixtures/gene_life_cut.json" with { type: "json" };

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
    expect(versionSuffix("ENSSSCG00000029247.2")).toBe(".2");
  });

  it("is linked from Ensembl gene ids only", () => {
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
    // Text of the address that is no gene id never names the tab.
    expect(pageNameOf("/organisms/pig/genes/anything")).toBe("A gene");
  });
});

describe("what the page shows of an answer", () => {
  const view = geneView(life);

  it("draws the id's run, its versions and its retirement", () => {
    expect(view.gene).toBe("ENSSSCG00000029247");
    expect(view.runs).toEqual([[67, 89]]);
    expect(view.retired).toBe(90);
    expect(view.versions).toEqual([
      { gene: "ENSSSCG00000029247.1", runs: [[67, 68]] },
      { gene: "ENSSSCG00000029247.2", runs: [[69, 89]] },
    ]);
    // The new version on its own thread, within one assembly.
    expect(view.own.map(({ old, next, kind, crossing }) => ({ old, next, kind, crossing }))).toEqual([
      { old: 68, next: 69, kind: "version", crossing: false },
    ]);
  });

  it("meets the links of one release step at one knot: a split and merge's disc, framed across assemblies", () => {
    expect(
      view.fans.map(({ side, old, next, kind, crossing, links }) => ({
        side,
        old,
        next,
        kind,
        crossing,
        n: links.length,
      })),
    ).toEqual([
      { side: "before", old: 66, next: 67, kind: "event", crossing: true, n: 2 },
      { side: "after", old: 89, next: 90, kind: "event", crossing: true, n: 2 },
    ]);
    const before = view.fans[0]?.links[0];
    expect(before).toMatchObject({
      other: "ENSSSCG00000012809.1",
      otherStable: "ENSSSCG00000012809",
      own: "ENSSSCG00000029247.1",
    });
    expect(view.others).toEqual([
      { id: "ENSSSCG00000012809", side: "before" },
      { id: "ENSSSCG00000012819", side: "before" },
      { id: "ENSSSCG00000031635", side: "after" },
      { id: "ENSSSCG00000040321", side: "after" },
    ]);
  });

  it("writes its head line, its sentence and its versions' rows", () => {
    expect(listedText(life, 115)).toBe("listed at releases 67–89; no longer from 90");
    expect(listedText({ ...life, retired: null, active: [[80, 115]] }, 115)).toBe(
      "listed at releases 80–115, the graph's last 115 among them",
    );
    expect(listedText({ ...life, active: [[80, 80]] }, 115)).toBe("listed at release 80; no longer from 90");
    expect(geneSummary(life, view)).toBe(
      "ENSSSCG00000029247 is listed at releases 67–89, no longer from 90, in 2 versions; 2 gene ids passed into it and " +
        "it passed to 2 gene ids in Ensembl's history.",
    );
    expect(
      rangesText([
        [62, 75],
        [80, 80],
      ]),
    ).toBe("62–75, 80");
    expect(versionRows(life).map((r) => [r.gene, r.active, r.place?.region ?? null])).toEqual([
      ["ENSSSCG00000029247.1", "67–68", "X"],
      ["ENSSSCG00000029247.2", "69–89", "X"],
    ]);
  });

  it("groups no links where Ensembl records none", () => {
    const plain = geneView({ ...life, before: [], after: [], within: [], retired: null });
    expect(plain.fans).toEqual([]);
    expect(plain.others).toEqual([]);
    expect(geneSummary({ ...life, before: [], after: [], retired: null }, plain)).toContain(
      "no other gene id passed into it and it passed to no other gene id",
    );
  });
});
