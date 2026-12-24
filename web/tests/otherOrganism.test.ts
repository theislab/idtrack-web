// An identifier the server says is another organism's: what it is, and what the site says of it where the server holds
// that organism's graph and where it does not.
import { describe, expect, it } from "vitest";
import { byOrganism, convertsWords, idKind, othersWords, otherOrganismId } from "../src/lib/otherOrganism";

describe("an Ensembl ID of another organism", () => {
  const answer = (query_id: string, other_organism: string | null) => ({ query_id, other_organism });

  it("is told by the answer, never by the page: the form alone claims nothing", () => {
    expect(otherOrganismId(answer("ENSMUSG00000059552", "mus_musculus"))).toEqual({
      organism: "mus_musculus",
      feature: "gene",
    });
    expect(otherOrganismId(answer("ENSMUSG00000059552", null))).toBeNull();
  });

  it("is a gene, a transcript, a protein or an exon, with a version, in any letter case", () => {
    const featureOf = (text: string) => otherOrganismId(answer(text, "mus_musculus"))?.feature;
    expect(featureOf("ENSMUST00000108658.10")).toBe("transcript");
    expect(featureOf("ensmusp00000104298")).toBe("protein");
    expect(featureOf(" ENSMUSE00000000001 ")).toBe("exon");
  });

  it("is said in words", () => {
    expect(idKind("mus_musculus", "gene")).toBe("mouse gene ID");
    expect(idKind("macaca_fascicularis", null)).toBe("cynomolgus macaque Ensembl ID");
    expect(convertsWords([])).toBeNull();
    expect(convertsWords(["homo_sapiens"])).toBe("This site converts human identifiers for now.");
    expect(convertsWords(["homo_sapiens", "mus_musculus", "sus_scrofa"])).toBe(
      "This site converts human, mouse and pig identifiers for now.",
    );
  });
});

describe("a list of another organism's IDs", () => {
  const ids = (species: string, letter: string, n: number) =>
    Array.from({ length: n }, (_, i) => `ENS${species}${letter}${String(i + 1).padStart(11, "0")}`);

  it("are told apart by their form, whatever they are IDs of, each organism's with how many, the most first", () => {
    const list = [...ids("MUS", "G", 2), "a", ...ids("SSC", "G", 1), ...ids("MUS", "T", 1), "b"];
    expect(byOrganism(list, "homo_sapiens")).toEqual({
      others: [
        { organism: "mus_musculus", count: 3 },
        { organism: "sus_scrofa", count: 1 },
      ],
      own: ["a", "b"],
    });
    expect(byOrganism(ids("", "G", 3), "mus_musculus")).toEqual({
      others: [{ organism: "homo_sapiens", count: 3 }],
      own: [],
    });
  });

  it("are none among the data's own IDs, names and nothing", () => {
    for (const [list, organism] of [
      [ids("MUS", "G", 3), "mus_musculus"],
      [["TP53", "RACK1"], "homo_sapiens"],
      [[], "homo_sapiens"],
    ] as const) {
      const by = byOrganism(list, organism);
      expect(by.others).toEqual([]);
      expect(by.own).toBe(list);
      expect(othersWords(by, list.length)).toBe("");
    }
  });

  it("are said to be what they are: all, some, one", () => {
    const said = (list: string[]) => othersWords(byOrganism(list, "homo_sapiens"), list.length);
    expect(said(ids("MUS", "G", 3))).toBe("These are mouse IDs.");
    expect(said(ids("MUS", "G", 1))).toBe("This is a mouse ID.");
    expect(said([...ids("MUS", "G", 3), "a"])).toBe("3 of these are mouse IDs.");
    expect(said([...ids("MUS", "G", 1), "a"])).toBe("1 of these is a mouse ID.");
    expect(said([...ids("MUS", "G", 3), ...ids("SSC", "G", 1), "a"])).toBe(
      "3 of these are mouse IDs and 1 is a pig ID.",
    );
  });
});
