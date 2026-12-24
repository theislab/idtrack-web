// Texts and databases that do not meet. For a gene without an ID in the database asked, IDTrack looks up the genes of the
// best answer only: the other genes reached were not looked up there, and may have an ID.
import type { ConversionResult } from "../api/types";

/** Whether an answer found genes that have no ID in the database asked: IDTrack then lets the genes themselves stand in
 *  the place of the targets. Its status says `no_target`, or `tie` where the genes differ within a range of releases. */
export const withoutId = (result: Pick<ConversionResult, "answer_genes" | "answers_requested_database">): boolean =>
  result.answer_genes.length > 0 && !result.answers_requested_database;

/** What came back as the site tells it, on every page, in every copy and in every file: IDTrack's status, and
 *  `no_target` for every answer whose genes have no ID in the database asked. */
export const toldStatus = (
  result: Pick<ConversionResult, "status" | "answer_genes" | "answers_requested_database">,
): ConversionResult["status"] => (withoutId(result) ? "no_target" : result.status);

/** The genes of an answer without a target that were reached beside the best ones: their IDs were not looked up. */
export function notLookedUp(result: ConversionResult): string[] {
  if (!withoutId(result)) return [];
  const best = new Set(result.candidates.filter((c) => c.best).map((c) => c.gene));
  return [...new Set(result.candidates.map((c) => c.gene))].filter((gene) => !best.has(gene));
}
