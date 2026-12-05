// The Decision tab's reading of each kind of statement (`statementRows`, lib/statements.ts) agrees with what IDTrack
// says it decided, on every recorded answer: the kind that decided holds the answer's genes, Ensembl's record names
// what `record_answer` says, a contested answer has a kind that names only other genes, and the origins of the kinds
// that agree and dissent are the origins IDTrack counts for and against the answer.
import { describe, expect, it } from "vitest";
import type { ConversionResult } from "../src/api/types";
import { namesGene, placeClassOf, statementRows } from "../src/lib/statements";
import { NO_VOCABULARY, readVocabulary } from "../src/lib/vocabulary";
import { conversions, vocabularyResponse } from "./fixtures";

const vocabulary = readVocabulary(vocabularyResponse());
const KINDS = [...vocabulary.statements.keys()];
const all = conversions().filter(({ result }) => result.status !== "error");
const label = ({ entry }: { entry: { organism: string; name: string } }) => `${entry.organism}/${entry.name}`;
const sorted = (genes: readonly string[]) => [...genes].sort();

describe("each kind of statement of a recorded answer", () => {
  it("covers every way an answer is decided and every standing", () => {
    const decided = new Set(all.map(({ result }) => result.decided_by));
    for (const key of ["same_release", "record", "tie"]) expect(decided).toContain(key);
    const standings = new Set(all.flatMap(({ result }) => statementRows(result, vocabulary).map((r) => r.standing)));
    for (const standing of ["decided", "agrees", "silent"]) expect(standings).toContain(standing);
  });

  it.each(all.map((d) => [label(d), d.result] as const))("%s", (_, result: ConversionResult) => {
    const rows = statementRows(result, vocabulary);
    // Every kind in IDTrack's order, then the shared identifier, once each; every row of evidence under one kind.
    expect(rows.map((r) => r.kind)).toEqual([...new Set([...KINDS, "shared_identifier"])]);
    expect(rows.reduce((n, r) => n + r.rows.length, 0)).toBe(result.evidence.length);
    const decided = rows.filter((r) => r.standing === "decided");
    if (result.decided_by && KINDS.includes(result.decided_by)) {
      // The kind that decided is the one IDTrack names, and it names every gene of the answer.
      expect(decided.map((r) => r.kind)).toEqual([result.decided_by]);
      for (const gene of result.answer_genes) expect(decided[0]?.genes).toContain(gene);
    } else if (result.decided_by === "tie") {
      // A tie: the first kind that names genes names every gene of the tie.
      expect(decided).toHaveLength(1);
      for (const gene of result.answer_genes) expect(decided[0]?.genes).toContain(gene);
    } else {
      // The release's own table, or no answer: no kind decided.
      expect(decided).toHaveLength(0);
    }
    // Ensembl's record alone names what `record_answer` says.
    const record = rows.find((r) => r.kind === "record");
    if (result.record_answer !== null) expect(sorted(record?.genes ?? [])).toEqual(sorted(result.record_answer));
    // A kind that names only other genes makes the answer contested, and only such a kind does.
    if (result.agreement !== null)
      expect(rows.some((r) => r.standing === "dissents")).toBe(result.agreement === "contested");
    // The origins of the kinds that agree are counted for the answer, those of the kinds that dissent against it.
    for (const row of rows) {
      const origins = new Set(row.rows.map((r) => vocabulary.evidenceFacts.get(r.kind)?.origin));
      if (result.agreement && (row.standing === "agrees" || row.standing === "decided"))
        for (const origin of origins) expect(result.origins_for).toContain(origin);
      if (row.standing === "dissents") for (const origin of origins) expect(result.origins_against).toContain(origin);
      // The genes a kind names are those of its rows that count and that a step shows.
      expect(sorted(row.genes)).toEqual(
        sorted([...new Set(row.rows.filter((r) => namesGene(r, vocabulary)).map((r) => r.gene))]),
      );
    }
  });

  it("names no gene for a row whose kind no step shows, though it counts", () => {
    const placeRows = all.flatMap(({ result }) => result.evidence.filter((r) => r.kind === "nearest_place" && r.votes));
    for (const row of placeRows) expect(namesGene(row, vocabulary)).toBe(false);
  });

  it("reads nothing without the vocabulary (its rows' kinds cannot be told apart)", () => {
    const first = all[0];
    expect(first).toBeDefined();
    if (first) expect(statementRows(first.result, NO_VOCABULARY)).toEqual([]);
  });

  it("gives a candidate's place at the target as the nearest class of its gene's rows", () => {
    const order = [...vocabulary.placeClasses.keys()];
    for (const { result } of all)
      for (const c of result.candidates) {
        const place = placeClassOf(result, c.gene, vocabulary);
        const classes = result.evidence.filter((r) => r.gene === c.gene && r.place !== null).map((r) => r.place);
        if (!classes.length) expect(place).toBeNull();
        else expect(order.indexOf(place ?? "")).toBe(Math.min(...classes.map((p) => order.indexOf(p ?? ""))));
      }
  });
});
