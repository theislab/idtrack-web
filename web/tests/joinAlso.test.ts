// The other genes of a name in a join: which identifiers are asked, and that a join and a list say the same of a name.
import { describe, expect, it } from "vitest";
import type { BatchResponse, ConversionResult, JoinResponse } from "../src/api/types";
import type { Answer } from "../src/api/client";
import { askAlso, withAlso } from "../src/lib/join/also";
import { banksOf, bridgeOf, FOLD_FROM } from "../src/lib/join/bridge";
import { pairsTsv } from "../src/lib/join/merge";
import { joinPairs, type JoinPairs } from "../src/lib/join/pairs";
import { rowsOfParts, type Parts } from "../src/lib/join/parts";
import { alsoSaid, cautionsOf, pairWords, resultWords } from "../src/lib/join/words";
import { nowOf } from "../src/lib/list/words";
import { bearer, certainty, gift, had, listRun, result } from "./listResults";

const TO = { read_at: { first: 116, last: 116 } };
/** A name whose gene has it now, and that was the symbol of another before. */
const passed = result("NAME1", [["ENSG1.1", "NAME1"]], {
  ...TO,
  read_at_given: null,
  answer_read: ["ENSG1.1"],
  certainty: certainty("noted", ["another_gene_then"]),
  symbols: { "ENSG1.1": "NAME1", "ENSG2.2": "OTHER1" },
  had_by: had(
    bearer("ENSG1", [gift("symbol", [[76, 116]])], ["ENSG1.1"]),
    bearer("ENSG2", [gift("symbol", [[57, 75]])], ["ENSG2.2"]),
  ),
});
const plain = (n: number) => result(`P${String(n)}`, [[`ENSG10${String(n)}.1`, `P${String(n)}`]], TO);
const partsOf = (a: ConversionResult[], b: ConversionResult[]): Parts => {
  const run = (of: ConversionResult[]) =>
    listRun(of, { ask: { from: null, to: null, database: null, source: null, inference: true } });
  return { a: run(a), b: run(b) };
};
const SAID = "also once the symbol of OTHER1";
const LISTS = partsOf([passed, plain(1)], [passed, plain(2)]);
const inParts = joinPairs(rowsOfParts(LISTS), null);
const equalPair = ({ pairs }: JoinPairs) => {
  const pair = pairs.find(({ a, b }) => a.query === "NAME1" && b.query === "NAME1");
  if (!pair) throw new Error("no pair");
  return pair;
};

describe("the other genes of a name that stands in two lists", () => {
  it("are said as the row of a list says them, and leave the result and what is to be weighed as they are", () => {
    const row = LISTS.a.answers.get("NAME1");
    const { a, b } = equalPair(inParts);
    expect(row && nowOf(row, LISTS.a)).toMatchObject({ note: SAID });
    expect(alsoSaid([a, b])).toEqual([`NAME1: ${SAID}`]);
    expect(cautionsOf([a, b])).toEqual([]);
    expect(resultWords(inParts).head).toBe("1 gene is in both lists. A\u00a0join by name finds it too.");
  });

  it("are said of the pair, which is one gene as the name is used at the release asked", () => {
    expect(pairWords(equalPair(inParts), null, 116)).toBe(
      "NAME1 is the same gene in both lists as it is used at release 116.",
    );
    // Read at the date of its list, each is the gene of its own.
    const { a, b, ...pair } = equalPair(inParts);
    const then = { ...pair, a: { ...a, readAt: "80" }, b: { ...b, readAt: "90" } };
    expect(pairWords(then, null, 116)).toBe("NAME1 is the same gene in both lists.");
  });

  it("stand in the file of pairs, beside what is to be weighed", () => {
    const own = { name: null, title: null, lines: [0, 1], cells: ["x", "y"], columns: [], decimals: "." } as const;
    expect(pairsTsv(inParts, { a: own, b: own })).toContain(`NAME1: ${SAID}`);
  });

  it("have a line of their own, however many equal names one line stands for", () => {
    const same = Array.from({ length: FOLD_FROM }, (_, i) => plain(i + 3));
    const joined = joinPairs(rowsOfParts(partsOf([passed, ...same], [passed, ...same])), null);
    const { knots, folded } = bridgeOf(joined, banksOf(rowsOfParts(LISTS).summary, [116]));
    expect(folded).toHaveLength(FOLD_FROM);
    expect(knots.map(({ rows }) => rows.map(({ left }) => left?.query))).toEqual([["NAME1"]]);
  });
});

describe("a join made in one request", () => {
  type One = NonNullable<JoinResponse["certainty"]>[number];
  const one = (side: "a" | "b", identifier: string, of: One["certainty"], untold = false): One => ({
    side,
    identifier,
    certainty: of,
    not_added: untold ? ["certainty"] : [],
  });
  const sure = [
    one("a", "NAME1", passed.certainty),
    one("a", "P1", plain(1).certainty),
    one("b", "NAME1", null, true),
    one("b", "NONE", null),
  ];
  const bounds = { batch: 1000, digest: "d1", covered: {} };
  const bare = { ...rowsOfParts(LISTS), table: rowsOfParts(LISTS).table.map((row) => ({ ...row, also: null })) };

  it("asks of each list the names that have something to know, or of which it was not told, and says the same", async () => {
    const asked: string[][] = [];
    const also = await askAlso(LISTS, sure, bounds, ({ identifiers }) => {
      asked.push([...identifiers]);
      return Promise.resolve({ data: { results: [passed] }, graphDigest: "d1" } as unknown as Answer<BatchResponse>);
    });
    expect(asked).toEqual([["NAME1"], ["NAME1"]]);
    const joined = joinPairs(withAlso(bare, also), null);
    expect(alsoSaid(joined.features.a)).toEqual(alsoSaid(inParts.features.a));
    expect(alsoSaid(joined.features.b)).toEqual(alsoSaid(inParts.features.b));
  });

  it("asks nothing where nothing is to know, and tells what could not be asked from that", async () => {
    const never = () => Promise.reject(new Error("asked"));
    expect(await askAlso(LISTS, sure.slice(1, 2), bounds, never)).toEqual({ a: new Map(), b: new Map() });
    expect(await askAlso(LISTS, sure, bounds, never)).toBeNull();
    // Nor is another build of the data taken for the one that made the join.
    const other = { data: { results: [passed] }, graphDigest: "d2" } as unknown as Answer<BatchResponse>;
    expect(await askAlso(LISTS, sure, bounds, () => Promise.resolve(other))).toBeNull();
    expect(withAlso(bare, null)).toBe(bare);
  });
});
