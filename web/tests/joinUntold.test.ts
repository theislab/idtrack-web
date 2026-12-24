// What a fault of the server kept back of a join (`not_added`): the page says of which list, and pairs nothing by it. The
// pairs are those of IDTrack's report, which is whole.
import { describe, expect, it } from "vitest";
import type { ConversionResult, JoinedIdentifier, JoinRequest, JoinResponse } from "../src/api/types";
import type { ListDate } from "../src/lib/list/date";
import { asksCertainty, askTenures, atDateIn, untoldSentences, withAtDate, withTenures } from "../src/lib/join/atDate";
import { NO_BESIDES } from "../src/lib/join/beside";
import type { AskedJoin } from "../src/lib/join/form";
import { joinMany, type ManyList } from "../src/lib/join/many";
import { checkOf } from "../src/lib/join/manyFiles";
import { manyUntold } from "../src/lib/join/manyWords";
import type { OwnList } from "../src/lib/join/own";
import { joinPairs, type JoinPairs } from "../src/lib/join/pairs";
import { rowsOfList, rowsOfParts } from "../src/lib/join/parts";
import { cautionsOf, pairWords } from "../src/lib/join/words";
import { listRun, result } from "./listResults";
import { pairsOf, RECORDED, REPORTS } from "./joinReports";

const met = ({ pairs, genes }: JoinPairs) => [genes, pairs.map(({ key, meeting, ground }) => [key, meeting, ground])];
const date = (first: number, last: number) =>
  ({ range: { first, last }, readAt: null, sentence: "It is dated." }) as unknown as ListDate;
const askedAt = (a: ListDate | null, b: ListDate | null, request: Partial<JoinRequest>): AskedJoin => ({
  request: { from_release_a: "infer", from_release_b: "infer", ...request } as JoinRequest,
  dates: { a, b },
  own: { a: {}, b: {} } as unknown as AskedJoin["own"],
  besides: NO_BESIDES,
});
const untold = (side: "a" | "b", identifier: string): NonNullable<JoinResponse["certainty"]>[number] => ({
  side,
  identifier,
  certainty: null,
  not_added: ["certainty"],
});

describe("a join of which a part was kept back", () => {
  it.each(RECORDED)("%s: pairs the same without what each identifier is to its gene", (name) => {
    const whole = pairsOf(name);
    const without = joinPairs(REPORTS[name], withTenures(null, null));
    expect(met(without)).toEqual(met(whole));
    expect(untoldSentences(without, { followed: false, also: true })).toEqual([
      "Until when each identifier of the two lists was its gene’s could not be told.",
    ]);
    expect(untoldSentences(whole, { followed: true, also: true })).toEqual([]);
    expect(untoldSentences(whole, { followed: true, also: false })).toEqual([
      "Which other genes had the names of the two lists could not be told.",
    ]);
    // Of a pair whose history was not told, no release is said.
    for (const pair of without.pairs.filter(({ meeting }) => meeting === "history"))
      expect(pairWords(pair, null, 116)).not.toMatch(/release/);
  });

  it("says of which list it could not be told whose names were another gene's, and marks each", () => {
    const { table, summary } = REPORTS.names;
    const queries = (side: string) => [...new Set(table.filter((row) => row.side === side).map((row) => row.query))];
    const asked = askedAt(date(48, 51), date(90, 116), { a: queries("a"), b: queries("b") });
    expect(asksCertainty(asked)).toBe(true);
    const [first = "", second = ""] = queries("a");
    const [other = ""] = queries("b");
    // List B is read where it fits, so nothing is said of its date.
    const at = atDateIn(asked, [untold("a", first), untold("a", second), untold("b", other)], summary.to_release);
    expect([[...at.a], [...at.b]]).toEqual([
      [
        [first, null],
        [second, null],
      ],
      [],
    ]);
    const joined = joinPairs(withAtDate(REPORTS.names, at), null);
    expect(met(joined)).toEqual(met(pairsOf("names")));
    expect(untoldSentences(joined, { followed: true, also: true })).toEqual([
      "Whether two names of list A were another gene’s at the date of the list could not be told.",
    ]);
    const marked = joined.features.a.filter((f) => f.untold.date);
    expect(marked.map((f) => f.query)).toEqual([first, second]);
    expect(cautionsOf(marked).join()).toContain(
      `whether ${first} was another gene’s at the date of list A could not be told`,
    );
  });

  it("tells a release that could not be asked from one that says nothing", async () => {
    const joined = pairsOf("names");
    const asked = askedAt(date(48, 51), null, {});
    const each = (answer: readonly JoinedIdentifier[] | null) =>
      askTenures(asked, joined, REPORTS.names.summary, 1000, () => Promise.resolve(answer));
    expect(await each(null)).toBeNull();
    expect(await each([])).toEqual([]);
  });
});

const GENE = (n: number) => `ENSG0000000000${String(n)}.1`;
const FAULT: Partial<ConversionResult> = {
  certainty: null,
  symbols: {},
  not_added: ["certainty", "symbols", "display_names"],
};

describe("lists converted in parts, with names that were not told", () => {
  const known = result("TWIN", [[GENE(1), "TWIN"]], { route: "same_id" });
  const other = result("TWIN", [[GENE(2), "ELSE"]], { route: "same_id" });
  const nameless = result("TWIN", [[GENE(2), null]], { ...FAULT, route: "same_id" });
  const dated = { date: date(48, 51) };

  it("calls equal names no two genes where one of them has no name to compare", () => {
    const joined = (b: ConversionResult) => joinPairs(rowsOfParts({ a: listRun([known]), b: listRun([b]) }), null);
    expect(joined(other).pairs.map(({ meeting }) => meeting)).toEqual(["apart"]);
    const without = joined(nameless);
    expect(without.pairs.map(({ meeting }) => meeting)).toEqual(["unsettled"]);
    expect(untoldSentences(without, { followed: true, also: true })).toEqual([
      "What the gene of one name of list B is called could not be told, so a pair can be missing.",
    ]);
  });

  it("says so of a date where the list fits other releases than it is read at", () => {
    const row = (over: Parameters<typeof listRun>[1]) => rowsOfList("a", listRun([nameless], over), false)[0]?.untold;
    expect(row(dated)).toEqual({ date: true, name: true });
    expect(row({})).toEqual({ date: false, name: true });
    expect(rowsOfList("a", listRun([nameless], dated), true)[0]?.untold).toEqual({ date: false, name: true });
  });

  it("says it of each of many lists, and beside the gene in the file where no list names it", () => {
    const list = (one: ConversionResult): ManyList => ({
      own: { name: null, title: null, cells: [one.query_id], lines: [1], columns: [] } as unknown as OwnList,
      rows: rowsOfList("a", listRun([one]), false),
    });
    const joined = joinMany([list(known), list(nameless), list(nameless)]);
    expect(manyUntold(joined)).toEqual([
      "What the gene of one name of list B is called could not be told, so a pair can be missing.",
      "What the gene of one name of list C is called could not be told, so a pair can be missing.",
    ]);
    const own = [known, nameless, nameless].map(() => ({ lines: [1] }));
    const check = (gene: string) =>
      joined.rows.filter((row) => row.genes.includes(gene)).map((row) => checkOf(row, own));
    expect(check(GENE(2))).toEqual(["its name could not be told"]);
    // One list that names it is enough.
    expect(joinMany([list(other), list(nameless)]).rows.map((row) => checkOf(row, own))).toEqual([""]);
  });
});
