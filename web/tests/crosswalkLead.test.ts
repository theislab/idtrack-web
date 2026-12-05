// The generator's reading of IDTrack's first sentence of its crosswalks page (`crosswalks` of
// src/generated/idtrack_docs.json), which the Build tab's row of crosswalk files quotes.
import { describe, expect, it } from "vitest";
import { crosswalksLeadOf } from "../scripts/idtrack-docs.ts";

describe("IDTrack's first sentence of its crosswalks page", () => {
  it("is read under the page's title, its roles as plain code", () => {
    const rst = [
      ".. _crosswalks:",
      "",
      "===========================",
      "A Whole Release, as a Table",
      "===========================",
      "",
      "A reader needs one table: every gene id of a release. :py:meth:`idtrack.API.crosswalk` writes it.",
      "",
      "An example",
      "----------",
      "",
      "Text.",
    ].join("\n");
    expect(crosswalksLeadOf(rst)).toEqual({
      title: "A Whole Release, as a Table",
      text: "A reader needs one table: every gene id of a release.",
    });
    expect(() => crosswalksLeadOf("no title here")).toThrow(/no title/);
  });
});
