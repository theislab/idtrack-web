// The genes of a join that lie outside the reference sequence, on a haplotype, a patch or an alternative locus, each with
// the gene on the reference sequence that it is a copy of. An ID of `HLA-DRA` on a haplotype and its ID on the reference
// are two genes to Ensembl and one to a reader, so a join pairs them, and marks that it did. The data names the gene: the
// answer of the symbol of both is the one on the reference, and lists the others as its copies elsewhere.
import type { BatchRequest } from "../../api/types";
import { bodyOf, type Engine } from "../list/run";
import { joinPairs, type JoinRows, type References } from "./pairs";

/** The symbols to ask: of the genes outside the reference sequence that meet none of the other list. */
export function symbolsToAsk(rows: JoinRows): string[] {
  const { alone } = joinPairs(rows, null);
  const outside = [...alone.a, ...alone.b].filter((f) => f.outside && f.genes.length === 1 && f.symbol !== "");
  return [...new Set(outside.map((f) => f.symbol))];
}

/** The gene on the reference sequence of each such gene, for as many of them as the data names one; null where it could
 *  not be asked. `ask` waits out what passes. */
export async function referencesOf(
  rows: JoinRows,
  bound: number,
  ask: (body: Required<BatchRequest>) => ReturnType<Engine["ask"]>,
): Promise<References | null> {
  return referencesOfSymbols(symbolsToAsk(rows), rows.summary.to_release, bound, ask);
}

/** The gene on the reference sequence that goes by each of these symbols, by its copies elsewhere. */
export async function referencesOfSymbols(
  symbols: readonly string[],
  to: number,
  bound: number,
  ask: (body: Required<BatchRequest>) => ReturnType<Engine["ask"]>,
): Promise<References | null> {
  const found = new Map<string, string>();
  for (let i = 0; i < symbols.length; i += bound) {
    const body = bodyOf(
      { from: to, to, database: null, source: null, inference: true },
      symbols.slice(i, i + bound),
      null,
    );
    try {
      const { data } = await ask(body);
      for (const { answer_genes: genes, alternative_locus_genes: copies } of data.results) {
        const [gene] = genes;
        if (gene !== undefined && genes.length === 1) for (const copy of copies) found.set(copy, gene);
      }
    } catch {
      return null;
    }
  }
  return found;
}
