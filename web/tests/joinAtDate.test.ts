// Lists that are read as today and fit other releases, in a join (lib/join/atDate.ts): the names that were another gene's
// then are marked on their pair, and a name that is only a synonym now is drawn as the gene's own to the release at which
// it was replaced.
import { describe, expect, it } from "vitest";
import type { JoinedIdentifier, JoinRequest, JoinResponse } from "../src/api/types";
import {
  asksCertainty,
  askTenures,
  atDateIn,
  atDateSentence,
  otherRangeOf,
  withAtDate,
  withTenures,
} from "../src/lib/join/atDate";
import { NO_BESIDES } from "../src/lib/join/beside";
import { bridgeOf, banksOf, takeoverOf } from "../src/lib/join/bridge";
import type { AskedJoin } from "../src/lib/join/form";
import { joinPairs, type JoinRows, type PairRow } from "../src/lib/join/pairs";
import { cautionsOf, pairWords } from "../src/lib/join/words";
import type { ListDate } from "../src/lib/list/date";

type Claim = NonNullable<NonNullable<JoinResponse["certainty"]>[number]["certainty"]>["because"][number];

const [HNRNPF, PSG2, PSG1] = ["ENSG00000169813.19", "ENSG00000242221.10", "ENSG00000231924.12"];
const row = (side: "a" | "b", position: number, query: string, gene: string, symbol: string): PairRow => ({
  side,
  position,
  query,
  gene,
  symbol,
  target: gene,
  status: "converted",
  route: "same_id",
  read_at: "116",
  report_class: "converted",
  notes: "",
  exact_id: "",
  exact_symbol: query,
});
const ROWS: JoinRows = {
  summary: {
    to_release: 116,
    to_database: null,
    sides: { a: { read_at: null, dating: null }, b: { read_at: null, dating: null } },
    methods: { by_symbol: { a: {} } },
  },
  table: [
    row("a", 0, "HNRPF", HNRNPF, "HNRNPF"),
    row("a", 1, "PSG2", PSG2, "PSG2"),
    row("b", 0, "HNRNPF", HNRNPF, "HNRNPF"),
    row("b", 1, "PSG2", PSG2, "PSG2"),
  ],
};
const date = (first: number, last: number) => ({ range: { first, last }, readAt: null }) as ListDate;
const ASKED: AskedJoin = {
  request: {
    a: ["HNRPF", "PSG2"],
    b: ["HNRNPF", "PSG2"],
    from_release_a: "infer",
    from_release_b: "infer",
  } as JoinRequest,
  dates: { a: date(48, 51), b: date(90, 116) },
  own: {
    a: { header: null, columns: [], rows: [] },
    b: { header: null, columns: [], rows: [] },
  } as unknown as AskedJoin["own"],
  besides: NO_BESIDES,
};
const tenure = (
  side: "a" | "b",
  identifier: string,
  kind: JoinedIdentifier["kind"],
  first: number,
  last: number,
): JoinedIdentifier => ({ side, identifier, gene: HNRNPF, kind, releases: [[first, last]] });
const NOW = [tenure("a", "HNRPF", "synonym", 50, 116), tenure("b", "HNRNPF", "name", 50, 116)];

describe("a list that is read as today", () => {
  it("fits other releases where it was dated and is not read at them", () => {
    expect(otherRangeOf(ASKED, "a", 116)).toEqual({ first: 48, last: 51 });
    expect(otherRangeOf(ASKED, "b", 116)).toBeNull();
    const said = { ...ASKED, request: { ...ASKED.request, from_release_a: 75 } };
    expect(otherRangeOf(said, "a", 116)).toBeNull();
  });

  it("asks how sure its names are, as every list of names does, and two lists of IDs do not", () => {
    const ids = [HNRNPF, PSG2];
    expect(asksCertainty(ASKED)).toBe(true);
    expect(asksCertainty({ ...ASKED, request: { ...ASKED.request, from_release_a: 50 } })).toBe(true);
    expect(asksCertainty({ ...ASKED, request: { ...ASKED.request, a: ids } })).toBe(true);
    expect(asksCertainty({ ...ASKED, request: { ...ASKED.request, a: ids, b: ids } })).toBe(false);
  });

  it("has its followed names asked at its date, where a synonym of today was the gene's own", async () => {
    const asked: JoinRequest[] = [];
    const then = await askTenures(ASKED, joinPairs(ROWS, NOW), ROWS.summary, 1000, (body) => {
      asked.push(body);
      return Promise.resolve([tenure("a", "HNRPF", "name", 48, 49), tenure("b", "HNRNPF", "name", 50, 116)]);
    });
    expect(asked).toMatchObject([{ a: ["HNRPF"], b: ["HNRNPF"], from_release_a: 51, from_release_b: null }]);
    expect(then).toEqual([tenure("a", "HNRPF", "name", 48, 49)]);
    const [before] = joinPairs(ROWS, NOW).pairs;
    const [pair] = joinPairs(ROWS, withTenures(NOW, then)).pairs;
    if (!before || !pair) throw new Error("no pair");
    expect(takeoverOf(before)).toBeNull();
    const takeover = takeoverOf(pair);
    expect(takeover).toEqual({ side: "b", since: 50, until: 49 });
    expect(pairWords(pair, takeover, 116)).toBe("HNRPF was the gene’s name to release 49, and HNRNPF from release 50.");
  });

  it("has its names marked that were another gene's then, on their pair and first of all", () => {
    const sure = (
      side: "a" | "b",
      identifier: string,
      symbol: string | null = "PSG1",
      claim: Claim = "name_at_date",
    ) => ({
      side,
      identifier,
      certainty: { code: "to_decide" as const, because: [claim], rivals: [{ gene: PSG1, claims: [claim], symbol }] },
      not_added: [],
    });
    const joined = joinPairs(ROWS, NOW);
    const at = atDateIn(ASKED, [sure("a", "HNRPF", "PSG1", "symbol_today"), sure("a", "PSG2"), sure("b", "PSG2")], 116);
    // List B is read where it fits, so nothing of it was another gene's then.
    expect([[...at.a], [...at.b]]).toEqual([[["PSG2", "PSG1"]], []]);
    const marked = joinPairs(withAtDate(ROWS, at), NOW);
    expect(atDateSentence(marked, "a")).toBe(
      "At the date of list A, one of its names was another gene’s: PSG2 was PSG1’s.",
    );
    expect(atDateSentence(marked, "b")).toBeNull();
    // A name that list B has nothing for is one of list A's all the same.
    const alone = { ...ROWS, table: [...ROWS.table, row("a", 9, "PSG9", "ENSG00000183668.20", "PSG9")] };
    const both = { a: new Map([...at.a, ["PSG9", "PSG11"]]), b: at.b };
    expect(atDateSentence(joinPairs(withAtDate(alone, both), null), "a")).toBe(
      "At the date of list A, two of its names were another gene’s: PSG2 was PSG1’s.",
    );
    // A gene that has the same name today is told by its ID.
    expect([...atDateIn(ASKED, [sure("a", "PSG2", "PSG2")], 116).a]).toEqual([["PSG2", "ENSG00000231924"]]);
    expect([...atDateIn(ASKED, [sure("a", "PSG2", null)], 116).a]).toEqual([["PSG2", "ENSG00000231924"]]);
    expect(atDateSentence(joined, "a")).toBeNull();
    const banks = banksOf(ROWS.summary, [48, 49, 50, 51, 116], {
      a: { first: 48, last: 51 },
      b: { first: 90, last: 116 },
    });
    const [first] = bridgeOf(marked, banks).knots;
    const pair = first?.pairs[0];
    expect(pair?.a.query).toBe("PSG2");
    expect(pair && cautionsOf([pair.a, pair.b])).toEqual([
      "at the date of list A, PSG2 was the name of PSG1, so it may mean that gene",
    ]);
  });
});
