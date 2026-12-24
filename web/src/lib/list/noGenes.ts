// The identifiers of a table that stand for no gene of the sample, told by their form alone: the RNA that a lab adds in
// known amounts (the ERCC controls, `ERCC-00002`), the sums a counting program writes among its genes (`__no_feature` of
// HTSeq, `N_unmapped` of STAR), and the proteins that a search program adds to those of the sample: the usual contaminants
// (`CON__P02769`) and the decoys that measure its errors (`REV__P05787`). They are part of the person's table and none of
// the genes that a sentence about it counts.
import { markOf } from "./forms";

/** In the order they are counted in. */
export const NO_GENES = ["contaminant", "decoy", "spike", "sum"] as const;
export type NoGene = (typeof NO_GENES)[number];

const SPIKE = /^ERCC-\d{5}$/i;
const SUM = /^(?:__[a-z_]+|N_(?:unmapped|multimapping|noFeature|ambiguous))$/;

/** What an identifier stands for that is no gene; null for every other. */
export const noGeneOf = (id: string): NoGene | null => (SPIKE.test(id) ? "spike" : SUM.test(id) ? "sum" : markOf(id));

/** Those of these identifiers that can stand for a gene. */
export const withoutNoGenes = (ids: readonly string[]): string[] => ids.filter((id) => noGeneOf(id) === null);

/** How many of these identifiers stand for no gene, by what they are. */
export function noGenesIn(ids: Iterable<string>): Record<NoGene, number> {
  const counts = { contaminant: 0, decoy: 0, spike: 0, sum: 0 };
  for (const id of ids) {
    const kind = noGeneOf(id);
    if (kind) counts[kind]++;
  }
  return counts;
}
