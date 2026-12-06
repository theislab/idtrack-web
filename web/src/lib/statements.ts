// What each kind of statement said about an answer, read from the answer's own rows of evidence (`evidence`) and
// fields (`decided_by`, `answer_genes`), with no rule of the page's own (IDTrack's documentation, "How an answer is
// decided"). For each gene read IDTrack reads the kinds of statement in its order (the vocabulary's `statements`:
// the record, the content, the place, the keys; a shared identifier is the last kind); each row of evidence belongs to
// one kind (`evidence_kinds`' `statement`). A row names a gene for its kind where it counts (`votes`) and its kind is
// one a step of a path shows (`evidence_kinds`' `step`; the kinds without one, the nearest place, a part and a record
// of another database, name no gene by themselves and decide nothing). The content names, of the genes its counting
// rows name, the gene or genes with the most votes (each transcript votes once: `Candidate.content`); a counting row to
// another gene is a vote that gene received, not the content naming it (IDTrack's concepts, the content).
import type { ConversionResult, EvidenceRow } from "../api/types";
import type { Vocabulary } from "./vocabulary";

/** How a kind of statement stood: it spoke first and produced the answer; it names a gene of the answer; it names
 *  only other genes (a dissent, which makes the answer contested); it has rows that name no gene (decides nothing); it
 *  has no row. */
export type Standing = "decided" | "agrees" | "dissents" | "nothing" | "silent";

export interface StatementRow {
  /** The kind's code (a key of the vocabulary's `statements`). */
  kind: string;
  /** The genes of the target release its counting rows name, in the order of the rows (the answer's genes first). */
  genes: string[];
  standing: Standing;
  /** Every row of evidence of the kind, as the answer gives them. */
  rows: EvidenceRow[];
}

/** The kind of the last resort, asked only where every other kind is silent. */
const LAST_KIND = "shared_identifier";
/** The kind that names the genes with the most of the gene read's transcripts. */
const CONTENT = "content";

/** Whether a row names its gene for its kind of statement (it counts, and a step of a path shows its kind). */
export function namesGene(row: EvidenceRow, vocabulary: Vocabulary): boolean {
  const facts = vocabulary.evidenceFacts.get(row.kind);
  return row.votes && facts !== undefined && facts.step !== null;
}

/**
 * Each kind of statement in IDTrack's order, then the shared identifier as the last kind: the genes its rows name at
 * the target release, how it stood, and the rows it rests on. The kind that decided is `decided_by` where that is a
 * kind; for a tie (`decided_by` "tie") the first kind in the order that names a gene; for an answer asked at the release
 * it was read at (`same_release`) or without an answer, none. Empty where the vocabulary is not read (the rows' kinds
 * cannot be told apart).
 */
export function statementRows(result: ConversionResult, vocabulary: Vocabulary): StatementRow[] {
  if (!vocabulary.evidenceFacts.size) return [];
  const kinds = [...vocabulary.statements.keys()];
  if (!kinds.includes(LAST_KIND)) kinds.push(LAST_KIND);
  const answer = new Set(result.answer_genes);
  const rowsOf = new Map<string, EvidenceRow[]>(kinds.map((k) => [k, []]));
  for (const row of result.evidence) {
    const kind = vocabulary.evidenceFacts.get(row.kind)?.statement;
    if (kind === undefined) continue;
    const list = rowsOf.get(kind);
    if (list) list.push(row);
    else rowsOf.set(kind, [row]);
  }
  const votes = new Map(result.candidates.map((c) => [c.gene, c.content?.[0] ?? 0]));
  const named = (rows: readonly EvidenceRow[], kind: string) => {
    let genes = [...new Set(rows.filter((r) => namesGene(r, vocabulary)).map((r) => r.gene))];
    if (kind === CONTENT && genes.length) {
      const most = Math.max(...genes.map((g) => votes.get(g) ?? 0));
      genes = genes.filter((g) => (votes.get(g) ?? 0) === most);
    }
    return [...genes.filter((g) => answer.has(g)), ...genes.filter((g) => !answer.has(g))];
  };
  const decidedBy = result.decided_by;
  const decided =
    decidedBy === null
      ? null
      : kinds.includes(decidedBy)
        ? decidedBy
        : decidedBy === "tie"
          ? (kinds.find((k) => named(rowsOf.get(k) ?? [], k).length > 0) ?? null)
          : null;
  return kinds.map((kind) => {
    const rows = rowsOf.get(kind) ?? [];
    const genes = named(rows, kind);
    const standing: Standing =
      kind === decided
        ? "decided"
        : genes.some((g) => answer.has(g))
          ? "agrees"
          : genes.length
            ? "dissents"
            : rows.length
              ? "nothing"
              : "silent";
    return { kind, genes, standing, rows };
  });
}

/** Where a candidate's gene lies against the gene read, as the rows of evidence class it (the nearest class of its rows
 *  in the vocabulary's order), or null where no row gives a class. */
export function placeClassOf(result: ConversionResult, gene: string, vocabulary: Vocabulary): string | null {
  const classes = new Set(result.evidence.filter((r) => r.gene === gene && r.place !== null).map((r) => r.place));
  if (!classes.size) return null;
  const order = [...vocabulary.placeClasses.keys()];
  return [...classes].sort((a, b) => order.indexOf(a ?? "") - order.indexOf(b ?? ""))[0] ?? null;
}
