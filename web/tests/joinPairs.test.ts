// The pairs of a join (lib/join/pairs.ts), held to IDTrack's own report on every recorded answer: what the page finds of
// each row is what the report says every way of joining does with it.
import { describe, expect, it } from "vitest";
import type { JoinRow } from "../src/api/types";
import { symbolsToAsk } from "../src/lib/join/copies";
import { joinPairs, rowsOf, sharedGenes, type JoinPairs, type JoinPair, type Side } from "../src/lib/join/pairs";
import { copiedWords, resultWords, unpairedIn, unpairedWords } from "../src/lib/join/words";
import { pairsOf, RECORDED, repeated, REPORTS, type Recorded } from "./joinReports";

/** The pairs of a row of the report. */
const partnersOf = (joined: JoinPairs, side: Side, position: number): JoinPair[] =>
  joined.pairs.filter((p) => p[side].rows.includes(position));

/** The first row of a recorded report, as a form for others. */
function firstOf(name: Recorded): JoinRow {
  const [row] = REPORTS[name].table;
  if (!row) throw new Error(name);
  return row;
}

describe.each(RECORDED)("the pairs of %s", (name) => {
  const report = REPORTS[name];
  const joined = pairsOf(name);

  it("joins each row by history to the partners the report names, and to no other", () => {
    for (const row of report.table) {
      const side = row.side as Side;
      const other = side === "a" ? "b" : "a";
      const byHistory = partnersOf(joined, side, row.position).filter(
        (p) => p.meeting === "both" || p.meeting === "history",
      );
      expect([...new Set(byHistory.map((p) => p[other].query))].sort(), row.query).toEqual(
        [...new Set(row.partner ? row.partner.split(";") : [])].sort(),
      );
      expect(byHistory.length > 0, row.query).toBe(row.history === "kept");
    }
  });

  it("joins each row by equal names or IDs as the report's exact join does", () => {
    const toAnother = (p: JoinPair) => p.meeting !== "both" && p.a.genes.length > 0 && p.b.genes.length > 0;
    for (const row of report.table) {
      const side = row.side as Side;
      const exact = partnersOf(joined, side, row.position).filter((p) => p.meeting !== "history");
      const outcome = !exact.length ? "lost" : exact.every(toAnother) ? "another_gene" : "kept";
      expect(joined.exact === null ? "" : outcome, `${row.side} ${row.query}`).toBe(row.by_id_then_symbol);
    }
  });

  it("holds every row in one entry, and every entry in a pair or alone", () => {
    for (const side of ["a", "b"] as const) {
      const paired = new Set(joined.pairs.map((p) => p[side].key));
      expect(paired.size + joined.alone[side].length).toBe(joined.features[side].length);
      const rows = joined.features[side].flatMap((f) => f.rows);
      expect(new Set(rows).size).toBe(rows.length);
      expect(rows).toHaveLength(report.summary.sides[side]?.features ?? -1);
    }
  });

  it("reaches the genes of both lists that the report does, and never finds more of them by equal names", () => {
    const sharedBy = (pairs: readonly JoinPair[]) =>
      new Set(
        pairs.flatMap((p) =>
          p.meeting === "both" || p.meeting === "history" ? p.a.genes.filter((g) => p.b.genes.includes(g)) : [],
        ),
      );
    expect(sharedBy(joined.pairs).size).toBe(report.summary.genes.both);
    // Two ties that meet name no gene that is in both lists for certain.
    const settled = joined.pairs.filter((p) => p.a.genes.length === 1 || p.b.genes.length === 1);
    expect(joined.genes.both).toBe(sharedBy(settled).size);
    expect(joined.genes.exact).toBeLessThanOrEqual(joined.genes.both);
    expect(joined.genes.open).toBeLessThanOrEqual(joined.pairs.length - settled.length);
  });
});

describe("what is compared", () => {
  it("is names, gene IDs, or nothing where one list holds names and the other IDs", () => {
    expect(pairsOf("names").exact).toBe("name");
    expect(pairsOf("ids").exact).toBe("id");
    expect(pairsOf("ids_and_names").exact).toBeNull();
  });
});

describe("equal names of two answers", () => {
  /** The one pair of equal names that leads to two genes, with its two rows changed. */
  const metWith = (change: Partial<Record<Side, Partial<JoinRow>>>) => {
    const [known] = pairsOf("names").pairs.filter((p) => p.meeting === "apart");
    if (!known) throw new Error("no such pair");
    const table = REPORTS.names.table.map((row) =>
      row.query === known.a.query ? { ...row, ...change[row.side as Side] } : row,
    );
    return pairsOf("names", { ...REPORTS.names, table }).pairs.find((p) => p.key === known.key)?.meeting;
  };

  it("are two genes where Ensembl's record leads each to one gene, and the two genes have two names now", () => {
    expect(metWith({})).toBe("apart");
  });
  it("are not called two genes where the evidence of one of them does not say so", () => {
    // A link that was inferred, a tie, a gene without a name, two genes of one name, and no gene.
    expect(metWith({ a: { route: "inferred" } })).toBe("unsettled");
    expect(metWith({ b: { route: "transcript_record" } })).toBe("unsettled");
    expect(metWith({ a: { gene: "ENSG_1.1;ENSG_2.1", symbol: "ONE;TWO", status: "tie" } })).toBe("unsettled");
    expect(metWith({ a: { symbol: "" } })).toBe("unsettled");
    expect(metWith({ a: { symbol: "SAME" }, b: { symbol: "SAME" } })).toBe("unsettled");
    expect(metWith({ b: { gene: "", symbol: "", status: "unresolved" } })).toBe("unsettled");
  });
});

describe("a list that repeats an identifier", () => {
  const { a: listA, b: listB } = { a: 40, b: 30 };
  const [once, joined] = [pairsOf("names"), pairsOf("names", repeated(REPORTS.names, { a: listA, b: listB }))];

  it("has the pairs of the list without repeats, each entry with all its rows", () => {
    expect(joined.pairs.map((p) => [p.a.query, p.b.query, p.meeting])).toEqual(
      once.pairs.map((p) => [p.a.query, p.b.query, p.meeting]),
    );
    expect(joined.genes).toEqual(once.genes);
    expect(rowsOf(joined.features.a)).toBe(rowsOf(once.features.a) * listA);
    for (const f of joined.features.b) expect(f.rows).toHaveLength(listB);
  });
});

describe("a gene outside the reference sequence", () => {
  const row = firstOf("ids");
  const report = (a: Partial<JoinRow>, b: Partial<JoinRow>) => ({
    ...REPORTS.ids,
    table: ([a, b] as const).map((more, i) => ({
      ...row,
      side: i ? "b" : "a",
      position: 0,
      status: "converted",
      symbol: "HLA-X",
      notes: "",
      ...more,
    })),
  });
  const of = (id: string, notes = "") => ({ query: id, exact_id: id, gene: `${id}.1`, target: `${id}.1`, notes });
  const [ON, OFF, OTHER] = [of("ENSG_ON"), of("ENSG_OFF", "outside_reference"), of("ENSG_OTHER", "outside_reference")];

  it("meets the gene on it that the data names, and the pair says so", () => {
    const table = report(OFF, ON);
    expect(symbolsToAsk(table)).toEqual(["HLA-X"]);
    expect(joinPairs(table, null).pairs).toEqual([]);
    const joined = joinPairs(table, null, new Map([["ENSG_OFF.1", "ENSG_ON.1"]]));
    expect(joined.pairs.map(({ meeting, copy }) => [meeting, copy])).toEqual([["history", true]]);
    expect(joined.genes).toMatchObject({ both: 1, exact: 0, copied: 1, tied: 0 });
    expect(joined.pairs.map(({ a, b }) => sharedGenes(a, b))).toEqual([["ENSG_ON.1"]]);
    expect(resultWords(joined).head).toBe("1 gene is in both lists. A\u00a0join by gene ID does not find it.");
    expect(copiedWords(joined)).toMatch(/^For 1 gene a list has the ID of a copy on a haplotype/);
  });

  it("meets another copy of the same gene through it", () => {
    const joined = joinPairs(
      report(OFF, OTHER),
      null,
      new Map([
        ["ENSG_OFF.1", "ENSG_ON.1"],
        ["ENSG_OTHER.1", "ENSG_ON.1"],
      ]),
    );
    expect(joined.pairs.flatMap(({ a, b }) => sharedGenes(a, b))).toEqual(["ENSG_ON.1"]);
  });

  it("is said to be missed only where its gene could not be asked", () => {
    const joined = joinPairs(report(OFF, ON), null);
    expect(unpairedWords(unpairedIn(joined, false))).toMatch(/could not be asked/);
    expect(unpairedWords(unpairedIn(joined, true))).toBeNull();
    expect(copiedWords(joined)).toBeNull();
  });

  it("needs no question where the lists meet without it", () => {
    expect(symbolsToAsk(report(OFF, OFF))).toEqual([]);
    expect(symbolsToAsk(report(ON, OFF))).toEqual(["HLA-X"]);
  });
});

describe("a gene that is in both lists through a tie", () => {
  const row = firstOf("names");
  const one = (side: string, position: number, query: string, gene: string) => ({
    ...row,
    side,
    position,
    query,
    exact_symbol: query,
    gene,
    status: gene.includes(";") ? "tie" : "converted",
  });
  const tie = one("a", 0, "DBC1", "ENSG_1.1;ENSG_2.1");
  const head = (table: JoinRow[]) => resultWords(joinPairs({ ...REPORTS.names, table }, null)).head;

  it("is counted in the headline, unless another pair shows it alone", () => {
    const lyz = [one("a", 1, "LYZ", "ENSG_3.1"), one("b", 1, "LYZ", "ENSG_3.1")];
    expect(head([tie, one("b", 0, "CCAR2", "ENSG_1.1"), ...lyz])).toContain(
      "2 genes are in both lists, 1 of them through a tie.",
    );
    expect(head([tie, one("b", 0, "CCAR2", "ENSG_1.1")])).toContain("1 gene is in both lists, through a tie.");
    expect(head([tie, one("a", 1, "KIAA1967", "ENSG_1.1"), one("b", 0, "CCAR2", "ENSG_1.1")])).toMatch(
      /^1 gene is in both lists\. /,
    );
  });
});

describe("what an identifier is to its gene", () => {
  it("is held for every gene of its answer, and is unknown where it was not asked", () => {
    for (const side of ["a", "b"] as const)
      for (const f of pairsOf("names").features[side])
        expect([...f.tenures.keys()].sort()).toEqual([...f.genes].sort());
    expect(joinPairs(REPORTS.names, null).features.a.every((f) => f.tenures.size === 0)).toBe(true);
  });
});
