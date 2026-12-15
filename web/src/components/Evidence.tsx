// The parts of an answer's evidence marks (`lib/evidence.ts`), one note code each, where the verdict and the Evidence
// tab write them: a mark's glyph (a warning a small triangle, a fact a dot: shape and words, never colour alone), its
// title, its way on, and what it rests on (IDTrack's sentences of the answer, the limitation of IDTrack's documentation
// the code falls under, and, for programs, IDTrack's meaning of the code and the field it is read from).
import docs from "../generated/idtrack_docs.json";
import { BOUND_BY_THE_SERVER, type EvidenceMark, type EvidenceTone } from "../lib/evidence";
import { meaningAdds, sentenceCase } from "../lib/evidenceWords";
import { groupedInteger } from "../lib/numbers";
import { href } from "../lib/router";
import { useLimits } from "../lib/vocabularyContext";
import { Link, Mono, Prose } from "./ui";
import "../styles/evidence.css";

/** A mark's glyph: a warning's triangle, a fact's dot (a shape, never colour alone). */
export function EvidenceGlyph({ tone }: { tone: EvidenceTone }) {
  return tone === "warning" ? (
    <svg
      className="evidence__glyph evidence__glyph--warning"
      viewBox="0 0 10 10"
      width="10"
      height="10"
      aria-hidden="true"
    >
      <path d="M5 0.8 L9.4 9 L0.6 9 Z" />
    </svg>
  ) : (
    <svg
      className="evidence__glyph evidence__glyph--fact"
      viewBox="0 0 10 10"
      width="10"
      height="10"
      aria-hidden="true"
    >
      <circle cx="5" cy="5" r="2.6" />
    </svg>
  );
}

/** A mark's title as the head of its line (the note code's title in the vocabulary). */
export function MarkTitle({ mark }: { mark: EvidenceMark }) {
  return <Prose text={sentenceCase(mark.label)} />;
}

/** A mark's way on: the identifier read at a release at which the string reads otherwise. One function for the
 *  verdict's line and the Evidence tab, so each says it alike; `className` sets it on a line of its own (the card),
 *  else it follows the line. */
export function WayOn({
  mark,
  readAtHref,
  className,
}: {
  mark: EvidenceMark;
  readAtHref?: ((release: number) => string) | undefined;
  className?: string;
}) {
  if (mark.readAt === undefined || !readAtHref) return null;
  const link = <Link to={readAtHref(mark.readAt)}>Read it at release {mark.readAt} →</Link>;
  return className ? <span className={className}>{link}</span> : <> {link}</>;
}

/** For a note whose way on, in IDTrack's sentence, is a larger `budget_states` (`BOUND_BY_THE_SERVER`): the bound
 *  this server sets on every search, which no request can raise, and IDTrack's own default, under which IDTrack itself
 *  follows the reading. One function for the verdict's line, the Evidence tab and a list's row; `className` sets it on
 *  a line of its own, else it follows the line. */
export function BoundHere({ code, className }: { code: string; className?: string }) {
  const limits = useLimits();
  if (!BOUND_BY_THE_SERVER.has(code)) return null;
  const words = (
    <>
      This server stops every search at{" "}
      {limits ? (
        <>
          <Mono>{groupedInteger(limits.search_states)}</Mono> states
        </>
      ) : (
        "its bound of states"
      )}
      , which no request can raise (<Link to={href("/method", { about: "limits" })}>its limits</Link>); IDTrack itself,
      at its default of <Mono>{groupedInteger(docs.searchBudget.budget)}</Mono>, follows the reading.
    </>
  );
  return className ? <span className={className}>{words}</span> : <> {words}</>;
}

/** What a mark rests on, each said once: IDTrack's sentence of each note of the code, its way on, the limitation of
 *  IDTrack's documentation it falls under (its title, a link to its section, and its lead sentence), and, written flat
 *  after them, IDTrack's meaning of the code (where it adds to the sentences) and the field it is read from. */
export function EvidenceCard({
  mark,
  readAtHref,
}: {
  mark: EvidenceMark;
  readAtHref?: ((release: number) => string) | undefined;
}) {
  const adds = meaningAdds(mark);
  return (
    <span className="evidence__card">
      {mark.texts.map((text, i) => (
        <span key={i} className="evidence__card-detail">
          <Prose text={text} />
        </span>
      ))}
      <BoundHere code={mark.kind} className="evidence__card-detail" />
      <WayOn mark={mark} readAtHref={readAtHref} className="evidence__card-action" />
      {mark.limitation ? (
        <span className="evidence__card-limitation">
          <span className="evidence__card-source">Known limitation:</span>{" "}
          <a href={mark.limitation.href} target="_blank" rel="noreferrer">
            <Prose text={mark.limitation.title} />
            <span className="visually-hidden"> (IDTrack&apos;s documentation, opens in a new tab)</span>
            <span aria-hidden="true"> ↗</span>
          </a>
          {mark.limitation.lead ? (
            <>
              {" "}
              <Prose text={mark.limitation.lead} />
            </>
          ) : null}
        </span>
      ) : null}
      {adds && mark.meaning ? (
        <span className="evidence__card-meaning">
          <span className="evidence__card-source">IDTrack:</span> <Prose text={mark.meaning} />
        </span>
      ) : null}
      <span className="evidence__card-code">
        <span className="evidence__card-source">Read from the API&apos;s answer:</span>{" "}
        <span className="mono">{mark.code}</span>
      </span>
    </span>
  );
}
