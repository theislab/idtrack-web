// What Method's "Limitations" shows of each limitation of IDTrack's documentation: the row is its lead
// sentence, and opened, its whole section, so that the counts and the examples that size it are one press away.
import { describe, expect, it } from "vitest";
import docs from "../src/generated/idtrack_docs.json";
import { limitationSectionsOf } from "../scripts/idtrack-docs.ts";
import { limitationBody, limitationLead } from "../src/lib/method/limitations";

const items = docs.limitations.items;
/** A limitation by its title, so that a section IDTrack adds before it moves no expectation. */
const titled = (title: string) => {
  const item = items.find((i) => i.title === title);
  if (!item) throw new Error(`no limitation titled ${title}`);
  return item;
};
const body = (title: string) => limitationBody(titled(title)).join(" ");
const FIRST = "Without a release, a string is what it means today";
const AUTHORITY = "A symbol of the name authority can answer another gene";

describe("a limitation's row", () => {
  it("opens to its whole section, with the counts that size it", () => {
    expect(body(FIRST)).toContain("mouse 44 and human 1,096 answers");
    expect(body("A name that another source gives another gene")).toContain("pig 2, mouse 854, human 3,237");
    expect(body("Answers that only a bridge reaches")).toContain("pig 41,718, mouse 323,105, human 1,049,214");
    expect(body("Cross references of other databases travel with an answer and decide nothing")).toContain(
      "90 to 100 %",
    );
    expect(body("What IDTrack reads of an identifier, and what its own database states")).toContain(
      "52.8 % (7,158 of 13,563",
    );
  });

  it("shows the lead on the surface and never again inside, a sentence that goes on going on after an ellipsis", () => {
    for (const item of items) {
      expect(item.paragraphs.length).toBeGreaterThan(0);
      expect(limitationBody(item)[0]?.startsWith(item.lead.replace(/[.?!]$/, ""))).toBe(false);
    }
    expect(
      limitationBody({ lead: "A rule (or two) holds.", paragraphs: ["A rule (or two) holds: of it. More."] }),
    ).toEqual(["… of it. More."]);
    // These two rows keep their condition on the surface; the rest of their sentence opens with them.
    expect(titled(FIRST).lead).toBe(
      "Without a release, a string is what it means today (or at the target release; a string the graph does not hold there is read at the latest release at which it holds), by design.",
    );
    expect(titled(AUTHORITY).lead).toMatch(
      /can answer another gene where Ensembl displays the name for both genes, or for neither, and more databases give the other gene the name\.$/,
    );
    expect(body(FIRST)).toMatch(/^… what it meant at other releases/);
    // A lead whose sentence goes on in its section ends, on its row, with the "…" the section goes on from.
    expect(limitationLead(titled(FIRST))).toBe(
      "Without a release, a string is what it means today (or at the target release; a string the graph does not hold there is read at the latest release at which it holds), by design…",
    );
    expect(limitationLead({ lead: "A rule holds.", paragraphs: ["A rule holds.", "Second."] })).toBe("A rule holds.");
    for (const item of items)
      expect(limitationLead(item).endsWith("…")).toBe(limitationBody(item)[0]?.startsWith("… ") ?? false);
    expect(limitationBody({ lead: "A rule holds.", paragraphs: ["A rule holds.", "Second."] })).toEqual(["Second."]);
  });

  it("takes a lead whole: a bold opening that does not end its sentence runs on to the end of its clause", () => {
    const [one] = limitationSectionsOf(
      [
        "Limitations",
        "-----------",
        "",
        "A symbol",
        "~~~~~~~~",
        "",
        "**A symbol can answer another gene** where both (or ``a:b``) are shown, or neither: then more. Next.",
        "",
      ].join("\n"),
    );
    expect(one?.lead).toBe("A symbol can answer another gene where both (or `a:b`) are shown, or neither.");
    expect(limitationBody(one ?? { lead: "", paragraphs: [] })).toEqual(["… then more. Next."]);
  });

  it("keeps code as code and a cross-reference as its title", () => {
    const [one] = limitationSectionsOf(
      [
        "Limitations",
        "-----------",
        "",
        "A rule",
        "~~~~~~",
        "",
        "**A rule holds.** It reads ``result.other_readings`` (:ref:`a-label`).",
        "",
        "It counts 7 of 9.",
        "",
      ].join("\n"),
    );
    expect(one).toEqual({
      title: "A rule",
      anchor: "a-rule",
      lead: "A rule holds.",
      paragraphs: ["A rule holds. It reads `result.other_readings` (a label).", "It counts 7 of 9."],
    });
  });
});

describe("the comparison with other tools, as IDTrack's documentation states its limits", () => {
  it("reads when another tool is better, where IDTrack was wrong and the limits, every count as written", () => {
    const c = docs.comparison;
    expect(c.better.items.length).toBeGreaterThanOrEqual(5);
    expect(c.limits.join(" ")).toMatch(/one date/);
    expect(c.limits.join(" ")).toMatch(/still counted wrong in its rate/);
    expect(c.asked).toMatch(/without its version/);
    expect(c.wrong.lead).toMatch(/1,577/);
    expect(c.wrong.causes.reduce((t, x) => t + x.lines, 0)).toBe(1577);
  });
});
