// The home's path in hand (lib/hero/course.ts, pathNote.ts): what lies at a point of it, and what is said of that.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { HistoryResponse, ReleasesResponse } from "../src/api/types";
import { placeNear, placeOf, type Place } from "../src/lib/hero/course";
import { historyFrom, type History, type Written } from "../src/lib/hero/histories";
import { notePlace } from "../src/lib/hero/notePlace";
import { pathNote } from "../src/lib/hero/pathNote";
import { drawnOf, onDisc } from "../src/lib/hero/pathWords";
import { discOf, ringsOf } from "../src/lib/hero/rings";
import type { ReleaseDates } from "../src/lib/releaseDates";
import { description, fixture } from "./fixtures";

const read = (name: string): unknown => JSON.parse(fixture("homo_sapiens", name).raw);
const model = ringsOf(read("history") as HistoryResponse, description("homo_sapiens"));
const dates: ReleaseDates = new Map((read("releases") as ReleasesResponse).releases.map((r) => [r.release, r]));
const disc = discOf(model, 378);
const on = onDisc(model, disc, (release) => dates.get(release)?.year ?? null);
const { histories } = JSON.parse(
  readFileSync(new URL("../src/generated/histories/homo_sapiens.json", import.meta.url), "utf8"),
) as { histories: Written[] };
const all = histories.map(historyFrom);
const said = (h: History, place: Place | null) => (place ? pathNote(h, place, dates) : null);

/** A gene renamed at 76, of one ID in two versions. */
const renamed: History = {
  identifier: "OLD",
  form: "symbol",
  release: 48,
  lanes: [
    {
      gene: "ENSG1",
      from: 48,
      to: 116,
      by: "recorded",
      answer: true,
      versions: [
        [48, 1],
        [90, 2],
      ],
      names: [
        [48, "OLD"],
        [76, "NEW"],
      ],
    },
  ],
  turns: [],
};
/** An ID that split at 76, of which one part ended after 90. */
const split: History = {
  identifier: "P1",
  form: "uniprot",
  release: 60,
  lanes: [
    { gene: "ENSG1", from: 60, to: 75, by: "recorded", answer: false, versions: [[60, 3]], names: [[60, "A"]] },
    { gene: "ENSG2", from: 76, to: 116, by: "recorded", answer: true, versions: [[76, 1]], names: [[76, "B"]] },
    { gene: "ENSG3", from: 76, to: 116, by: "recorded", answer: true, versions: [[76, 1]], names: [] },
  ],
  turns: [
    { from: 0, to: 1, left: 75, entered: 76, by: "recorded", split: true, merged: false },
    { from: 0, to: 2, left: 75, entered: 76, by: "recorded", split: true, merged: false },
  ],
};

describe("the path in hand", () => {
  it("says the gene there: its name, its ID with the version, the release, and how long it had that name", () => {
    const { course } = drawnOf(renamed, on);
    expect(said(renamed, placeOf(course, renamed, 100))).toEqual({
      title: "NEW",
      lines: ["ENSG1.2", "Release 100, Apr 2020", "Named so since 2014"],
    });
    expect(said(renamed, placeOf(course, renamed, 60))?.lines).toEqual([
      "ENSG1.1",
      "Release 60, Nov 2010",
      "Named so until 2014",
    ]);
    expect(said(renamed, placeOf(course, renamed, 76))).toEqual({
      title: "OLD becomes NEW",
      lines: ["ENSG1.1", "Release 76, Aug 2014"],
    });
  });

  it("says where the identifier is read, and what it is now", () => {
    const { course } = drawnOf(renamed, on);
    expect(said(renamed, placeOf(course, renamed, 48))).toEqual({
      title: "OLD",
      lines: ["Read here: the symbol of ENSG1.", "Release 48, Dec 2007"],
    });
    expect(said(renamed, placeOf(course, renamed, 116))).toEqual({
      title: "NEW",
      lines: ["ENSG1.2", "What OLD is now.", "Release 116, Jun 2026"],
    });
    const of = drawnOf(split, on).course;
    expect(said(split, placeOf(of, split, 60))?.lines[0]).toBe("Read here: a UniProt accession of A (ENSG1).");
  });

  it("says at a turn what Ensembl's record says, with every ID it leads to", () => {
    const { course } = drawnOf(split, on);
    expect(said(split, placeOf(course, split, 76))).toEqual({
      title: "Split",
      lines: ["Ensembl’s record splits A (ENSG1) into B (ENSG2) and ENSG3.", "Release 76, Aug 2014"],
    });
  });

  it("says at a merge, a new ID and a way of transcripts who came to whom", () => {
    const moved = (turn: Partial<History["turns"][number]>): string | undefined => {
      const history: History = {
        ...split,
        lanes: split.lanes.slice(0, 2),
        turns: [{ from: 0, to: 1, left: 75, entered: 76, by: "recorded", split: false, merged: false, ...turn }],
      };
      return said(history, placeOf(drawnOf(history, on).course, history, 76))?.lines[0];
    };
    expect(moved({ merged: true })).toBe("Ensembl’s record joins A (ENSG1) and other IDs in B (ENSG2).");
    expect(moved({ split: true })).toBe("Ensembl’s record splits A (ENSG1) into B (ENSG2) and other IDs.");
    expect(moved({})).toBe("Ensembl’s record passes A (ENSG1) to B (ENSG2).");
    expect(moved({ by: "transcripts" })).toBe("The transcripts of A (ENSG1) went on in B (ENSG2).");
  });

  it("is taken within a reach, its marks before the line beside them, and not beyond", () => {
    const { course } = drawnOf(renamed, on);
    const mark = placeOf(course, renamed, 76);
    if (!mark) throw new Error("no mark");
    expect(placeNear(course, mark.x + 6, mark.y - 5, 16)).toBe(mark);
    expect(placeNear(course, mark.x + 6, mark.y - 30, 16)).not.toBe(mark);
    expect(placeNear(course, mark.x + 17, mark.y, 16)).toBeNull();
  });

  it.each([179, 378])(
    "of every history, on a disc of %i px, can be taken at each of its strokes and says something",
    (outer) => {
      const at = onDisc(model, discOf(model, outer), () => 2014);
      for (const h of all) {
        const { course } = drawnOf(h, at);
        for (const { x, y } of course.strands)
          x.forEach((px, i) => {
            const place = placeNear(course, px, y[i] ?? 0, 16);
            const note = said(h, place);
            expect(note?.title, `${h.identifier} at ${String(i)}`).toBeTruthy();
            expect(
              note?.lines.every((line) => line && !/undefined|null/.test(line)),
              h.identifier,
            ).toBe(true);
          });
      }
    },
  );

  it.each([
    [230, 340],
    [230, 378],
    [280, 520],
  ])("has its note, %i px wide, beside it on a disc of %i px, and never over a name", (width, outer) => {
    const size = { width, height: 112 };
    const sheet = discOf(model, outer);
    const at = onDisc(model, sheet, () => 2014);
    let [marks, hidden] = [0, 0];
    for (const h of all) {
      const { places } = drawnOf(h, at).course;
      for (const place of places) {
        const corner = notePlace(place, size, sheet, places);
        if (!corner) throw new Error(`${h.identifier}: no place`);
        const { x, y } = corner;
        // Not past the edge, where the answers stand, nor over the middle, where the identifier does, nor the point.
        const far = Math.hypot(Math.max(-x, x + width), Math.max(-y, y + size.height));
        expect(far, h.identifier).toBeLessThan(outer);
        const near = Math.hypot(Math.max(x, 0, -x - width), Math.max(y, 0, -y - size.height));
        expect(near, h.identifier).toBeGreaterThanOrEqual(sheet.hub);
        const over = (p: Place) => p.x > x && p.x < x + width && p.y > y && p.y < y + size.height;
        expect(over(place), h.identifier).toBe(false);
        marks += places.filter((p) => p.mark).length;
        hidden += places.filter((p) => p.mark && over(p)).length;
      }
    }
    expect(hidden / marks).toBeLessThan(0.03);
  });

  it("has no place beside it on a small disc, whose lower half is free", () => {
    const sheet = discOf(model, 179);
    const { course } = drawnOf(
      renamed,
      onDisc(model, sheet, () => 2014),
    );
    for (const place of course.places)
      expect(notePlace(place, { width: 230, height: 112 }, sheet, course.places)).toBeNull();
  });
});
