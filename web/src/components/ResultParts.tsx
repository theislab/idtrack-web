// Small parts the panels of a result share: the panel of the figure, codes by their titles with their meaning on
// focus, a match read into its parts, a score cut after six digits.
import type { ReactNode } from "react";
import { shortScore } from "../lib/resultWords";
import { capitalized, matchParts, spaced, titleOf, type TermTable } from "../lib/vocabulary";
import { useVocabulary } from "../lib/vocabularyContext";
import { Mono, Prose } from "./ui";
import { HoverCard } from "./v2/HoverCard";

/** One panel of the result's figure: its letter, its title, what stands beside the title, its content. */
export function FigurePanel({
  letter,
  title,
  id,
  aside,
  children,
  className = "",
}: {
  /** A panel's letter, where the panels stand as a figure's (a, b, c); none inside a tab. */
  letter?: string;
  title: string;
  id: string;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`figure-panel ${className}`} id={id} aria-labelledby={`${id}-title`}>
      <header className="figure-panel__head">
        {letter ? (
          <span className="panel-letter" aria-hidden="true">
            {letter}
          </span>
        ) : null}
        <h2 id={`${id}-title`} className="figure-panel__title">
          {title}
        </h2>
        {aside ? <div className="figure-panel__aside">{aside}</div> : null}
      </header>
      {children}
    </section>
  );
}

/** A code of the api in words (its code spaced, or the words given), opening on a press to idtrack's meaning and the
 *  code itself as the api writes it (for programmers). Without a meaning, the words alone. */
export function Term({
  code,
  meaning,
  words,
  className = "",
}: {
  code: string;
  meaning: string | null | undefined;
  words?: ReactNode;
  className?: string;
}) {
  const shown = words ?? spaced(code);
  if (!meaning) return <span className={`term ${className}`}>{shown}</span>;
  return (
    <HoverCard triggerClassName={`term ${className}`} trigger={<>{shown}</>}>
      {
        <span className="term__card">
          <span className="term__meaning">
            <Prose text={meaning} />
          </span>{" "}
          <code className="term__code mono">{code}</code>
        </span>
      }
    </HoverCard>
  );
}

/** A code of one of the api's tables by its title (`titleOf`; `capital` where it opens a sentence), its meaning and
 *  the code itself on pointing at it. */
export function Code({ table, code, capital = false }: { table: TermTable; code: string; capital?: boolean }) {
  const vocabulary = useVocabulary();
  const title = titleOf(vocabulary, table, code);
  return (
    <Term code={code} meaning={vocabulary[table].get(code)?.meaning} words={capital ? capitalized(title) : title} />
  );
}

/** A match as idtrack writes it, by its parts' titles: its prefixes, then its step, each with its meaning and code on a
 *  press. */
export function Match({ match }: { match: string }) {
  const vocabulary = useVocabulary();
  const parts = matchParts(vocabulary, match);
  return (
    <span className="match">
      {parts.map((part, i) => (
        <span key={`${part.code}|${i}`}>
          <Term
            code={part.code}
            meaning={part.meaning}
            words={titleOf(vocabulary, part.role === "prefix" ? "matchPrefixes" : "matchSteps", part.code)}
          />
          {i < parts.length - 1 ? ", " : ""}
        </span>
      ))}
    </span>
  );
}

/** A score in a table: its first six significant digits and "…" where more follow (`shortScore`); the whole value as
 *  idtrack gave it a press or a pointing away (also on focus), read out in place of the shortened text, and in the
 *  candidate's record. */
export function ScoreValue({ score, strong = false }: { score: number; strong?: boolean }) {
  const { text, exact } = shortScore(score);
  if (text === exact) return <Mono strong={strong}>{exact}</Mono>;
  return (
    <HoverCard
      triggerClassName={`score-value value-tip ${strong ? "mono--strong" : ""}`}
      trigger={
        <>
          <span className="mono" aria-hidden="true">
            {text}
          </span>
          <span className="visually-hidden">{exact}</span>
        </>
      }
    >
      {
        <span className="term__card">
          As IDTrack gave it: <span className="mono">{exact}</span>
        </span>
      }
    </HoverCard>
  );
}
