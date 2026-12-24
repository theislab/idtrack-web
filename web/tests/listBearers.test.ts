// Whose a name of a list was: the bar of its row, the way on from it and its words tell the releases of its gene from
// those of another.
import { describe, expect, it } from "vitest";
import type { ConversionResult } from "../src/api/types";
import { laneMarks } from "../src/components/batch/laneMarks";
import { releaseScale } from "../src/components/figure/releases";
import type { Run } from "../src/lib/list/date";
import { answeredOf, stretchesIn } from "../src/lib/list/outcome";
import { elsewhereWords, runsWords, sinceOf } from "../src/lib/list/plate";
import { knowSentences, nowOf } from "../src/lib/list/words";
import { answers } from "./lives";
import { bearer, certainty, gift, had, listRun, result } from "./listResults";

const SPAN = { first: 48, last: 116 };
const SCALE = { ...releaseScale([48, 116], 0, 690), x: (r: number) => (r - 48) * 10, step: 10 };
/** A clone's name: of one gene, then of a second for two releases, of the first again, and at last of a third. */
const FOUND: Run[] = [
  [55, 65],
  [67, 88],
  [97, 103],
];
const clone = (over: Partial<ConversionResult> = {}) =>
  result("AC1.4", [["ENSG1.1", "LINC1"]], {
    answer_read: ["ENSG1.1"],
    certainty: certainty("noted", ["last_seen", "another_gene_then"]),
    had_by: had(
      bearer("ENSG1", [
        gift("symbol", [
          [55, 55],
          [58, 65],
          [67, 88],
        ]),
      ]),
      bearer("ENSG2", [gift("symbol", [[56, 57]])], ["ENSG2.7"]),
      bearer("ENSG3", [gift("symbol", [[97, 103]])], ["ENSG3.2"]),
    ),
    ...over,
  });

describe("the bar of a name that was another gene's for a while", () => {
  const row = answeredOf(clone());
  const { own, others, whose } = stretchesIn(FOUND, row, {});

  it("has the releases of its gene apart from another's", () => {
    expect(own).toEqual([
      [55, 55],
      [58, 65],
      [67, 88],
    ]);
    expect(others).toEqual([
      [56, 57],
      [97, 103],
    ]);
    expect(elsewhereWords(whose, "AC1.4")).toBe("At releases 56 to 57 AC1.4 meant ENSG2; at 97 to 103 for ENSG3.");
    expect(runsWords(own, SPAN, others)).toBe("in 55, 58 to 65, 67 to 88; another gene’s in 56 to 57, 97 to 103");
  });

  it("leads on in blue from where its gene lost the name, and not from the end of another's", () => {
    expect(sinceOf(own, row, 116)).toEqual({ from: 88.5, to: 116 });
  });

  it("is drawn hollow over another's releases and filled over its gene's, at the height of one bar", () => {
    const marks = laneMarks({ own, others }, SCALE, 20, 8);
    const of = (role: string) => marks.flatMap((m) => (m.type === "rect" && m.role === role ? [m] : []));
    expect(of("lane").map((m) => [m.x, m.width])).toEqual(own.map(([a, b]) => [(a - 48) * 10 - 5, (b - a + 1) * 10]));
    // The stroke of an outline stays inside its releases.
    expect(of("lane-other").map((m) => [m.x - 0.5, m.width + 1])).toEqual(
      others.map(([a, b]) => [(a - 48) * 10 - 5, (b - a + 1) * 10]),
    );
    expect(new Set(of("lane-other").map((m) => m.height + 1))).toEqual(new Set(of("lane").map((m) => m.height)));
  });

  it("tells the IDs of one other gene as one", () => {
    const row = answeredOf(
      result("PS2", [["ENSG1.1", "PS2"]], {
        answer_read: ["ENSG1.1"],
        symbols: { "ENSG1.1": "PS2", "ENSG4.1": "PS1" },
        had_by: had(
          bearer("ENSG7", [gift("symbol", [[55, 57]])], ["ENSG4.1"]),
          bearer("ENSG8", [gift("symbol", [[58, 60]])], ["ENSG4.1"]),
        ),
      }),
    );
    expect(elsewhereWords(stretchesIn(FOUND, row, {}).whose, "PS2")).toBe("At releases 55 to 60 PS2 meant PS1.");
  });

  it("is of the gene a person chose, once one is", () => {
    const tied = answeredOf(
      clone({
        ...result("AC1.4", [
          ["ENSG1.1", "LINC1"],
          ["ENSG3.2", "LINC3"],
        ]),
        had_by: clone().had_by,
        answer_read: ["ENSG1.1", "ENSG3.2"],
      }),
    );
    expect(stretchesIn(FOUND, tied, {}).others).toEqual([[56, 57]]);
    const chosen = stretchesIn(FOUND, tied, { "AC1.4": "ENSG3.2" });
    expect(chosen.own).toEqual([[97, 103]]);
    expect(chosen.whose).toEqual([
      {
        called: "LINC1",
        runs: [
          [55, 55],
          [58, 65],
          [67, 88],
        ],
      },
      { called: "ENSG2", runs: [[56, 57]] },
    ]);
  });

  it("tells it of an answer that is settled too, from the releases the api gives beside it", () => {
    const settled = answeredOf(
      result("OLD", [["ENSG1.1", "NEW"]], {
        answer_read: ["ENSG1.1"],
        other_meanings: [{ databases: ["HGNC Symbol"], releases: [60, 61, 62], named: ["ENSG9"], genes: ["ENSG9.4"] }],
      }),
    );
    expect(stretchesIn([[55, 80]], settled, {})).toEqual({
      own: [
        [55, 59],
        [63, 80],
      ],
      others: [[60, 62]],
      whose: [{ called: "ENSG9", runs: [[60, 62]] }],
    });
  });

  it("is green where another ID of the same gene had it, on another version of its place", () => {
    const ids = answeredOf(
      result("UB", [["ENSG1.1", "UB"]], {
        answer_read: ["ENSG1.1"],
        symbols: { "ENSG1.1": "UB", "ENSG5.1": "UB" },
        other_meanings: [{ databases: ["HGNC Symbol"], releases: [55, 56], named: ["ENSG5"], genes: ["ENSG5.1"] }],
      }),
    );
    expect(stretchesIn(FOUND, ids, {})).toEqual({ own: FOUND, others: [], whose: [] });
  });

  it("is green all along where every release is its gene's, and before its answer has come", () => {
    const plain = answeredOf(result("RACK1", [["ENSG1.1", "RACK1"]]));
    for (const one of [plain, null]) expect(stretchesIn(FOUND, one, {})).toEqual({ own: FOUND, others: [], whose: [] });
    expect(elsewhereWords([], "RACK1")).toBe("");
  });
});

describe("the words of the other genes of a name", () => {
  const aside = (one: ConversionResult) => {
    const run = listRun([one]);
    const row = run.answers.get(one.query_id);
    return row ? nowOf(row, run).note : null;
  };

  it("stand in the row beside what else there is to know, and name the gene", () => {
    expect(aside(clone())).toBe("last seen at release 75 · also once the symbol of 2 other genes");
    const today = result("ONE1", [["ENSG1.1", "ONE1"]], {
      read_at: { first: 116, last: 116 },
      read_at_given: null,
      answer_read: ["ENSG1.1"],
      certainty: certainty("noted", ["another_gene_today"]),
      had_by: had(
        bearer("ENSG1", [gift("symbol", [[48, 116]])], ["ENSG1.1"]),
        bearer("ENSG2", [gift("synonym", [[50, 116]])], ["ENSG2.7"]),
      ),
      symbols: { "ENSG1.1": "ONE1", "ENSG2.7": "TWO2" },
    });
    expect(aside(today)).toBe("also a name of TWO2");
    expect(knowSentences(answeredOf(today)).join(" ")).toMatch(/^Also a name of TWO2\. .+/);
    // Of a list that gives a release, whether that gene had it there.
    expect(aside({ ...today, read_at_given: { first: 60, last: 60 } })).toBe("also a name of TWO2, at release 60 too");
  });

  it("fill the file for every answer that is noted, with all that the row says of it", () => {
    const [also = "", last = ""] = knowSentences(answeredOf(clone()));
    expect(also).toMatch(/^Also once the symbol of 2 other genes\. .+/);
    expect(last).toBe("Last seen at release 75.");
    // A number that OMIM can have given too names no other gene.
    const number = result("114548", [["ENSG1.1", "NLRP3"]], { certainty: certainty("noted", ["other_number"]) });
    expect(aside(number)).toBe("can be a number of OMIM too");
    expect(knowSentences(answeredOf(number))).toEqual(["Can be a number of OMIM too."]);
    expect(knowSentences(answeredOf(result("RACK1", [["ENSG1.1", "RACK1"]])))).toEqual([]);
  });

  it("leave no recorded answer that is noted without its words, in the row or in the file, and say none twice", () => {
    const noted = answers.filter(([, one]) => one.certainty?.code === "noted");
    expect(noted.length).toBeGreaterThan(20);
    for (const [name, one] of noted) {
      const row = answeredOf(one);
      // That a gene ID was replaced its row shows, which has another ID; and one gene with several IDs, which it counts.
      const reasons = one.certainty?.because.join() ?? "";
      const shown = (reasons === "replaced" && row.kind === "moved") || (row.best[0]?.ids.length ?? 0) > 1;
      if (!shown) expect(aside(one), `${name}: ${one.query_id}, ${reasons}`).toBeTruthy();
      const said = knowSentences(row);
      expect(said, name).not.toEqual([]);
      const leads = said.map((sentence) => sentence.split(". ")[0]?.replace(/\.$/, ""));
      expect(new Set(leads).size, `${name}: ${said.join(" ")}`).toBe(leads.length);
    }
  });
});
