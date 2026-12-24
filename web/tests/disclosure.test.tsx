// @vitest-environment jsdom
// The rules the shell's disclosures share: where a card goes (inside the window, below or above its button); the organism
// an Ensembl ID is of; the conversions kept as recent.
import { afterEach, describe, expect, it } from "vitest";
import { placeCard } from "../src/components/v2/placeCard";
import { ensemblSpecies } from "../src/lib/otherOrganism";
import { addRecent, clearRecent, readRecent } from "../src/lib/recent";

afterEach(() => {
  window.localStorage.clear();
});

const phone = { width: 320, height: 568 };

describe("where a card goes", () => {
  it("never past the window's edges, 16 px inside them, whatever the trigger's place", () => {
    // The organism chip at the masthead's right on a phone: a card of 250 px aligned to the trigger's right would run
    // off the left edge (it did: -97 px); it is held inside.
    const chip = { left: 150, right: 240, top: 10, bottom: 46 };
    const at = placeCard(chip, { width: 250, height: 280 }, phone);
    expect(at.left).toBeGreaterThanOrEqual(16);
    expect(at.left + 250).toBeLessThanOrEqual(320 - 16);
    expect(at.top).toBe(54);
    // A trigger at the left edge: the card begins at its left, no further left than the edge.
    expect(placeCard({ left: 4, right: 30, top: 100, bottom: 120 }, { width: 200, height: 100 }, phone).left).toBe(16);
  });

  it("below where it fits, else above, else on the side with more room with its own height", () => {
    const low = { left: 100, right: 120, top: 400, bottom: 420 };
    const above = placeCard(low, { width: 200, height: 200 }, phone);
    expect(above.above).toBe(true);
    expect(above.top).toBe(400 - 8 - 200);
    // A card taller than either side: the larger side, its height that side's room.
    const middle = { left: 100, right: 120, top: 250, bottom: 270 };
    const tall = placeCard(middle, { width: 200, height: 480 }, phone);
    expect(tall).toMatchObject({ top: 270 + 8, maxHeight: 568 - 270 - 8 - 16, above: false });
    // No side with room for a card at all (a short window): the window's height, from its top.
    const squeezed = placeCard(
      { left: 0, right: 20, top: 100, bottom: 140 },
      { width: 200, height: 300 },
      { width: 320, height: 256 },
    );
    expect(squeezed).toMatchObject({ top: 16, maxHeight: 256 - 32 });
  });
});

describe("the species part of an Ensembl ID", () => {
  it("is read in a gene, a transcript, a protein, and in no other text", () => {
    expect(ensemblSpecies("ENSSSCG00000038317")).toBe("ENSSSC");
    expect(ensemblSpecies("ENSG00000141510.20")).toBe("ENS");
    expect(ensemblSpecies("ENSMUST00000000001")).toBe("ENSMUS");
    expect(ensemblSpecies("TP53")).toBeNull();
  });
});

describe("the conversions kept as recent", () => {
  it("keeps the last five, newest first, each once, until cleared", () => {
    for (let i = 0; i < 7; i++)
      addRecent({ organism: "homo_sapiens", identifier: `ID${i}`, from: null, to: null, db: null });
    addRecent({ organism: "homo_sapiens", identifier: "ID4", from: null, to: null, db: null });
    expect(readRecent().map((r) => r.identifier)).toEqual(["ID4", "ID6", "ID5", "ID3", "ID2"]);
    clearRecent();
    expect(readRecent()).toEqual([]);
    window.localStorage.setItem("idtrack-recent", "{not json");
    expect(readRecent()).toEqual([]);
  });
});
