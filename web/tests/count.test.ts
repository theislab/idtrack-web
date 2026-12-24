// How a number of gene IDs is said (lib/answer/count.ts), and that a row of a list and a join say it as the answer does.
import { describe, expect, it } from "vitest";
import type { ConversionResult } from "../src/api/types";
import { countedAs } from "../src/lib/answer/count";
import { statusOf } from "../src/lib/answer/words";
import type { ManyRow } from "../src/lib/join/many";
import { tieWords } from "../src/lib/join/manyFiles";
import type { JoinFeature } from "../src/lib/join/pairs";
import { cautionsOf } from "../src/lib/join/words";
import { answeredOf } from "../src/lib/list/outcome";
import { happened } from "../src/lib/list/words";
import { toldStatus } from "../src/lib/noTarget";
import { conversions } from "./fixtures";

describe("gene IDs", () => {
  it("are counted as genes where no two of them share a symbol", () => {
    expect(countedAs(["ONE", "TWO"])).toBe("gene");
    expect(countedAs(["ONE", null, null])).toBe("gene");
    expect(countedAs(["ONE"])).toBe("gene");
  });

  it("are counted as gene IDs where two of them do, since one gene can have several", () => {
    expect(countedAs(["ONE", "ONE"])).toBe("gene ID");
    expect(countedAs(["ONE", "TWO", "ONE"])).toBe("gene ID");
    expect(countedAs(["ONE,TWO", "TWO"])).toBe("gene ID");
  });

  it("are counted by all that the same sentence names", () => {
    expect(countedAs(["ONE"], ["ONE", "ONE", "TWO"])).toBe("gene ID");
    expect(countedAs(["TWO"], ["ONE", "ONE", "TWO"])).toBe("gene");
  });
});

describe("a tie", () => {
  const ties = conversions().filter(({ result }) => toldStatus(result) === "tie" && result.answer_genes.length > 1);
  const symbolsOf = ({ answer_genes: genes, symbols }: ConversionResult) =>
    genes.map((gene) => symbols[gene] ?? "").join(";");

  it("is counted alike by the answer, by its row in a list and by a join", () => {
    let shared = 0;
    for (const { entry, result } of ties) {
      const name = `${entry.organism} ${entry.name}`;
      const status = statusOf(result);
      // Copies that all lie outside the reference sequence have a word of their own on the page of the answer.
      const said = status.replace(/^Tie/, "tie").replace(/copies$/, "gene IDs");
      const { length } = result.answer_genes;
      const row = answeredOf(result);
      const run = { chosen: {}, ask: { database: null }, to: result.to_release } as unknown as Parameters<
        typeof happened
      >[1];
      expect(happened(row, run), name).toContain(said);
      const symbol = symbolsOf(result);
      const untold = { date: false, name: false };
      const joined = { status: "tie", genes: result.answer_genes, symbol, side: "a", then: null, untold } as unknown;
      expect(cautionsOf([joined as JoinFeature]), name).toEqual([`a ${said} in list A`]);
      expect(tieWords({ genes: result.answer_genes, symbol, by: [] } as unknown as ManyRow), name).toBe(said);
      if (said === `tie of ${String(length)} gene IDs`) shared++;
    }
    expect(shared).toBeGreaterThan(2);
    expect(shared).toBeLessThan(ties.length);
  });
});
