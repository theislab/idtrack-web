// The words of the api's tables that a block of a page uses, with their meanings: the list its (i) gives under the text
// (components/v2/InfoPanel.tsx), in the block's order, each word once, a word without a meaning left out.
import { codeHref } from "./docs/codes";
import { capitalized, FAMILIES, matchParts, meaningOf, titleOf, type TermTable, type Vocabulary } from "./vocabulary";

export interface InfoTerm {
  /** The word as the page writes it, its code as the api writes it, what it means, and where the code stands. */
  word: string;
  code: string;
  meaning: string;
  to: string;
}

export function termsOf(
  vocabulary: Vocabulary,
  used: Iterable<readonly [table: TermTable, code: string | null | undefined]>,
): InfoTerm[] {
  const terms = new Map<string, InfoTerm>();
  for (const [table, code] of used) {
    if (!code || terms.has(code)) continue;
    const meaning = meaningOf(vocabulary, table, code);
    if (!meaning) continue;
    const word = capitalized(titleOf(vocabulary, table, code));
    terms.set(code, { word, code, meaning, to: codeHref(FAMILIES[table], code) });
  }
  return [...terms.values()];
}

/** The parts of a match (its prefixes, then its step) as the words of a block. */
export function matchTerms(vocabulary: Vocabulary, match: string | null): (readonly [TermTable, string])[] {
  if (match === null) return [];
  return matchParts(vocabulary, match).map(
    (part) => [part.role === "prefix" ? "matchPrefixes" : "matchSteps", part.code] as const,
  );
}
