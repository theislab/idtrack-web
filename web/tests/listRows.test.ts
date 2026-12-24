// The shape of a list's row before it is drawn (components/batch/rowShape.ts): the lines its words take beside the rule,
// and on a phone, where the identifier, the gene and its ID share a line for as long as there is room.
import { describe, expect, it } from "vitest";
import { linesIn, shapeOf } from "../src/components/batch/rowShape";
import type { Now } from "../src/lib/list/words";

const gene = (name: string | null, note: string | null = null, id = "ENSG00000204628.14"): Now => ({
  gene: { gene: id, name, official: name !== null, ids: [id] },
  id,
  held: true,
  note,
  warned: note !== null,
});
const DESK = { width: 1232, gutter: 209 };
const HALF = { width: 772, gutter: 200 };
const PHONE = { width: 358, gutter: 0 };
const TIE: Now = { words: "tie: ENSG00000252122, ENSG00000252904 or 4 more", note: null, waits: true };

describe("the shape of a row", () => {
  it("is a line beside the rule, with one more for each line of its words and its note", () => {
    for (const frame of [DESK, HALF]) {
      expect(shapeOf("GNB2L1", null, frame).height).toBe(24);
      expect(shapeOf("GNB2L1", gene("RACK1"), frame).height).toBe(24);
      expect(shapeOf("GNB2L1", gene("RACK1", "your choice, of 2"), frame).height).toBe(42);
      expect(shapeOf("SNORA76", TIE, frame).height).toBe(42);
    }
  });

  it("keeps the identifier, the gene and its ID on one line of a phone while there is room, else gives the ID its own", () => {
    expect(shapeOf("GNB2L1", gene("RACK1"), PHONE)).toEqual({ height: 44, apart: false });
    expect(shapeOf("ENSG00000204628.10", gene("RACK1"), PHONE).apart).toBe(false);
    expect(shapeOf("ENSG00000204628.10", gene("RACK1"), { ...PHONE, width: 288 })).toEqual({ height: 62, apart: true });
    expect(shapeOf("GNB2L1", gene("RACK1", "a note"), PHONE).height).toBe(62);
    // An identifier longer than its part of the line is broken, not cut.
    expect(shapeOf("A".repeat(60), gene("RACK1"), PHONE).height).toBeGreaterThan(62);
  });

  it("breaks a text between its words alone", () => {
    expect(linesIn("one", 1)).toBe(1);
    expect(linesIn("one two three", 1)).toBe(3);
    expect(linesIn("one two three", 1000)).toBe(1);
  });
});
