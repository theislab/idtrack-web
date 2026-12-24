// An Ensembl ID says which organism it is of: `ENS`, the letters of the species (none for human), the letter of the
// feature, eleven digits. The server reads it in an identifier its graph does not hold (`other_organism` of the
// answer), so a mouse gene ID is said to be one before any other graph is asked and also where the server holds no mouse
// graph. What is typed has no answer yet: the search reads its species part itself, against each organism's plain gene
// ID (lib/examples.ts), never against a table kept here.
import type { ConversionResult } from "../api/types";
import { plainOf, plainOrganisms } from "./examples";
import { groupedInteger } from "./numbers";
import { commonName, organismName } from "./organismNames";

/** An Ensembl ID of another organism, and what it is an ID of (null: a feature the page has no word for). */
export interface OtherOrganismId {
  organism: string;
  feature: string | null;
}

const FEATURES: Partial<Record<string, string>> = { G: "gene", T: "transcript", P: "protein", E: "exon" };

/** An Ensembl ID's species part and its feature's letter, in capitals; null for any other text. */
function partsOf(text: string): { species: string; letter: string } | null {
  const [, species, letter] = /^(ENS[A-Z]*?)([GTPE])\d{11}(?:\.\d+)?$/i.exec(text.trim()) ?? [];
  return species && letter ? { species: species.toUpperCase(), letter: letter.toUpperCase() } : null;
}

/** The species part of an Ensembl ID (`ENSSSCG00000038317` -> `ENSSSC`; human's `ENSG...` -> `ENS`). */
export function ensemblSpecies(text: string): string | null {
  return partsOf(text)?.species ?? null;
}

/** What an Ensembl ID is an ID of, by its feature's letter ("gene", "transcript", "protein"); null for any other text. */
export function featureOf(text: string): string | null {
  return FEATURES[partsOf(text)?.letter ?? ""] ?? null;
}

/** The organisms whose Ensembl IDs begin with each species part, of those named. */
export function speciesOf(organisms: readonly string[]): ReadonlyMap<string, string> {
  return new Map(
    organisms.flatMap((organism): [string, string][] => {
      const species = ensemblSpecies(plainOf(organism)?.gene ?? "");
      return species ? [[species, organism]] : [];
    }),
  );
}

/** The part of an answer that says its identifier is another organism's. */
export type ForeignAnswer = Pick<ConversionResult, "query_id" | "other_organism">;

/** What an answer's identifier is where the server says it is an Ensembl ID of another organism; null else. */
export function otherOrganismId({ query_id, other_organism }: ForeignAnswer): OtherOrganismId | null {
  return other_organism === null ? null : { organism: other_organism, feature: featureOf(query_id) };
}

/** The identifiers of a list by the organism they are of: Ensembl IDs of others than the data's, by their form (how many
 *  of each organism, the most first), and all the rest, which the data may hold. Told as the list is pasted, before
 *  anything is asked. */
export interface ByOrganism {
  others: { organism: string; count: number }[];
  own: readonly string[];
}

export function byOrganism(identifiers: readonly string[], organism: string): ByOrganism {
  const species = speciesOf(plainOrganisms());
  const counts = new Map<string, number>();
  const own = identifiers.filter((id) => {
    const of = species.get(ensemblSpecies(id) ?? "");
    if (of === undefined || of === organism) return true;
    counts.set(of, (counts.get(of) ?? 0) + 1);
    return false;
  });
  const others = [...counts].map(([other, count]) => ({ organism: other, count })).sort((a, b) => b.count - a.count);
  return { others, own: others.length ? own : identifiers };
}

/** "These are mouse IDs.", "3 of these are mouse IDs and 1 is a pig ID."; empty where all are the data's own. */
export function othersWords({ others }: ByOrganism, all: number): string {
  const ids = (count: number, organism: string) =>
    count === 1 ? `a ${spoken(organism)} ID` : `${spoken(organism)} IDs`;
  const [first] = others;
  if (!first) return "";
  if (first.count === all) return `${all === 1 ? "This is" : "These are"} ${ids(all, first.organism)}.`;
  const parts = others.map(
    ({ organism, count }, i) =>
      `${groupedInteger(count)}${i ? "" : " of these"} ${count === 1 ? "is" : "are"} ${ids(count, organism)}`,
  );
  const last = parts.pop() ?? "";
  return `${parts.length ? `${parts.join(", ")} and ${last}` : last}.`;
}

/** An organism in a sentence: its common name, else its binomial. */
export const spoken = (organism: string) => commonName(organism) ?? organismName(organism);

/** "mouse gene ID", or "mouse Ensembl ID" where the feature is not one. */
export function idKind(organism: string, feature: string | null): string {
  return `${spoken(organism)} ${feature ?? "Ensembl"} ID`;
}

/** What the site converts, for an identifier of an organism it holds no graph of; null until the site's organisms are
 *  known. */
export function convertsWords(held: readonly string[]): string | null {
  const names = held.map(spoken);
  const last = names.pop();
  if (last === undefined) return null;
  return `This site converts ${names.length ? `${names.join(", ")} and ${last}` : last} identifiers for now.`;
}
