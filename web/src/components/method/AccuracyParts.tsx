// The parts of the accuracy's figures on the Method page (Accuracy.tsx, Rates.tsx): a family's name with its history
// mark and, on its (i), against which truth it is judged; a rate as published; the share of a row's lines judged, with
// what the lines not judged are; a wrong share's mark. Every number is the benchmarks' published results'
// (src/generated/benchmarks.json).
import {
  BENCHMARKS,
  benchmarkFile,
  familyRows,
  historyOf,
  judged,
  judgedText,
  judgeWords,
  placeUndetermined,
  rateText,
  truthFromIdtrack,
  truthLine,
  wrongInterval,
  type Family,
  type FamilyRow,
} from "../../lib/benchmarks";
import { bridgeLimitations } from "../../lib/method/limitations";
import { firstSentence } from "../../lib/method/readerText";
import { groupedInteger } from "../../lib/numbers";
import { Prose } from "../ui";
import { Expandable } from "../v2/Expandable";
import { HoverCard } from "../v2/HoverCard";
import { HistoryGlyph } from "./HistoryMark";
import { WrongMark } from "./WrongAxis";

const capitalised = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The longest clause of a truth's words that a value's card holds, in characters (about five lines of the card). */
const CARD_CLAUSE = 300;

/** The terms another family's truth defines (an item's lead, "the strict walk with living ids") that a text uses, each
 *  with its definition, so that a term is defined where a reader first meets it. */
function termsIn(text: string, own: Family): { term: string; meaning: string }[] {
  const lower = text.toLowerCase();
  const terms = new Map<string, string>();
  for (const f of BENCHMARKS.families)
    if (f.key !== own.key)
      for (const i of f.truth.items)
        if (i.part === null && lower.includes(i.lead.toLowerCase()) && !terms.has(i.lead)) terms.set(i.lead, i.text);
  return [...terms].map(([term, meaning]) => ({ term, meaning }));
}

/** The rest of a family's truth, one row away in its card: its document's words (marked as a quotation), the terms
 *  they use defined, the benchmarks' sentence on the shared table where the truth walks the history, the parts read
 *  from a checkout of IDTrack's code, and the link to its truth in full. */
function TruthInFull({ family }: { family: Family }) {
  const t = family.truth;
  const h = historyOf(family);
  const quoted = [t.opening, ...t.items.map((i) => `${i.lead}: ${i.text}`)].join(" ");
  return (
    <Expandable summary="Its truth, in full" className="accuracy__in-full">
      <span className="accuracy__card-line">
        In the benchmarks&apos; words:{" "}
        <q>
          <Prose text={t.opening} />
          {t.items.length ? (
            <>
              {" "}
              Its parts: <Prose text={t.items.map((i) => i.lead).join("; ")} />.
            </>
          ) : null}
        </q>
      </span>
      {termsIn(quoted, family).map((d) => (
        <span key={d.term} className="accuracy__card-line">
          <strong>
            <Prose text={capitalised(d.term)} />
          </strong>
          : <Prose text={d.meaning} />
        </span>
      ))}
      {h.reads ? (
        <span className="accuracy__card-line">
          <strong>
            Its truth walks Ensembl&apos;s history{h.reads === "some" ? ` in ${h.history.join(" and ")}` : ""}.
          </strong>{" "}
          In the benchmarks&apos; words:{" "}
          <q>
            <Prose text={BENCHMARKS.historyCaveat} />
          </q>
        </span>
      ) : null}
      {truthFromIdtrack(family).map((item) => (
        <span key={item.lead} className="accuracy__card-line">
          <strong>
            <Prose text={capitalised(item.lead)} />:
          </strong>{" "}
          <Prose text={firstSentence(item.text)} />
        </span>
      ))}
      <a className="accuracy__card-link" href={benchmarkFile(t.source)}>
        The section &ldquo;Truth&rdquo; of its document
      </a>
    </Expandable>
  );
}

/** A family's name with its history mark, and on its (i) (focus, pointing or a press) against which truth it is
 *  judged, in one sentence first, then what it asks, then the rest one row further. */
export function FamilyName({ family }: { family: Family }) {
  const [first] = familyRows(family);
  return (
    <span className="accuracy__family">
      <span className="accuracy__family-name">{family.title}</span>
      <HistoryGlyph family={family} />
      <HoverCard
        className="accuracy__about"
        triggerClassName="accuracy__about-button"
        label={`What ${family.title} is judged against`}
        trigger={
          <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true" focusable="false">
            <circle cx="8" cy="8" r="6.6" fill="none" stroke="currentColor" strokeWidth="1.3" />
            <path d="M8 7.2v4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            <circle cx="8" cy="4.9" r="0.9" fill="currentColor" />
          </svg>
        }
      >
        <span className="accuracy__measures">
          <span className="accuracy__card-line accuracy__card-lead">
            <strong>Truth:</strong> <Prose text={truthLine(family)} />, read by code written apart from IDTrack&apos;s.
          </span>
          <span className="accuracy__card-line">
            <strong>What it asks:</strong> <Prose text={family.measures} />
            {first?.judge ? `; judged ${judgeWords(first.judge).split(":")[0] ?? ""}` : ""}.
          </span>
          <TruthInFull family={family} />
        </span>
      </HoverCard>
    </span>
  );
}

/** What the lines a family does not judge are: its truth's words for the answers it leaves undetermined (each clause
 *  a card can hold; the others one link away, in its truth in full); where an
 *  answer at the old gene's place is among them, that a bridge's answer there is never counted right, with the
 *  limitations of IDTrack that size bridges. */
function NotJudged({ family }: { family: Family }) {
  // The clauses a card can hold (a sentence of up to three lines of the card); a longer one is in its truth in full.
  const clauses = family.truth.undetermined.filter((c) => c.length <= CARD_CLAUSE).map(capitalised);
  const bridges = placeUndetermined(family) ? bridgeLimitations() : [];
  return (
    <>
      {clauses.length ? (
        <span className="accuracy__judged-line">
          Not judged, in its truth&apos;s words:{" "}
          {clauses.map((c, i) => (
            <q key={i} className="accuracy__judged-clause">
              <Prose text={c} />
            </q>
          ))}
        </span>
      ) : null}
      {bridges.length ? (
        <span className="accuracy__judged-line">
          So an answer that a bridge reaches at the old gene&apos;s place is never counted right: this rate does not
          measure bridges. Their measured size is in IDTrack&apos;s limitations{" "}
          {bridges.map((b, i) => (
            <span key={b.anchor}>
              {i ? (i === bridges.length - 1 ? " and " : ", ") : ""}
              <a href={b.href}>{b.n}</a>
            </span>
          ))}
          .
        </span>
      ) : null}
      <a className="accuracy__card-link" href={benchmarkFile(family.truth.source)}>
        Its truth, in full
      </a>
    </>
  );
}

/** The share of a row's lines judged, with its counts and what the lines not judged are on focus, pointing or a
 *  press. */
export function Judged({ row, family }: { row: FamilyRow; family: Family }) {
  return (
    <HoverCard
      className="accuracy__judged"
      triggerClassName="accuracy__judged-button mono"
      trigger={<>judged {judgedText(row)}</>}
    >
      <span className="accuracy__judged-card">
        <span className="accuracy__judged-line">
          <span className="mono">{groupedInteger(row.right + row.wrong)}</span> of{" "}
          <span className="mono">{groupedInteger(row.n)}</span> lines judged right or wrong;{" "}
          <span className="mono">{groupedInteger(row.undetermined)}</span> undetermined (the truth cannot decide), not
          counted. Wrong: <span className="mono">{groupedInteger(row.wrong)}</span>.
        </span>
        <NotJudged family={family} />
      </span>
    </HoverCard>
  );
}

/** A rate as published, with the published text and its counts on focus where the page writes it otherwise. */
export function RateValue({ row, className = "" }: { row: FamilyRow; className?: string }) {
  const r = rateText(row.rate, row);
  if (!r.rounded) return <span className={`accuracy__rate mono ${className}`}>{r.text}</span>;
  return (
    <HoverCard
      className="accuracy__rated"
      triggerClassName={`accuracy__rate accuracy__rate--rounded mono ${className}`}
      trigger={r.text}
    >
      <span className="accuracy__judged-card">
        Published as <span className="mono">{r.published}</span>;{" "}
        <span className="mono">{groupedInteger(row.wrong)}</span> wrong of{" "}
        <span className="mono">{groupedInteger(row.right + row.wrong)}</span> judged, so the rate is written below 1.
      </span>
    </HoverCard>
  );
}

/** A wrong share's mark: the dot, its interval from the counts, the decades' lines. */
export function Mark({ row }: { row: FamilyRow }) {
  return (
    <WrongMark
      share={judged(row).wrongShare}
      interval={row.wrong ? wrongInterval(row) : null}
      className="accuracy__mark"
    />
  );
}
