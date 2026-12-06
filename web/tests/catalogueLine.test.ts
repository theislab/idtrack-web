// The Explore page's line of what IDTrack publishes beside what this server serves (lib/explore/catalogue.ts).
import { describe, expect, it } from "vitest";
import { catalogueLine } from "../src/lib/explore/catalogue";

const graph = (organism: string, served: boolean) => ({ organism, snapshot_release: 116, served });

describe("the catalogue's line", () => {
  it("counts the organisms served of those the catalogue publishes", () => {
    const catalogue = [graph("danio_rerio", false), graph("homo_sapiens", true), graph("sus_scrofa", true)];
    expect(catalogueLine({ catalogue }, ["homo_sapiens", "sus_scrofa"])).toStrictEqual({
      served: 2,
      published: 3,
      others: ["danio_rerio"],
    });
  });

  it("is not drawn where the catalogue names nothing beyond what is served, or is not known", () => {
    expect(catalogueLine({ catalogue: [] }, ["sus_scrofa"])).toBeNull();
    expect(catalogueLine({ catalogue: [graph("sus_scrofa", true)] }, ["sus_scrofa"])).toBeNull();
    expect(catalogueLine(null, ["sus_scrofa"])).toBeNull();
  });
});
