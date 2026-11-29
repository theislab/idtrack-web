// The parts of an answer's evidence marks (`lib/evidence.ts`), one class each, where the verdict and the Evidence tab
// write them: a mark's glyph (a caution a small triangle, a note a dot: shape and words, never colour alone), its title,
// its ways on, and what it rests on (what the result says, the limitation of IDTrack's documentation it falls under,
// and, for programs, IDTrack's meaning of the code it is read from and the code itself).
import type { EvidenceAsk, EvidenceMark } from "../lib/evidence";
import { detailWithout, meaningAdds, sentenceCase } from "../lib/evidenceWords";
import { Link, Prose } from "./ui";
import "../styles/evidence.css";

/** A mark's glyph: a caution's triangle, a note's dot (a shape, never colour alone). */
export function EvidenceGlyph({ tone }: { tone: EvidenceMark["tone"] }) {
  return tone === "caution" ? (
    <svg
      className="evidence__glyph evidence__glyph--caution"
      viewBox="0 0 10 10"
      width="10"
      height="10"
      aria-hidden="true"
    >
      <path d="M5 0.8 L9.4 9 L0.6 9 Z" />
    </svg>
  ) : (
    <svg
      className="evidence__glyph evidence__glyph--note"
      viewBox="0 0 10 10"
      width="10"
      height="10"
      aria-hidden="true"
    >
      <circle cx="5" cy="5" r="2.6" />
    </svg>
  );
}

/** The addresses a mark's ways on lead to: the identifier read at another release, a conversion that answers what the
 *  mark doubts. */
interface EvidenceLinks {
  readAtHref?: ((release: number) => string) | undefined;
  askHref?: ((ask: EvidenceAsk) => string) | undefined;
}

/** Whose words a class's meaning is, as the api's vocabulary marks it. */
function sourceLabel(source: string | null): string {
  return source === "idtrack" ? "IDTrack" : "This site's reading";
}

/** A mark's title, as the verdict writes its line ("Another gene may be the one meant: …" where another gene may be). */
export function MarkTitle({ mark }: { mark: EvidenceMark }) {
  return mark.alert ? (
    <>
      Another gene may be the one meant: <Prose text={mark.label} />
    </>
  ) : (
    <Prose text={sentenceCase(mark.label)} />
  );
}

/** A mark's ways on, each once: the identifier read at the release another reading holds, and the conversion that
 *  answers what the mark doubts. One function for the verdict's line and the Evidence tab, so each says them alike;
 *  `className` sets each on a line of its own (the card), else each follows the sentence. */
export function WayOn({
  mark,
  readAtHref,
  askHref,
  className,
}: {
  mark: EvidenceMark;
  readAtHref?: ((release: number) => string) | undefined;
  askHref?: ((ask: EvidenceAsk) => string) | undefined;
  className?: string;
}) {
  const links = [
    mark.readAt !== undefined && readAtHref ? (
      <Link key="read" to={readAtHref(mark.readAt)}>
        Read it at release {mark.readAt} →
      </Link>
    ) : null,
    mark.ask && askHref ? (
      <Link key="ask" to={askHref(mark.ask)}>
        {mark.ask.words} →
      </Link>
    ) : null,
  ].filter((link) => link !== null);
  if (!links.length) return null;
  return (
    <>
      {links.map((link) =>
        className ? (
          <span key={link.key} className={className}>
            {link}
          </span>
        ) : (
          <span key={link.key}> {link}</span>
        ),
      )}
    </>
  );
}

/** What a mark rests on, each said once: what the result says (the answer's own sentence, without the standing claim
 *  where `claimSaid` says the page states it in view), its ways on, one line naming the limitation of IDTrack's
 *  documentation it falls under, and, written flat after them, the class's meaning (where it adds to the answer's
 *  sentence, labelled by whose reading it is) and the field it is read from. */
export function EvidenceCard({
  mark,
  links,
  claimSaid = false,
}: {
  mark: EvidenceMark;
  links: EvidenceLinks;
  claimSaid?: boolean;
}) {
  const { readAtHref, askHref } = links;
  const adds = meaningAdds(mark);
  return (
    <span className="evidence__card">
      <span className="evidence__card-detail">
        <Prose text={detailWithout(mark, claimSaid)} />
      </span>
      <WayOn mark={mark} readAtHref={readAtHref} askHref={askHref} className="evidence__card-action" />
      {mark.limitation ? (
        <span className="evidence__card-limitation">
          <span className="evidence__card-source">Known limitation:</span>{" "}
          <a href={mark.limitation.href} target="_blank" rel="noreferrer">
            {mark.limitation.title}
            <span className="visually-hidden"> (IDTrack&apos;s documentation, opens in a new tab)</span>
            <span aria-hidden="true"> ↗</span>
          </a>
        </span>
      ) : null}
      {adds && mark.meaning ? (
        <span className="evidence__card-meaning">
          <span className="evidence__card-source">{sourceLabel(mark.source)}:</span> <Prose text={mark.meaning} />
        </span>
      ) : null}
      <span className="evidence__card-code">
        <span className="evidence__card-source">Read from the API&apos;s answer:</span>{" "}
        <span className="mono">{mark.code}</span>
      </span>
    </span>
  );
}
