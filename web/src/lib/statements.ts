// What each kind of statement said about an answer, read from the answer's own rows of evidence (`evidence`) and
// fields (`decided_by`, `answer_genes`, `answer_read`), with no rule of the page's own (IDTrack's documentation, "How an
// answer is decided"). An identifier may be read as several genes; what is weighed for the answer are the rows about
// the genes read that it rests on (`answer_read`), as IDTrack counts its agreement: what another of the genes read
// became speaks neither for nor against it. IDTrack reads the kinds of statement in its order (the vocabulary's
// `statements`: the record, the content, the place, the keys; a shared identifier is the last kind); each row of
// evidence belongs to one kind (`evidence_kinds`' `statement`). A row names a gene for its kind where it counts
// (`votes`) and its kind is one a step of a path shows (`evidence_kinds`' `step`; the kinds without one, the nearest
// place, a part and a record of another database, name no gene by themselves and decide nothing). The record names the
// ID read itself where it is still held. The content names, of the genes its counting rows name, the gene or genes with
// the most of the transcripts; a counting row to another gene is a vote that gene received, not the content naming it.
import type { ConversionResult, EvidenceRow } from "../api/types";
import type { Vocabulary } from "./vocabulary";

/** How a kind of statement stands to the answer: it spoke first and gave it; it names the same gene; in a tie, which
 *  nothing decided, it names some of the tied genes or all of them; it names only other genes (which makes the answer
 *  contested); it has rows that name no gene, or no row. */
export type Standing = "decided" | "same" | "some_tied" | "all_tied" | "other" | "nothing" | "silent";

export interface StatementRow {
  /** The kind's code (a key of the vocabulary's `statements`). */
  kind: string;
  /** The genes of the target release its counting rows name, the answer's first, in its order, then in the order of the rows. */
  genes: string[];
  standing: Standing;
  /** The rows of evidence of the kind about the genes read that the answer rests on, as the answer gives them. */
  rows: EvidenceRow[];
}

/** The kind of the last resort, asked only where every other kind is silent. */
const LAST_KIND = "shared_identifier";
/** The kind that names the genes with the most of the gene read's transcripts. */
const CONTENT = "content";
/** The kind of row by which the record holds the ID read itself at the target release. */
const SAME_ID = "same_id";

/** Whether a row names its gene for its kind of statement (it counts, and a step of a path shows its kind). */
export function namesGene(row: EvidenceRow, vocabulary: Vocabulary): boolean {
  const facts = vocabulary.evidenceFacts.get(row.kind);
  return row.votes && facts !== undefined && facts.step !== null;
}

/**
 * Each kind of statement in IDTrack's order, then the shared identifier as the last kind: the genes its rows name at
 * the target release, how it stands to the answer, and the rows it rests on. The kind that decided is `decided_by`
 * where that is a kind; in a tie, in an answer asked at the release it was read at (`same_release`) and without an answer
 * none decided. Empty where the vocabulary is not read (the rows' kinds cannot be told apart).
 */
export function statementRows(result: ConversionResult, vocabulary: Vocabulary): StatementRow[] {
  if (!vocabulary.evidenceFacts.size) return [];
  const kinds = [...vocabulary.statements.keys()];
  if (!kinds.includes(LAST_KIND)) kinds.push(LAST_KIND);
  const answer = new Set(result.answer_genes);
  const rowsOf = new Map<string, EvidenceRow[]>(kinds.map((k) => [k, []]));
  const read = new Set(result.answer_read);
  for (const row of result.evidence) {
    if (read.size && !read.has(row.entry_gene)) continue;
    const kind = vocabulary.evidenceFacts.get(row.kind)?.statement;
    if (kind === undefined) continue;
    const list = rowsOf.get(kind);
    if (list) list.push(row);
    else rowsOf.set(kind, [row]);
  }
  // What a kind names is read for each gene read by itself: each has its own record and its own transcripts.
  const namedOf = (counting: readonly EvidenceRow[], kind: string): string[] => {
    const own = counting.filter((r) => r.kind === SAME_ID);
    const genes = [...new Set((own.length ? own : counting).map((r) => r.gene))];
    if (kind !== CONTENT || !genes.length) return genes;
    const votes = (gene: string) =>
      counting.filter((r) => r.gene === gene).reduce((n, r) => n + Math.max(1, r.objects.length), 0);
    const most = Math.max(...genes.map(votes));
    return genes.filter((gene) => votes(gene) === most);
  };
  const named = (rows: readonly EvidenceRow[], kind: string) => {
    const counting = rows.filter((r) => namesGene(r, vocabulary));
    const read = [...new Set(counting.map((r) => r.entry_gene))];
    const genes = [
      ...new Set(
        read.flatMap((entry) =>
          namedOf(
            counting.filter((r) => r.entry_gene === entry),
            kind,
          ),
        ),
      ),
    ];
    return [...[...answer].filter((g) => genes.includes(g)), ...genes.filter((g) => !answer.has(g))];
  };
  return kinds.map((kind) => {
    const rows = rowsOf.get(kind) ?? [];
    const genes = named(rows, kind);
    const own = genes.filter((g) => answer.has(g)).length;
    const standing: Standing =
      kind === result.decided_by
        ? "decided"
        : own && answer.size > 1
          ? own === answer.size
            ? "all_tied"
            : "some_tied"
          : own
            ? "same"
            : genes.length
              ? "other"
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
