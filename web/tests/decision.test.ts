// The reading of each kind of evidence (`statementRows`, lib/statements.ts) agrees with what IDTrack says it decided,
// on every recorded answer: the kind that decided holds the answer's genes, Ensembl's record names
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
/** The standings of a kind that names a gene of the answer. */
const SUPPORTS = new Set<string>(["decided", "same", "some_tied", "all_tied"]);

describe("each kind of statement of a recorded answer", () => {
  it("covers every way an answer is decided and every standing", () => {
    const decided = new Set(all.map(({ result }) => result.decided_by));
    for (const key of ["same_release", "record", "tie"]) expect(decided).toContain(key);
    const standings = new Set(all.flatMap(({ result }) => statementRows(result, vocabulary).map((r) => r.standing)));
    for (const standing of ["decided", "same", "some_tied", "all_tied", "other", "nothing"])
      expect(standings).toContain(standing);
  });

  it.each(all.map((d) => [label(d), d.result] as const))("%s", (_, result: ConversionResult) => {
    const rows = statementRows(result, vocabulary);
    const about = result.answer_read.length
      ? result.evidence.filter((r) => result.answer_read.includes(r.entry_gene))
      : result.evidence;
    // Every kind in IDTrack's order, then the shared identifier, once each; every row about the genes read that the
    // answer rests on under one kind, and none about another gene the identifier was also read as.
    expect(rows.map((r) => r.kind)).toEqual([...new Set([...KINDS, "shared_identifier"])]);
    expect(rows.reduce((n, r) => n + r.rows.length, 0)).toBe(about.length);
    const decided = rows.filter((r) => r.standing === "decided");
    if (result.decided_by && KINDS.includes(result.decided_by)) {
      // The kind that decided is the one IDTrack names, and it names every gene of the answer.
      expect(decided.map((r) => r.kind)).toEqual([result.decided_by]);
      for (const gene of result.answer_genes) expect(decided[0]?.genes).toContain(gene);
    } else if (result.decided_by === "tie") {
      // A tie, which no kind decided: the first kind that names genes names every gene of the tie (a tie of the record's
      // genes), except where the id read is kept and another gene holds more of its transcripts: then the tie is of the
      // id the record names and the gene the content names, and the note `id_kept_content_moved` names both.
      expect(decided).toHaveLength(0);
      const moved = result.notes.find((n) => n.code === "id_kept_content_moved");
      const counting = rows.filter((r) => SUPPORTS.has(r.standing)).flatMap((r) => r.genes);
      if (!moved) expect(rows.find((r) => r.genes.length)?.standing).toBe("all_tied");
      for (const gene of result.answer_genes) {
        expect(counting).toContain(gene);
        if (moved) expect(moved.genes).toContain(gene);
      }
    } else {
      // The release's own table, or no answer: no kind decided.
      expect(decided).toHaveLength(0);
    }
    // Every gene the record names is in `record_answer`, which takes every event: it also lists genes for which no row
    // of the record votes (on the human graph: LRG records, genes of alternative sequences, a gene of the mitochondrial
    // genome reached by a step that counts for nothing).
    const record = rows.find((r) => r.kind === "record");
    if (result.record_answer !== null)
      for (const gene of record?.genes ?? []) expect(result.record_answer).toContain(gene);
    // A kind that names only other genes makes the answer contested, and only such a kind does.
    if (result.agreement !== null)
      expect(rows.some((r) => r.standing === "other")).toBe(result.agreement === "contested");
    // The origins of the kinds that agree are those IDTrack counts for the answer, those of the kinds that dissent
    // those it counts against it: no more and no fewer.
    if (result.agreement !== null) {
      const originsOf = (kinds: typeof rows) =>
        [...vocabulary.origins.keys()].filter((origin) =>
          kinds.some((k) => k.rows.some((r) => vocabulary.evidenceFacts.get(r.kind)?.origin === origin)),
        );
      expect(originsOf(rows.filter((r) => SUPPORTS.has(r.standing)))).toEqual(result.origins_for);
      expect(originsOf(rows.filter((r) => r.standing === "other"))).toEqual(result.origins_against);
    }
    // The genes a kind names are those of its rows that count and that a step shows: the record the ID read itself where
    // it is still listed, the content those that received the most transcripts (`Candidate.content`).
    for (const { kind, rows: own, genes } of rows) {
      const counting = own.filter((r) => namesGene(r, vocabulary));
      const expected = new Set<string>();
      for (const read of new Set(counting.map((r) => r.entry_gene))) {
        const about = counting.filter((r) => r.entry_gene === read);
        const kept = about.filter((r) => r.kind === "same_id");
        const votes = new Map<string, Set<string>>();
        for (const r of kept.length ? kept : about)
          votes.set(r.gene, new Set([...(votes.get(r.gene) ?? []), ...r.objects]));
        const most = Math.max(...[...votes.values()].map((objects) => objects.size));
        for (const [gene, objects] of votes) if (kind !== "content" || objects.size === most) expected.add(gene);
      }
      expect([...genes].sort(), kind).toEqual([...expected].sort());
    }
  });

  it("reads a record contested by the content: the record names the answer, the content the gene of most transcripts", () => {
    // IDTrack's concepts: the content names the gene or genes with the most votes (one transcript, one vote); a vote to
    // the answer's gene is a vote it received, not the content naming it. Pig: 1 transcript of 3 kept under the answer,
    // 2 under another gene; human: 2 of 8, against 3 under another gene (and 2 under a third).
    const cases = all.filter(({ entry }) =>
      ["sus_scrofa/convert_note_record_contradicted", "homo_sapiens/convert_versioned_number"].includes(
        label({ entry }),
      ),
    );
    expect(cases).toHaveLength(2);
    for (const { result } of cases) {
      const rows = statementRows(result, vocabulary);
      const contested = result.notes.find((n) => n.code === "contested");
      expect(result.agreement).toBe("contested");
      expect(rows.find((r) => r.kind === "record")?.standing).toBe("decided");
      const content = rows.find((r) => r.kind === "content");
      expect(content?.standing).toBe("other");
      expect(content?.genes).toEqual(contested?.genes);
      expect(result.origins_against).toContain("mapping");
      expect(result.origins_for).toContain("mapping");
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
