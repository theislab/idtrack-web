// What an answer could not tell. The api adds to IDTrack's own answer who else had the text, how sure the answer is, the
// genes' symbols, their lives and more; a part that a fault kept from being made is named in `not_added`, and what stands
// in its place looks like "none". So whatever reads such a part and could say "none" asks here first, and the page says
// in one line what is missing. Such an answer is held by neither the server nor the page (api/client.ts), so asking again
// can bring it whole. Pure.
import type { ConversionResult } from "../../api/types";
import { joined } from "./said";

/** The parts the api adds, as `not_added` names them. */
export type Part =
  | "had_by"
  | "other_meanings"
  | "symbols_read"
  | "symbol_of"
  | "y_copies"
  | "certainty"
  | "form"
  | "current_version"
  | "symbols"
  | "display_names"
  | "authority_ids"
  | "path.lives";

type Parts = Partial<Pick<ConversionResult, "not_added">>;

/** Whether a part is missing from an answer, where its place says "none". */
export const isUntold = ({ not_added: missing }: Parts, ...parts: readonly Part[]): boolean =>
  parts.some((part) => missing?.includes(part));

/** Whether one gene came back, and nothing tells if another can be meant: such an answer is not settled, nor one to
 *  decide. */
export const isUnchecked = (result: Parts & Pick<ConversionResult, "answer_genes">): boolean =>
  result.answer_genes.length === 1 && isUntold(result, "certainty");

/** What the certainty of an answer rests on, and it: without any of them, another gene can go unsaid. */
const OF_OTHERS: readonly Part[] = ["had_by", "other_meanings", "symbols_read", "symbol_of", "y_copies", "certainty"];

/** What could not be told of an answer, in one sentence; null where all that bears on it was. */
export function untoldWords(result: ConversionResult): string | null {
  const { answer_genes: genes, query_id: query, read_at: read } = result;
  const text = query.trim();
  const own = genes.length > 1 ? "the genes’" : "the gene’s";
  const of: string[] = [];
  const add = (what: string) => of.push(`${of.length ? (genes.length > 1 ? "their" : "its") : own} ${what}`);
  if (genes.length && isUntold(result, "symbols")) add(genes.length > 1 ? "symbols" : "symbol");
  // Ensembl's own name stands only where a gene has no symbol.
  else if (isUntold(result, "display_names") && genes.some((gene) => !result.symbols[gene]))
    add(genes.length > 1 ? "names in Ensembl" : "name in Ensembl");
  if (read && isUntold(result, "path.lives")) add("history");
  if (genes.length && isUntold(result, "authority_ids")) add(`ID${genes.length > 1 ? "s" : ""} at the name authority`);
  const whether = [
    // A text that has no version, or that is an Ensembl ID, is asked for none.
    genes.length && /\.\d+$/.test(text) && isUntold(result, "current_version")
      ? "whether the ID has a newer version"
      : "",
    (!read || /^\d+$/.test(text)) && isUntold(result, "form") ? "what kind of identifier it is" : "",
    read && isUntold(result, ...OF_OTHERS) ? "whether another gene can be meant" : "",
  ].filter(Boolean);
  const all = [...of, ...whether];
  if (!all.length) return null;
  const words = joined(all);
  return `${words.charAt(0).toUpperCase()}${words.slice(1)} could not be told just now.`;
}
