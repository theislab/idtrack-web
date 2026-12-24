// What a list says of a name is what the page of one answer says of it: one rule (lib/answer/words.ts), held over every
// recorded answer.
import { describe, expect, it } from "vitest";
import type { Said } from "../src/lib/answer/said";
import { becameOf } from "../src/lib/answer/words";
import { answeredOf } from "../src/lib/list/outcome";
import { nowOf } from "../src/lib/list/words";
import { answers } from "./lives";

/** "GNB2L1 is now RACK1.", "At release 95, GNB2L1 is called RACK1.", "At release 75, RACK1 was called GNB2L1.": the
 *  title of a gene whose symbol the name was, and which has another. Of an ID the same words lead to an ID. */
const says = (title: Said) =>
  title.some((words, i) => {
    const then = title[i + 1];
    return (
      [" is now ", " is called ", " was called "].includes(words as string) &&
      typeof then === "object" &&
      "symbol" in then
    );
  });

describe("the kinds of a list over the recorded answers", () => {
  const all = answers.map(([name, result]) => ({
    name,
    row: answeredOf(result),
    says: says(becameOf(result, { latest: 116 })),
  }));

  it("call a name renamed exactly where its page says that the gene has another name now", () => {
    const wrong = all.filter(({ row, says }) => (row.kind === "renamed") !== says).map(({ name }) => name);
    expect(wrong).toEqual([]);
    expect(all.filter(({ says }) => says).length).toBeGreaterThan(20);
  });

  it("say of a lost name whose symbol another gene has now which gene that is", () => {
    const passed = answers.filter(([, { certainty }]) => certainty?.because.join().startsWith("no_gene,symbol_today"));
    expect(passed.map(([name]) => name)).toContain("homo_sapiens/convert_became_name_lives_on.json");
    for (const [name, result] of passed) {
      expect(result.symbol_of.length, name).toBeGreaterThan(0);
      const ask = { from: null, to: null, database: null, source: null, inference: true };
      const now = nowOf(answeredOf(result), { chosen: {}, ask, to: result.to_release });
      expect(now, name).not.toHaveProperty("gene");
      const [rival] = result.certainty?.rivals ?? [];
      expect(now.note, name).toBe(
        `maybe ${result.symbols[rival?.gene ?? ""] ?? ""}, whose symbol it is at ${String(result.to_release)}`,
      );
    }
  });

  it("call a name that is no longer or never was its gene’s symbol another name of it, and no ID", () => {
    const other = all.filter(({ row }) => row.kind === "other");
    expect(other.length).toBeGreaterThan(5);
    for (const { name, row } of other) expect(row.best, name).toMatchObject([{ official: true }]);
  });
});
