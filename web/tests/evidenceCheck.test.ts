// The Evidence tab's check of an answer's evidence (lib/evidenceCheck.ts): its request from the Convert page's query,
// and the line it writes of IDTrack's answer.
import { describe, expect, it } from "vitest";
import { evidenceCheckLine, evidenceCheckQuery } from "../src/lib/evidenceCheck";
import { groupedInteger } from "../src/lib/numbers";

describe("the check's request", () => {
  it("is the conversion's query without the path", () => {
    expect(
      evidenceCheckQuery({ identifier: "ENSG1", to_release: 116, from_release: null, explain: true }, 3),
    ).toStrictEqual({ identifier: "ENSG1", to_release: 116, from_release: null });
  });

  it("is not asked for an answer without rows of evidence, or a query without an identifier", () => {
    expect(evidenceCheckQuery({ identifier: "ENSG1" }, 0)).toBeNull();
    expect(evidenceCheckQuery({ to_release: 116 }, 2)).toBeNull();
  });
});

describe("the check's line", () => {
  it("counts the rows found again", () => {
    expect(evidenceCheckLine({ rows: 1, problems: [] })).toStrictEqual({
      found: true,
      rows: "its one row of evidence was",
      problems: [],
    });
    expect(evidenceCheckLine({ rows: 1204, problems: [] }).rows).toBe(
      `all ${groupedInteger(1204)} of its rows of evidence were`,
    );
  });

  it("gives IDTrack's sentences as written where something was not found again", () => {
    const problems = ["A row was not found again."];
    expect(evidenceCheckLine({ rows: 4, problems })).toMatchObject({ found: false, problems });
  });
});
