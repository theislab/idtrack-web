// What About and the menu of organisms state, from the files they are made of: IDTrack's list of organisms and its release
// (scripts/idtrack-docs.ts), and the people.
import { describe, expect, it } from "vitest";
import { releaseOf, supportedOrganisms } from "../scripts/idtrack-docs";
import idtrack from "../src/generated/idtrack.json" with { type: "json" };
import { comingOrganisms, commonName } from "../src/lib/organismNames";
import { comingInWords } from "../src/lib/site/coming";
import { PEOPLE } from "../src/lib/site/people";

const TABLE = `Supported organisms
-------------------

.. list-table::
   :header-rows: 1

   * - Organism
     - Identifiers
   * - Human
     - \`\`"homo_sapiens"\`\`, \`\`"human"\`\`
   * - Grey mouse lemur
     - \`\`"microcebus_murinus"\`\`

Next
----
`;
const CATALOGUE = JSON.stringify({
  graphs: [{ organism: "homo_sapiens", first_release: 48, snapshot_release: 116 }],
});

describe("the organisms IDTrack supports", () => {
  it("are read from its documentation's table, with the released graph of each that has one", () => {
    expect(supportedOrganisms(TABLE, CATALOGUE)).toEqual([
      { organism: "homo_sapiens", name: "Human", graph: { first: 48, last: 116 } },
      { organism: "microcebus_murinus", name: "Grey mouse lemur", graph: null },
    ]);
  });

  it("are coming where this server does not hold them, in the list's order", () => {
    const all = idtrack.organisms.map((o) => o.organism);
    expect(comingOrganisms([]).map((o) => o.organism)).toEqual(all);
    const [first = "", second = "", ...rest] = all;
    expect(comingOrganisms([{ organism: second }, { organism: first }]).map((o) => o.organism)).toEqual(rest);
    expect(comingOrganisms(idtrack.organisms)).toEqual([]);
  });

  it("are said in a sentence, by the release their data begin at", () => {
    const words = comingInWords([{ organism: "homo_sapiens" }]);
    expect(words).toMatch(/^The Python package also has mouse/);
    expect(words).toMatch(/They come to this site soon\.$/);
    for (const o of idtrack.organisms.slice(1)) expect(words).toContain(commonName(o.organism));
    // One release is named once, the earliest first.
    const releases = [...words.matchAll(/release (\d+)/g)].map(([, n]) => Number(n));
    expect(releases).toEqual([...new Set(idtrack.organisms.slice(1).map((o) => o.graph.first))].sort((a, b) => a - b));
    // Where the server's own list is not here, all of them stand, and none is promised.
    expect(comingInWords([])).toMatch(/^The Python package has human.*\.$/);
    expect(comingInWords([])).not.toContain("soon");
    expect(comingInWords(idtrack.organisms)).toBe("");
  });

  it("each have a common name, as a sentence writes it", () => {
    for (const o of idtrack.organisms) expect(commonName(o.organism)?.toLowerCase()).toBe(o.name.toLowerCase());
  });
});

describe("IDTrack's release", () => {
  it("is the first of the page of changes", () => {
    expect(
      releaseOf("Changes\n=======\n\n1.2.3 (2030-01-02)\n------------------\n\n1.2.2 (2029-01-01)\n---\n"),
    ).toEqual({
      version: "1.2.3",
      date: "2030-01-02",
    });
    expect(() => releaseOf("Changes\n=======\n")).toThrow("no version");
  });
});

describe("the people", () => {
  it("are each named once", () => {
    expect(PEOPLE.length).toBeGreaterThan(0);
    expect(new Set(PEOPLE.map((p) => p.name)).size).toBe(PEOPLE.length);
  });
});
