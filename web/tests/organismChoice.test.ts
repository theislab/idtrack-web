// The organism in view (lib/organismChoice.ts): a name in an address is read as the api reads it, and a change of
// organism keeps the page's question and carries what the new graph holds, saying what it does not carry.
import { describe, expect, it } from "vitest";
import { databaseLabel } from "../src/lib/databases";
import { carried, graphNamed } from "../src/lib/organismChoice";
import { description } from "./fixtures";

const graphs = ["homo_sapiens", "mus_musculus", "sus_scrofa"].map(description);
/** A database a conversion of the human graph can end in that the mouse graph has not. */
const humanOnly = graphs[0]?.final_databases.find((d) => !(graphs[1]?.final_databases ?? []).includes(d)) ?? "none";
/** The short names a server declares (`names` of `GET /organisms`), as the api sends them. */
const names = [
  { organism: "homo_sapiens", aliases: ["human"] },
  { organism: "mus_musculus", aliases: ["mouse"] },
  { organism: "sus_scrofa", aliases: ["pig"] },
];

describe("an organism named in an address", () => {
  it("is the graph the api would answer: its production name in any letter case or with spaces, or a short name", () => {
    for (const name of ["homo_sapiens", "HOMO_SAPIENS", "Homo sapiens", " homo  sapiens ", "human", "Human"])
      expect(graphNamed(name, graphs, names)?.organism, name).toBe("homo_sapiens");
    expect(graphNamed("pig", graphs, names)?.organism).toBe("sus_scrofa");
    // A name the api does not take names no graph (the site's own common names are not the api's short names).
    for (const name of ["nothing", "hsapiens", "homo", "rhesus macaque", ""])
      expect(graphNamed(name, graphs, names), name).toBeUndefined();
    expect(graphNamed(null, graphs, names)).toBeUndefined();
    expect(graphNamed("human", graphs, undefined)).toBeUndefined();
  });
});

describe("a change of organism", () => {
  const mouse = graphs[1];
  const pig = graphs[2];
  if (!mouse || !pig) throw new Error("the fixtures hold the mouse and the pig graphs");
  const asked = new URLSearchParams({
    id: "TP53",
    ask: "names",
    bridges: "false",
    explain: "false",
    from: "50",
    to: "48",
    db: humanOnly,
    gene: "ENSG00000141510.18",
    tab: "decision",
  });

  it("keeps the question, the view and the switches, and a release where the new graph holds it", () => {
    const { kept } = carried(asked, mouse);
    expect(kept).toMatchObject({ id: "TP53", ask: "names", bridges: "false", explain: "false", tab: "decision" });
    expect(kept["from"]).toBe("50");
    expect(kept["to"]).toBe("48");
  });

  it("says what it does not carry: a release the graph lacks, a database it lacks, a gene of the other graph", () => {
    expect(humanOnly).not.toBe("none");
    expect(carried(asked, mouse).dropped).toEqual([databaseLabel(humanOnly), "the gene ENSG00000141510.18"]);
    expect(Math.min(...pig.releases)).toBeGreaterThan(50);
    const toPig = carried(asked, pig);
    expect(toPig.kept["from"]).toBeUndefined();
    expect(toPig.dropped.slice(0, 2)).toEqual(["release 50", "release 48"]);
    expect(toPig.dropped).toContain("the gene ENSG00000141510.18");
    // A database the new graph has is carried.
    const db = mouse.final_databases.find((d) => d !== "ensembl_gene") ?? "";
    expect(carried(new URLSearchParams({ db }), mouse)).toEqual({ kept: { db }, dropped: [] });
  });
});
