// Small parts the panels of a result share: the panel of the figure, codes with their meaning on focus, a match read
// into its parts, a value cut after six digits, a criterion's value.
import type { ReactNode } from "react";
import type { Candidate } from "../api/types";
import { MATCH_WORDS } from "../lib/answerLinks";
import { shortScore } from "../lib/resultWords";
import { criterionValue, firstWords } from "../lib/values";
import { matchParts, spaced, type Criterion } from "../lib/vocabulary";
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

/** The words of a reason whose code abbreviates them (any other reads as its code spaced). */
const REASON_WORDS: Record<string, string> = {
  no_path_to_target: "no path to the target release",
  no_id_in_final_database: "no id in the target database",
};

/** The code of a status or reason, in words, with its meaning and the code on a press. */
function Code({ code, meaning }: { code: string; meaning: string | null | undefined }) {
  return <Term code={code} meaning={meaning} words={REASON_WORDS[code]} />;
}

/** Every reason of a result, the first (`reason`) first, each with its meaning on focus. */
export function Reasons({ codes }: { codes: readonly string[] }) {
  const vocabulary = useVocabulary();
  return (
    <>
      {codes.map((code) => (
        <span key={code}>
          {" "}
          <Code code={code} meaning={vocabulary.reasons.get(code)} />
        </span>
      ))}
    </>
  );
}

/** A match as idtrack writes it, in words: its prefixes, then its step, each with its meaning and code on a press. */
export function Match({ match }: { match: string }) {
  const vocabulary = useVocabulary();
  const parts = matchParts(vocabulary, match);
  return (
    <span className="match">
      {parts.map((part, i) => (
        <span key={`${part.code}|${i}`}>
          <Term code={part.code} meaning={part.meaning} words={MATCH_WORDS[part.code] ?? spaced(part.code)} />
          {i < parts.length - 1 ? ", " : ""}
        </span>
      ))}
    </span>
  );
}

/** A value as a text of IDTrack: every decimal of more than six significant digits cut after its sixth with "…" (never
 *  rounded), and, where it is cut or something is said of it, the whole value as IDTrack gave it and what is said a
 *  press or a pointing away (read out in place of the cut text). */
function CutValue({ text, note }: { text: string; note?: string | undefined }) {
  const cut = text.replace(/\d+\.\d+/g, (m) => shortScore(Number(m)).text);
  if (cut === text && !note) return <Mono>{text}</Mono>;
  if (cut === text)
    return (
      <HoverCard triggerClassName="value-tip" trigger={<span className="mono">{text}</span>}>
        {<span className="term__card">{note}</span>}
      </HoverCard>
    );
  return (
    <HoverCard
      triggerClassName="value-tip"
      trigger={
        <>
          <span className="mono" aria-hidden="true">
            {cut}
          </span>
          <span className="visually-hidden">{text}</span>
        </>
      }
    >
      {
        <span className="term__card">
          As IDTrack gave it: <span className="mono">{text}</span>
          {note ? (
            <>
              . <span className="term__meaning">{note}</span>
            </>
          ) : null}
        </span>
      }
    </HoverCard>
  );
}

/** The criterion's value of a candidate, typed, with the sort-key mark where the api gives no reading of its parts;
 *  cut after six digits as `CutValue` cuts it, and what is said of the value itself (absent, a tuple as IDTrack gives
 *  it) a press or a pointing away, never a native title. How the criterion ranks is said once, by the criterion's name
 *  (`CriterionTerm`). */
export function CriterionValue({ criterion, candidate }: { criterion: Criterion; candidate: Candidate }) {
  const shown = criterionValue(criterion, candidate);
  return <CutValue text={shown.text} note={shown.note} />;
}

/** A criterion by its name, opening on a press to IDTrack's meaning, how it ranks (which value of each field it compares
 *  ranks first) and its code. */
export function CriterionTerm({ criterion }: { criterion: Criterion }) {
  if (!criterion.meaning && !criterion.fields.length) return <span className="term">{spaced(criterion.code)}</span>;
  return (
    <HoverCard triggerClassName="term" trigger={<>{spaced(criterion.code)}</>}>
      {
        <span className="term__card">
          {criterion.meaning ? (
            <span className="term__meaning">
              <Prose text={criterion.meaning} />
            </span>
          ) : null}
          {criterion.fields.length ? (
            <span className="term__rule"> {criterion.fields.map(firstWords).join("; ")}.</span>
          ) : null}{" "}
          <code className="term__code mono">{criterion.code}</code>
        </span>
      }
    </HoverCard>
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
