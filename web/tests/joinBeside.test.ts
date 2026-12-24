// What a plain join of two lists compares (lib/join/beside.ts): names with names and IDs with IDs, whichever column of a
// table is converted, and nothing where the tables share no kind.
import { describe, expect, it } from "vitest";
import { besidesOf, besideWords, comparedOf, NO_BESIDES, withBeside } from "../src/lib/join/beside";
import { equalPlaces, equalPlacesWords } from "../src/lib/join/form";
import { joinMethodsText } from "../src/lib/join/methods";
import { joinPairs, type JoinRows, type PairRow, type Side } from "../src/lib/join/pairs";
import { pairWords, resultWords } from "../src/lib/join/words";
import { NO_DATES } from "../src/lib/releaseDates";
import { readList } from "../src/lib/list/read";

const id = (n: number) => `ENSG${String(n).padStart(11, "0")}`;
const FEATURES = readList(
  [
    [id(1), "AAA", "Gene Expression"],
    [id(2), "BBB", "Gene Expression"],
    [id(3), "NEWC", "Gene Expression"],
    [id(4), "DDD", "Gene Expression"],
  ]
    .map((row) => row.join("\t"))
    .join("\n"),
);
const NAMES = readList("AAA\nBBB\nOLDC\nDDD");

const row = (side: Side, position: number, query: string, gene: number, symbol: string): PairRow => ({
  side,
  position,
  query,
  gene: `${id(gene)}.1`,
  symbol,
  target: "",
  status: "converted",
  route: "same_id",
  read_at: "",
  report_class: "converted",
  notes: "",
  exact_id: side === "b" ? query : "",
  exact_symbol: side === "a" ? query : "",
});
const ROWS: JoinRows = {
  summary: {
    sides: { a: { read_at: null, dating: null }, b: { read_at: null, dating: null } },
    to_release: 116,
    to_database: null,
    methods: { by_id: { a: null }, by_symbol: { a: null } },
  },
  table: [
    ...[row("a", 0, "AAA", 1, "AAA"), row("a", 1, "BBB", 2, "BBB"), row("a", 2, "OLDC", 3, "NEWC")],
    row("a", 3, "DDD", 9, "EEE"),
    ...FEATURES.identifiers.map((query, i) => row("b", i, query, i + 1, ["AAA", "BBB", "NEWC", "DDD"][i] ?? "")),
  ],
};
const METHODS = {
  organism: "homo_sapiens",
  read: { a: { range: null, dated: false }, b: { range: null, dated: false } },
  to: 116,
  version: null,
  dates: NO_DATES,
  site: "https://example.org",
  unpaired: 0,
  digest: null,
  at: "2026-12-24T00:00:00Z",
};

describe("two lists of which one gives names and the other IDs", () => {
  it("are compared by the names that stand beside the IDs, not by a label that repeats", () => {
    const besides = besidesOf(NAMES, FEATURES);
    expect(besides.a).toBeNull();
    expect(besides.b).toMatchObject({ holds: "names", column: 1, title: null });
    const compared = comparedOf(NAMES, FEATURES);
    expect(compared && equalPlaces(compared.a, compared.b)).toHaveLength(3);
    expect(besideWords(besides)).toBe("The names compared are those in column 2 of list B.");
  });

  it("credit to the history only the pairs that those names do not find", () => {
    const joined = joinPairs(withBeside(ROWS, besidesOf(NAMES, FEATURES)), null);
    expect(joined.pairs.map(({ meeting }) => meeting)).toEqual(["both", "both", "history", "apart"]);
    expect(resultWords(joined).head.replace("\u00a0", " ")).toBe("3 genes are in both lists. A join by name finds 2.");
    expect(joinMethodsText(joined, METHODS)).toContain(
      "1 of 3 pairs of identifiers was found only through identifier history and not by the names in the two tables",
    );
    const [apart] = joined.pairs.filter((p) => p.meeting === "apart");
    expect(apart && pairWords(apart, null, 116)).toContain(`The table of list B has DDD beside ${id(4)}.`);
  });

  it("say that nothing can be compared where no table has the other's kind, and claim nothing of the history", () => {
    const bare = readList(FEATURES.identifiers.join("\n"));
    expect(besidesOf(NAMES, bare)).toEqual(NO_BESIDES);
    expect(comparedOf(NAMES, bare)).toBeNull();
    expect(equalPlacesWords(null, { one: "", many: "" })).not.toMatch(/nothing\.|0/);
    const joined = joinPairs(withBeside(ROWS, NO_BESIDES), null);
    expect(resultWords(joined).head).toBe(
      "3 genes are in both lists. One list gives names and the other gene IDs, which a plain join cannot compare.",
    );
    expect(joinMethodsText(joined, METHODS)).not.toContain("only through");
  });
});
