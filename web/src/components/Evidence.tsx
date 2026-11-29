// The evidence of an answer a reader should weigh, where the answer is: one short mark per class (`lib/evidence.ts`),
// each opening on a press to what the result says, the limitation of IDTrack's documentation it falls under, and, for
// programs, IDTrack's meaning of the code it is read from and the code itself. A caution is marked by a small triangle, a note by a dot
// (shape and words, never colour alone). `compact` draws the marks small, at most `max` of them and "+ N more", for a
// table's cell.
import { useMemo } from "react";
import type { ConversionResult } from "../api/types";
import { evidenceOf, type EvidenceAsk, type EvidenceMark } from "../lib/evidence";
import { detailWithout, meaningAdds, sentenceCase } from "../lib/evidenceWords";
import { useVocabulary } from "../lib/vocabularyContext";
import { Link, Prose } from "./ui";
import "../styles/evidence.css";
import { Menu } from "./v2/Menu";
import { HoverCard } from "./v2/HoverCard";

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

function Mark({ mark, links, lines }: { mark: EvidenceMark; links: EvidenceLinks; lines: boolean }) {
  const words = mark.label.replace(/`/g, "");
  return (
    <li className={`evidence__mark evidence__mark--${mark.tone}`}>
      <Menu
        label={`${mark.tone === "caution" ? "Caution" : "Note"}: ${words}`}
        trigger={
          <>
            <EvidenceGlyph tone={mark.tone} />
            <span className="evidence__label">
              <Prose text={lines ? mark.line : mark.label} />
            </span>
          </>
        }
      >
        {<EvidenceCard mark={mark} links={links} />}
      </Menu>
    </li>
  );
}

/** The evidence marks of a result (none: nothing is drawn). */
export function Evidence({
  result,
  marks: given,
  compact = false,
  max = 3,
  readAtHref,
  askHref,
  label = "Evidence to weigh",
  lines = false,
}: {
  result: ConversionResult;
  /** The marks, where the caller has them already (else read from the result). */
  marks?: EvidenceMark[];
  compact?: boolean;
  /** In compact form, the marks drawn before "+ N more". */
  max?: number;
  /** The address that reads the identifier at another release (a mark of another meaning offers it). */
  readAtHref?: (release: number) => string;
  /** The address of a conversion a mark offers as the way on. */
  askHref?: (ask: EvidenceAsk) => string;
  /** The list's accessible name. */
  label?: string;
  /** Each mark by its one sentence that says why (the api's `line`), as a figure's cautions stand under it. */
  lines?: boolean;
}) {
  const vocabulary = useVocabulary();
  const marks = useMemo(() => given ?? evidenceOf(result, vocabulary), [given, result, vocabulary]);
  if (!marks.length) return null;
  const shown = compact ? marks.slice(0, max) : marks;
  const rest = marks.length - shown.length;
  return (
    <ul className={`evidence ${compact ? "evidence--compact" : ""}`} aria-label={label}>
      {shown.map((mark) => (
        <Mark key={`${mark.kind}|${mark.label}`} mark={mark} links={{ readAtHref, askHref }} lines={lines} />
      ))}
      {rest > 0 ? (
        <li className="evidence__mark evidence__mark--more">
          <HoverCard
            label={`${rest} more: ${marks
              .slice(shown.length)
              .map((m) => m.label.replace(/`/g, ""))
              .join("; ")}`}
            trigger={<>+ {rest} more</>}
          >
            {
              <span className="evidence__card">
                {marks.slice(shown.length).map((m) => (
                  <span key={`${m.kind}|${m.label}`} className="evidence__card-detail">
                    <EvidenceGlyph tone={m.tone} /> <Prose text={m.label} />
                  </span>
                ))}
              </span>
            }
          </HoverCard>
        </li>
      ) : null}
    </ul>
  );
}
