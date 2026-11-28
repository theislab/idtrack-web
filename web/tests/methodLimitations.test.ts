// What Method's "What it does not do yet" shows of each limitation of IDTrack's documentation: the row is its lead
// sentence, and opened, its whole section, so that the counts and the examples that size it are one press away.
import { describe, expect, it } from "vitest";
import docs from "../src/generated/idtrack_docs.json";
import { limitationSectionsOf } from "../scripts/idtrack-docs.ts";
import { limitationBody } from "../src/lib/method/limitations";

const items = docs.limitations.items;
const body = (n: number) => limitationBody(items[n - 1] ?? { lead: "", paragraphs: [] }).join(" ");

describe("a limitation's row", () => {
  it("opens to its whole section, with the counts that size it", () => {
    expect(body(2)).toContain("7.3 %");
    expect(body(2)).toContain("is not known");
    expect(body(13)).toContain("8,679 of 34,385");
    expect(body(16)).toContain("pig 658, mouse 1,457 and human 69");
    expect(body(26)).toContain("52.8 %");
  });

  it("shows the lead on the surface and never again inside, a continued lead going on with an ellipsis", () => {
    for (const item of items) {
      expect(item.paragraphs.length).toBeGreaterThan(0);
      expect(limitationBody(item)[0]?.startsWith(item.lead.replace(/ …$/, ""))).toBe(false);
    }
    expect(limitationBody({ lead: "A rule …", paragraphs: ["A rule (or two) holds. More."] })).toEqual([
      "… (or two) holds. More.",
    ]);
    expect(limitationBody({ lead: "A rule holds.", paragraphs: ["A rule holds.", "Second."] })).toEqual(["Second."]);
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
    expect(c.wrong.lead).toMatch(/1,015/);
    expect(c.wrong.causes.reduce((t, x) => t + x.lines, 0)).toBe(1015);
  });
});
