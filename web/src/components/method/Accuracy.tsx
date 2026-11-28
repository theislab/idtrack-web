// How often IDTrack is right, on the Method page. The section's lede says first, measured and scoped, how often IDTrack
// agrees with a separate reading of Ensembl's records and the authorities, by code written apart from IDTrack's. Then
// tabs: one organism at a time (a segmented control, the organism kept in the address), each benchmark family's rate
// of right answers under the judge its document says to read, the share of its lines judged beside it (what the lines
// not judged are, one gesture away), and its wrong share as a dot with its interval on one logarithmic axis shared by
// every row; against which truth each family is judged in one sentence on its (i), the rest one row further, the
// families whose truth walks Ensembl's history marked by one keyed glyph. Behind tabs: every organism at once (the
// matrix), each family drawn whole (Benchmarks.tsx, AccuracyPanel) and the other tools on the same lines (Tools.tsx:
// first that it is not a ranking, then panel g, then the comparison's limits as IDTrack's documentation states them).
// Every number is the benchmarks' published results' (src/generated/benchmarks.json).
import {
  BENCHMARK_ORGANISMS,
  BENCHMARKS,
  benchmarkFile,
  familyRows,
  historyOf,
  judged,
  judgedText,
  judgeWords,
  organismWord,
  placeUndetermined,
  rateRange,
  rateText,
  truthFromIdtrack,
  truthLine,
  wrongInterval,
  type Family,
  type FamilyRow,
} from "../../lib/benchmarks";
import { bridgeLimitations } from "../../lib/method/limitations";
import { firstSentence } from "../../lib/method/readerText";
import { groupedInteger, plural } from "../../lib/numbers";
import { useOrganisms } from "../../lib/organisms";
import { navigate, useLocation } from "../../lib/router";
import { Prose } from "../ui";
import { CaptionMore } from "../v2/CaptionMore";
import { Expandable } from "../v2/Expandable";
import { HoverCard } from "../v2/HoverCard";
import { useSiteOrder } from "../../lib/siteOrder";
import { OrganismChoice } from "../v2/OrganismChoice";
import { Tabs } from "../v2/Tabs";
import { AccuracyPanel } from "./Benchmarks";
import { FigureKey } from "./FigureKey";
import { HistoryGlyph, HistoryKey } from "./HistoryMark";
import { ComparisonLimits, NotRanking, ToolsPanel } from "./Tools";
import { WrongAxis, WrongMark } from "./WrongAxis";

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
function FamilyName({ family }: { family: Family }) {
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
function Judged({ row, family }: { row: FamilyRow; family: Family }) {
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
function RateValue({ row, className = "" }: { row: FamilyRow; className?: string }) {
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
function Mark({ row }: { row: FamilyRow }) {
  return (
    <WrongMark
      share={judged(row).wrongShare}
      interval={row.wrong ? wrongInterval(row) : null}
      className="accuracy__mark"
    />
  );
}

/** The axis's head: the measure and its labelled ticks, once for every row under it. */
function AxisHead() {
  return (
    <span className="accuracy__axis-head">
      <span className="accuracy__axis-name">Wrong / judged, log scale</span>
      <WrongAxis labels />
    </span>
  );
}

/** The organism of the accuracy chosen: the address's (`?organism=`) where the benchmarks measured it, else the
 *  organism in view where they did, else the first. */
function useAccuracyOrganism(order: readonly string[]): [string, (organism: string) => void] {
  const { current } = useOrganisms();
  const location = useLocation();
  const asked = location.search.get("organism");
  const organism =
    asked && BENCHMARK_ORGANISMS.includes(asked)
      ? asked
      : current && BENCHMARK_ORGANISMS.includes(current.organism)
        ? current.organism
        : (order[0] ?? "");
  const choose = (next: string) => {
    const search = new URLSearchParams(window.location.search);
    search.set("organism", next);
    navigate(`${window.location.pathname}?${search.toString()}`, { replace: true });
  };
  return [organism, choose];
}

/** Every family's rate for one organism, chosen with a segmented control (kept in the address). */
function OneOrganism() {
  const order = useSiteOrder(BENCHMARK_ORGANISMS);
  const [organism, choose] = useAccuracyOrganism(order);
  return (
    <div className="accuracy__one">
      <OrganismChoice
        className="accuracy__organisms"
        label="The organism measured"
        value={organism}
        onChange={choose}
        among={BENCHMARK_ORGANISMS}
      />
      <div
        className="accuracy__frame"
        role="region"
        aria-label={`Right / judged per family, ${organismWord(organism)}`}
      >
        <table className="accuracy__table">
          <thead>
            <tr>
              <th scope="col">Family</th>
              <th scope="col" className="num accuracy__rate-head">
                Right / judged
              </th>
              <th scope="col" className="accuracy__judged-head">
                <span className="visually-hidden">Share of the lines judged</span>
              </th>
              <th scope="col" className="accuracy__axis-col">
                <AxisHead />
              </th>
            </tr>
          </thead>
          <tbody>
            {BENCHMARKS.families.map((family) => {
              const [first] = familyRows(family);
              if (!first) return null;
              const row = first.rows.get(organism);
              return (
                <tr key={family.key}>
                  <th scope="row">
                    <FamilyName family={family} />
                  </th>
                  {row ? (
                    <>
                      <td className="num">
                        <RateValue row={row} />
                      </td>
                      <td className="accuracy__judged-cell">
                        <Judged row={row} family={family} />
                      </td>
                      <td className="accuracy__axis-col">
                        <Mark row={row} />
                      </td>
                    </>
                  ) : (
                    <td colSpan={3} className="muted accuracy__none">
                      no set for this organism
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Every family's rate in every organism (the matrix), each cell's mark on the axis labelled at its column's head. */
function AllOrganisms() {
  const order = useSiteOrder(BENCHMARK_ORGANISMS);
  // The columns stand in the site's order, which the server's list of graphs gives: until it is read the matrix keeps
  // its place unseen, so that no column moves after it is drawn.
  const { status } = useOrganisms();
  return (
    <div
      className={`accuracy__frame${status === "loading" ? " accuracy__frame--settling" : ""}`}
      role="region"
      aria-label="Right / judged per family and organism"
      tabIndex={0}
    >
      <table className="accuracy__table accuracy__table--all">
        <thead>
          <tr>
            <th scope="col">Family</th>
            {order.map((o) => (
              <th key={o} scope="col" className="num">
                {capitalised(organismWord(o))}
              </th>
            ))}
          </tr>
          <tr className="accuracy__axis-row">
            <td>
              <span className="accuracy__axis-name">Right / judged; judged share; wrong / judged, log scale</span>
            </td>
            {order.map((o) => (
              <td key={o}>
                <WrongAxis labels />
              </td>
            ))}
          </tr>
        </thead>
        <tbody>
          {BENCHMARKS.families.map((family) => {
            const [first] = familyRows(family);
            if (!first) return null;
            return (
              <tr key={family.key}>
                <th scope="row">
                  <FamilyName family={family} />
                </th>
                {order.map((o) => {
                  const row = first.rows.get(o);
                  return (
                    <td key={o} className="num" data-label={organismWord(o)}>
                      {row ? (
                        <span className="accuracy__cell">
                          <RateValue row={row} />
                          <Judged row={row} family={family} />
                          <Mark row={row} />
                        </span>
                      ) : (
                        <span className="muted accuracy__none">no set</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** The other tools on the same lines: first that it is not a ranking, then panel g, then the comparison's limits. */
function OtherTools() {
  return (
    <>
      <NotRanking />
      <ToolsPanel />
      <ComparisonLimits />
    </>
  );
}

/** The section's first sentence: the range of the headline rates, with its scope, measured; that the reading is the
 *  benchmarks' own code, with the sample checked against Ensembl's REST service, one press away. */
function AccuracyLede() {
  const range = rateRange();
  if (!range) return null;
  const at = (x: NonNullable<typeof range>["low"]) =>
    `${x.family.title.split(",")[0] ?? x.family.title}, ${organismWord(x.organism)}`;
  return (
    <p className="method-section__lede">
      In {plural(range.families, "family", "families")} and {plural(range.organisms, "organism")}, IDTrack agrees with{" "}
      <HoverCard
        className="accuracy__apart"
        triggerClassName="accuracy__apart-button"
        trigger={<>a separate reading</>}
      >
        <span className="accuracy__judged-card">
          The benchmarks of <a href={BENCHMARKS.repository}>idtrack-reproducibility</a> read every expected answer
          themselves. In their words:{" "}
          <q>
            <Prose text={BENCHMARKS.truth} />
          </q>{" "}
          Where a family&apos;s truth walks Ensembl&apos;s history:{" "}
          <q>
            <Prose text={BENCHMARKS.historyCaveat} />
          </q>
        </span>
      </HoverCard>{" "}
      of Ensembl&apos;s records and the authorities, by code written apart from it, on{" "}
      <span className="mono">{rateText(range.low.row.rate, range.low.row).text}</span> ({at(range.low)}) to{" "}
      <span className="mono">{rateText(range.high.row.rate, range.high.row).text}</span> ({at(range.high)}) of the lines
      judged.
    </p>
  );
}

/** The section "How often it is right": its lede, then the tabs, then the caption of the rates' figures with its key.
 *  `?accuracy=` keeps the tab in the address. */
export function Accuracy() {
  return (
    <section className="accuracy" id="accuracy" aria-labelledby="accuracy-title">
      <div className="method-section__head">
        <h2 id="accuracy-title">How often it is right</h2>
        <AccuracyLede />
      </div>
      <Tabs
        label="How often it is right"
        param="accuracy"
        className="accuracy__tabs"
        items={[
          { id: "organism", label: "One organism", panel: () => <OneOrganism /> },
          { id: "all", label: "All organisms", panel: () => <AllOrganisms /> },
          { id: "family", label: "Each family whole", panel: () => <AccuracyPanel /> },
          { id: "tools", label: "Other tools", panel: () => <OtherTools /> },
        ]}
      />
      <p className="accuracy__note small">
        <CaptionMore lead={<>The rate is right / judged; the dot is the wrong share, with its 95 % interval.</>}>
          The lines the truth cannot decide (undetermined) are not counted, and how many were judged stands beside the
          rate, what the others are on a press. The dot stands on one logarithmic axis with a line at every decade; its
          whisker is Wilson&apos;s interval from the counts.
        </CaptionMore>{" "}
        <FigureKey what="reading the rates">
          <ul className="fig-legend" aria-label="The marks of the rates">
            <li>
              <WrongMark share={1e-3} interval={[4e-4, 2.5e-3]} className="wrong-mark--legend" />
              The wrong share of the lines judged, its 95 % interval as a whisker
            </li>
            <li>
              <WrongMark share={0} interval={null} className="wrong-mark--legend" />
              No wrong answer
            </li>
            <li>
              <HistoryKey />
            </li>
          </ul>
        </FigureKey>
      </p>
    </section>
  );
}
