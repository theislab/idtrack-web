// Small parts of an answer's tables: the head of a part, and codes and matches by their titles (what a block's words
// mean is behind the (i) at its title: lib/terms.ts).
import type { ReactNode } from "react";
import { capitalized, matchParts, titleOf, type TermTable } from "../lib/vocabulary";
import { useVocabulary } from "../lib/vocabularyContext";

/** The head of a part of a panel: its title, what it counts, and its (i). */
export function PartHead({ title, count, info, id }: { title: string; count: string; info?: ReactNode; id?: string }) {
  return (
    <div className="part-head">
      <h3 className="figure-panel__subtitle" id={id}>
        {title} <span className="muted">{count}</span>
      </h3>
      {info}
    </div>
  );
}

/** A code of one of the api's tables by its title (`capital` where it opens a sentence). */
export function Code({ table, code, capital = false }: { table: TermTable; code: string; capital?: boolean }) {
  const title = titleOf(useVocabulary(), table, code);
  return <>{capital ? capitalized(title) : title}</>;
}

/** A match as idtrack writes it, by its parts' titles: its prefixes, then its step ("synonym, exact"). */
export function Match({ match }: { match: string }) {
  const vocabulary = useVocabulary();
  return (
    <span className="match">
      {matchParts(vocabulary, match)
        .map((part) => titleOf(vocabulary, part.role === "prefix" ? "matchPrefixes" : "matchSteps", part.code))
        .join(", ")}
    </span>
  );
}
