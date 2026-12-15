// The parts of the accuracy's figures on the Method page (Accuracy.tsx, Rates.tsx): a family's name with its history
// mark and, on its (i), against which truth it is judged; a rate as published; the share of a row's lines judged, with
// what the lines not judged are; a wrong share's mark. Every number is the benchmarks' published results'
// (src/generated/benchmarks.json).
import {
  BENCHMARKS,
  besideItems,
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
import { firstSentence } from "../../lib/method/readerText";
import { groupedInteger } from "../../lib/numbers";
import { Prose } from "../ui";
import { HoverCard } from "../v2/HoverCard";
import { HistoryGlyph } from "./HistoryMark";
import { WrongMark } from "./WrongAxis";
import { InfoMark } from "../v2/InfoMark";

const capitalised = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The longest clause of a truth's words that its fold quotes, in characters (about five lines). */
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

/** The rest of a family's truth, flat in its fold ("Its truth", Benchmarks.tsx): the terms its document's words use,
 *  defined; the benchmarks' sentence on the shared table where the truth walks the history; the parts read from a
 *  checkout of IDTrack's code; what it leaves undetermined, in its truth's words. */
export function TruthInFull({ family }: { family: Family }) {
  const t = family.truth;
  const h = historyOf(family);
  const quoted = [t.opening, ...t.items.map((i) => `${i.lead}: ${i.text}`)].join(" ");
  const clauses = t.undetermined.filter((c) => c.length <= CARD_CLAUSE).map(capitalised);
  return (
    <>
      {termsIn(quoted, family).map((d) => (
        <p key={d.term} className="bench__truth bench__quote">
          <strong>
            <Prose text={capitalised(d.term)} />
          </strong>
          : <Prose text={d.meaning} />
        </p>
      ))}
      {h.reads ? (
        <p className="bench__truth">
          <strong>
            Its truth walks Ensembl&apos;s history{h.reads === "some" ? ` in ${h.history.join(" and ")}` : ""}.
          </strong>{" "}
          In the benchmarks&apos; words:{" "}
          <q>
            <Prose text={BENCHMARKS.historyCaveat} />
          </q>
        </p>
      ) : null}
      {truthFromIdtrack(family).map((item) => (
        <p key={item.lead} className="bench__truth">
          <strong>
            <Prose text={capitalised(item.lead)} />:
          </strong>{" "}
          <Prose text={firstSentence(item.text)} />
        </p>
      ))}
      {clauses.length ? (
        <p className="bench__truth bench__quote">
          Not judged, in its truth&apos;s words:{" "}
          {clauses.map((c, i) => (
            <q key={i} className="accuracy__judged-clause">
              <Prose text={c} />
            </q>
          ))}
        </p>
      ) : null}
    </>
  );
}

/** A family's name with its history mark, and on its (i) (a hint: pointing or focus) against which truth it is
 *  judged, in one sentence, with what its document keeps beside the truth and, for a family scored under two judges,
 *  its rate in the organism in view by each. The rest of its truth is in its fold on "Each family whole". */
export function FamilyName({ family, organism, name }: { family: Family; organism?: string; name?: string }) {
  const groups = familyRows(family);
  const [first] = groups;
  const byJudge =
    organism && groups.length > 1
      ? groups.flatMap((g) => {
          const row = g.rows.get(organism);
          return row && g.judge ? [{ judge: g.judge, row }] : [];
        })
      : [];
  return (
    <span className="accuracy__family">
      <span className="accuracy__family-name">{name ?? family.title}</span>
      <HistoryGlyph family={family} />
      <HoverCard
        className="accuracy__about"
        triggerClassName="accuracy__about-button"
        label={`What ${name ?? family.title} is judged against`}
        trigger={<InfoMark />}
      >
        <span className="accuracy__measures">
          <span className="accuracy__card-line accuracy__card-lead">
            <strong>Truth:</strong> <Prose text={truthLine(family)} />, read by code written apart from IDTrack&apos;s.
            {besideItems(family).map((b) => (
              <span key={b.lead}>
                {" "}
                <Prose text={b.lead} />: {b.qualifier}.
              </span>
            ))}
          </span>
          {byJudge.length ? (
            <span className="accuracy__card-line">
              {byJudge.map((j, i) => (
                <span key={j.judge}>
                  {i ? "; " : ""}
                  <span className="mono">{rateText(j.row.rate, j.row).text}</span> {judgeWords(j.judge).split(":")[0]}
                </span>
              ))}
              .
            </span>
          ) : first?.judge ? (
            <span className="accuracy__card-line">Judged {judgeWords(first.judge).split(":")[0]}.</span>
          ) : null}
        </span>
      </HoverCard>
    </span>
  );
}

/** How a family's rate treats a bridge's answers, where its truth leaves an answer at the old gene's place
 *  undetermined (the limitations that size bridges are on the Limitations tab). */
function NotJudged({ family }: { family: Family }) {
  if (!placeUndetermined(family)) return null;
  return (
    <span className="accuracy__judged-line">
      A bridge&apos;s answer at the old gene&apos;s place is undetermined, never right; elsewhere, wrong: the rate does
      not credit bridges.
    </span>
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
          Undetermined, not counted: <span className="mono">{groupedInteger(row.undetermined)}</span> of{" "}
          <span className="mono">{groupedInteger(row.n)}</span> lines. Wrong:{" "}
          <span className="mono">{groupedInteger(row.wrong)}</span> of{" "}
          <span className="mono">{groupedInteger(row.right + row.wrong)}</span> judged.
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

/** IDTrack's listing beside its answer's rate (every gene a statement names, not only the answer), as published;
 *  nothing for a family whose lines have one reading each. */
export function ListingValue({ row }: { row: FamilyRow }) {
  if (!row.listing) return null;
  return (
    <span className="muted small">
      {" "}
      listing <span className="mono">{rateText(row.listing.rate, row.listing).text}</span>
    </span>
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
