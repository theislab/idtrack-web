// What an answer returns, gene by gene: the IDs of the target database at the target release, which of them stand at the
// ends of the drawing's lines and which are listed under it. Pure.
import type { Candidate, ConversionResult } from "../../api/types";
import { withoutId } from "../noTarget";
import { stableId } from "../path/steps";

export interface Returned {
  /** The gene, with its version. */
  gene: string;
  /** Its IDs in the target database; none where that is Ensembl's genes, or gives it no ID. */
  ids: string[];
  /** The target database gives it no ID. */
  none: boolean;
}

/** The genes of the answer, each with its IDs in the target database. */
export function returnedBy(result: ConversionResult): Returned[] {
  const targets = new Map<string, string[]>(result.answer_genes.map((gene) => [gene, []]));
  if (!withoutId(result))
    for (const c of result.candidates) {
      const list = c.best ? targets.get(c.gene) : undefined;
      if (list && !list.includes(c.target)) list.push(c.target);
    }
  const others = [...targets].some(([gene, ids]) => ids.length > 0 && !ids.includes(gene));
  return [...targets].map(([gene, ids]) => ({
    gene,
    ids: ids.includes(gene) ? [] : ids,
    none: others && ids.length === 0,
  }));
}

/** The IDs of an only gene that stand at the end of its line. */
const ENDS_SHOWN = 3;

/** The IDs that the end of a gene's line gives, at any width: a few of an only gene, and the one of each gene of a tie,
 *  whose lines may have a row each. None where it says their number, or that there is none. */
export function givenAtEnd({ gene, ids, none }: Returned, only: boolean): readonly string[] {
  if (none) return [];
  if (!ids.length) return [gene];
  return ids.length <= (only ? ENDS_SHOWN : 1) ? ids : [];
}

/** What is listed under the drawing, which is what it leaves out: the genes whose IDs it only counts or that have
 *  several and no line, and the other genes without a line. */
export function listedUnder(
  returned: readonly Returned[],
  drawn: (gene: string) => boolean,
): { many: Returned[]; left: Returned[] } {
  const only = returned.length === 1;
  const many = returned.filter((r) => r.ids.length > 1 && !(drawn(r.gene) && givenAtEnd(r, only).length));
  return { many, left: returned.filter((r) => !drawn(r.gene) && !many.includes(r)) };
}

/** An answer as its page says it. In a tie nothing ranks the genes, so everything on the page names them in the order in
 *  which their lines stand in the drawing (`drawn`, IDs without versions), and those without a line after them; what is
 *  ranked keeps IDTrack's order. The candidates stay as they are: what is said of the first of them is of its path. */
export function inDrawnOrder(result: ConversionResult, drawn: readonly string[]): ConversionResult {
  if (!result.tie || result.answer_genes.length < 2) return result;
  const placeOf = (gene: string) => {
    const place = drawn.indexOf(stableId(gene));
    return place < 0 ? drawn.length : place;
  };
  const genes = result.answer_genes
    .map((gene, i) => ({ gene, read: result.answer_read[i] }))
    .sort((a, b) => placeOf(a.gene) - placeOf(b.gene));
  return {
    ...result,
    answer_genes: genes.map(({ gene }) => gene),
    answer_read: genes.flatMap(({ read }) => read ?? []),
  };
}

/** The candidates of an answer, those of its genes in the order it names these, then the others as IDTrack lists
 *  them. */
export function byAnswer(result: ConversionResult): Candidate[] {
  const placeOf = ({ best, gene }: Candidate) => {
    const place = best ? result.answer_genes.indexOf(gene) : -1;
    return place < 0 ? result.answer_genes.length : place;
  };
  return [...result.candidates].sort((a, b) => placeOf(a) - placeOf(b));
}

/** What is returned for the gene of a lane of the drawing, which has no version. */
export const returnedOf = (returned: readonly Returned[], gene: string): Returned | undefined =>
  returned.find((r) => stableId(r.gene) === gene);
