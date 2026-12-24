// The organism in view (lib/organismChoice.ts): a name in an address is read as the api reads it, and a change of
// organism keeps the page's question and carries what the new graph holds, saying what it does not carry.
import { describe, expect, it } from "vitest";
import { unpinned } from "../src/lib/convertParameters";
import { databaseLabel } from "../src/lib/databases";
import { carried, carriedTarget, graphNamed } from "../src/lib/organismChoice";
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

describe("what the page wrote into an answer's address", () => {
  const human = { content_digest: "0c48a186f46a".padEnd(64, "0"), snapshot_release: 116 };
  const left = (search: string) => unpinned(new URLSearchParams(search), human).toString();

  it("is taken out: the graph, and its last release as the target", () => {
    expect(left("id=TP53&from=75&to=116&graph=0c48a186f46a")).toBe("id=TP53&from=75");
  });

  it("leaves what a person asked: another target, a target without a graph, the target of another graph", () => {
    expect(left("id=TP53&to=80&graph=0c48a186f46a")).toBe("id=TP53&to=80");
    expect(left("id=TP53&to=116")).toBe("id=TP53&to=116");
    expect(left("id=TP53&to=116&graph=ffffffffffff")).toBe("id=TP53&to=116");
  });
});

describe("a change of organism", () => {
  const mouse = graphs[1];
  const pig = graphs[2];
  if (!mouse || !pig) throw new Error("the fixtures hold the mouse and the pig graphs");
  const asked = new URLSearchParams({
    id: "TP53",
    inference: "false",
    from: "50",
    to: "48",
    db: humanOnly,
  });

  it("keeps the question and its switch, and a release where the new graph holds it", () => {
    const { kept } = carried(asked, mouse);
    expect(kept).toMatchObject({ id: "TP53", inference: "false" });
    expect(kept["from"]).toBe("50");
    expect(kept["to"]).toBe("48");
  });

  it("carries where the identifier is read: infer on every graph, a range of releases where the new graph holds both ends", () => {
    expect(carried(new URLSearchParams({ from: "infer" }), pig)).toEqual({ kept: { from: "infer" }, dropped: [] });
    const [first, second] = pig.releases.slice(-2);
    const range = `${String(first)}-${String(second)}`;
    expect(carried(new URLSearchParams({ from: range }), pig)).toEqual({ kept: { from: range }, dropped: [] });
    expect(Math.min(...pig.releases)).toBeGreaterThan(48);
    expect(carried(new URLSearchParams({ from: "48-50" }), pig).kept["from"]).toBeUndefined();
  });

  it("says what it does not carry: a release the graph lacks, a database it lacks", () => {
    expect(humanOnly).not.toBe("none");
    expect(carried(asked, mouse).dropped).toEqual([databaseLabel(humanOnly)]);
    expect(Math.min(...pig.releases)).toBeGreaterThan(50);
    const toPig = carried(asked, pig);
    expect(toPig.kept["from"]).toBeUndefined();
    expect(toPig.dropped.slice(0, 2)).toEqual(["release 50", "release 48"]);
    // A database the new graph has is carried.
    const db = mouse.final_databases.find((d) => d !== "ensembl_gene") ?? "";
    expect(carried(new URLSearchParams({ db }), mouse)).toEqual({ kept: { db }, dropped: [] });
  });

  it("carries a target database only where the new graph holds it at the release the question reads", () => {
    // The new graph holds release 48 and holds the database, but not the database at 48 (the api's `final-databases`
    // at that release leaves it out): the question would be refused, so the database is dropped and named.
    const db = mouse.final_databases.find((d) => d !== "ensembl_gene") ?? "";
    expect(mouse.releases).toContain(48);
    const search = new URLSearchParams({ id: "TP53", to: "48", db });
    expect(carriedTarget(search, mouse)).toBe(48);
    const atRelease = mouse.final_databases.filter((d) => d !== db);
    expect(carried(search, mouse, atRelease)).toEqual({
      kept: { id: "TP53", to: "48" },
      dropped: [databaseLabel(db)],
    });
    // Held there too: carried.
    expect(carried(search, mouse, mouse.final_databases).kept["db"]).toBe(db);
    // A release the new graph lacks is not read: the question reads the graph's last.
    expect(carriedTarget(new URLSearchParams({ to: "20" }), mouse)).toBeNull();
    expect(carriedTarget(new URLSearchParams({}), mouse)).toBeNull();
  });
});
