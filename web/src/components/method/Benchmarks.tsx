// The evidence of how often the method agrees with its truth, as the benchmark repository publishes it
// (src/generated/benchmarks.json, made from idtrack-reproducibility's files at one commit): the families' panel, each family's rate
// of right answers per organism on the code of the release, one rate and its dot a cell; under each family two folds,
// side by side: its counts (the interval per line, the wrong and undetermined lines, the other judge's rate, its
// surely weakest part and its five surely weakest parts, with the interval clustered by the unit that made the lines)
// and what it is judged against. Nothing that a fold reveals opens further. The other tools on the same lines are
// the tools' panel (Tools.tsx). Every number is the generated file's, which is the repository's; nothing is rounded here but in
// a drawing's place and in an interval computed from the counts where the published one has no width (said so), and a
// rate the source rounded to 1 while some answer is wrong is never written as 1.
import {
  BENCHMARK_ORGANISMS,
  BENCHMARKS,
  benchmarkFile,
  cleanStrata,
  familyLines,
  familyParts,
  familyRows,
  hardest,
  judgeWords,
  organismWord,
  judged,
  measuredGraph,
  rateText,
  shownInterval,
  strataByRate,
  stratumMeaning,
  besideItems,
  truthLine,
  wrongInterval,
  wrongOnly,
  wrongOnlyCounts,
  type Family,
  type FamilyRow,
  type Stratum,
} from "../../lib/benchmarks";
import { groupedInteger } from "../../lib/numbers";
import { useOrganisms } from "../../lib/organisms";
import { Mono, Prose, TableFrame } from "../ui";
import { Expandable } from "../v2/Expandable";
import { HoverCard } from "../v2/HoverCard";
import { Plate } from "../figure/Plate";
import type { LegendEntry } from "../figure/legendEntries";
import { TruthInFull } from "./AccuracyParts";
import { HistoryGlyph, HistoryKey } from "./HistoryMark";
import { WrongAxis, WrongMark } from "./WrongAxis";
import "../../styles/benchmarks.css";

const TREE = BENCHMARKS.tree;
const ANSWERS = TREE.answers;

/** A figure panel's head: its title at the left (no letter: each view of How often it is right holds one figure), the
 *  link to its source at the right (under the title where there is no room). */
function PanelHead({ id, title, href }: { id: string; title: string; href?: string }) {
  return (
    <div className="bench-panel__head">
      <h3 id={id}>{title}</h3>
      {href ? (
        <a className="bench-panel__docs" href={href}>
          The benchmarks
          <span aria-hidden="true">&nbsp;↗</span>
        </a>
      ) : null}
    </div>
  );
}

/** The provenance in roles, with every commit and the repository's own words on request. */
function Provenance() {
  const { organisms } = useOrganisms();
  const held = organisms.filter((o) => BENCHMARK_ORGANISMS.includes(o.organism));
  const same = held.filter((o) => measuredGraph(o.organism, o.content_digest));
  return (
    <dl className="bench-dl">
      <div>
        <dt>Measured</dt>
        <dd>IDTrack&apos;s code at its release {ANSWERS.release}, whose answers are the release&apos;s</dd>
      </div>
      <div className="bench__graphs">
        <dt>Graphs</dt>
        <dd>
          {held.length && same.length === held.length ? (
            <>
              <strong>Measured on the graphs this server holds:</strong> the {held.length} graphs of this server have
              the content digests of the graphs the benchmarks asked.
            </>
          ) : (
            <>
              <strong>Measured on other graphs</strong> for{" "}
              {held
                .filter((o) => !same.includes(o))
                .map((o) => organismWord(o.organism))
                .join(", ") || "every organism"}
              : this server&apos;s content digest differs from the benchmarks&apos; graph.
            </>
          )}
        </dd>
      </div>
      <div>
        <dt>Results</dt>
        <dd>
          published by{" "}
          <a href={`${BENCHMARKS.repository}/tree/${BENCHMARKS.commit}`}>
            idtrack-reproducibility<span aria-hidden="true">&nbsp;↗</span>
          </a>
          , the totals each family&apos;s document states for the code of the release:
          <ul className="bench-commits small">
            <li>
              Results: idtrack-reproducibility at <Mono>{BENCHMARKS.commit}</Mono>
            </li>
            <li>
              The code measured: the tree <Mono>{TREE.name}</Mono>, IDTrack <Mono>{TREE.commit}</Mono>; in the
              repository&apos;s words, <Prose text={TREE.what} />
            </li>
            <li>
              The release whose answers it has: {ANSWERS.release}, IDTrack <Mono>{ANSWERS.commit}</Mono>
            </li>
            <li>
              The two judges of B and E, in the repository&apos;s words: <Mono>now</Mono>,{" "}
              <Prose text={BENCHMARKS.judges.now} />; <Mono>decided</Mono>, <Prose text={BENCHMARKS.judges.decided} />{" "}
              (where <Prose text={BENCHMARKS.judges.when} />)
            </li>
          </ul>
        </dd>
      </div>
    </dl>
  );
}

/** A rate written as `rateText` writes it, with the published text on focus where the two differ. */
function Rate({
  published,
  counts,
  className,
}: {
  published: string;
  counts: { right: number; wrong: number };
  className: string;
}) {
  const r = rateText(published, counts);
  if (!r.rounded) return <span className={`${className} mono`}>{r.text}</span>;
  return (
    <HoverCard className="bench__rounded" triggerClassName={`${className} bench__rounded-button mono`} trigger={r.text}>
      <span className="bench__rounded-card">
        Published as <span className="mono">{r.published}</span>
        {counts.wrong ? (
          <>
            ; <span className="mono">{groupedInteger(counts.wrong)}</span> wrong, so it is written below 1
          </>
        ) : null}
        .
      </span>
    </HoverCard>
  );
}

/** A stratum by what its own lines ask (its code's parts read where its document gives their pattern: a handoff by its
 *  releases and assemblies), its code and its row's meaning in a hint on the words. A stratum the document does not
 *  describe is its code. */
function StratumName({ family, stratum }: { family: Family; stratum: Pick<Stratum, "stratum" | "words"> }) {
  const meaning = stratumMeaning(family, stratum);
  if (!meaning) return <code className="mono bench__code">{stratum.stratum}</code>;
  return (
    <HoverCard
      className="bench__stratum"
      triggerClassName="bench__stratum-button"
      trigger={<Prose text={meaning.words} />}
    >
      <span className="bench__stratum-card">
        Its code in the benchmarks: <code className="mono">{stratum.stratum}</code>
        {meaning.row ? (
          <>
            <br />
            Its set asks: <Prose text={meaning.row} />
          </>
        ) : null}
      </span>
    </HoverCard>
  );
}

/** A family row's interval, published, or from its counts where the published one has no width (said so). */
function RowInterval({ row }: { row: FamilyRow }) {
  const shown = shownInterval(row);
  return (
    <>
      <span className="mono">{shown.text}</span> per line
      {shown.method === "published" ? null : (
        <span className="bench__method"> ({shown.method === "exact" ? "exact" : "Wilson"}, from the counts)</span>
      )}
    </>
  );
}

/** A stratum's interval: the published one, or the one computed from its counts where the published one has no width. */
function StratumInterval({ stratum }: { stratum: Stratum }) {
  const shown = shownInterval(stratum);
  return (
    // The values in the monospaced face, the method in words beside them: the line may break between the two.
    <span className="bench__interval-of">
      (<span className="mono">{shown.text}</span>
      {shown.method === "published" ? null : (
        <span className="bench__method"> {shown.method === "exact" ? "exact" : "Wilson"}</span>
      )}
      )
    </span>
  );
}

/** A family's cell: its rate and its wrong share's dot, nothing more (its counts are in the family's fold). */
function RateCell({ row, label }: { row: FamilyRow | undefined; label: string }) {
  if (!row)
    return (
      <td className="bench__cell bench__cell--none" data-label={label}>
        <span className="muted">no such set</span>
      </td>
    );
  const { wrongShare } = judged(row);
  return (
    <td className="bench__cell" data-label={label}>
      <span className="bench__headline">
        <Rate published={row.rate} counts={row} className="bench__rate" />
      </span>
      <WrongMark share={wrongShare} interval={row.wrong ? wrongInterval(row) : null} className="bench__mark" />
      <span className="bench__axis-phone" aria-hidden="true">
        <WrongAxis labels />
      </span>
    </td>
  );
}

/** A family's counts in one organism, flat in its fold: the interval per line, the wrong of the judged, the
 *  undetermined of the lines, the other judge's rate, the surely weakest part and the lines that cannot be rated. */
function Counts({ family, organism }: { family: Family; organism: string }) {
  const groups = familyRows(family);
  const [first, ...others] = groups;
  const row = first?.rows.get(organism);
  if (!row) return null;
  const weakest = hardest(family, organism);
  const apart = wrongOnlyCounts(family, organism);
  return (
    <div className="bench__counts-of">
      <p className="bench__counts-head">{organismWord(organism)}</p>
      <p className="bench__counts">
        <RowInterval row={row} />
      </p>
      <p className="bench__counts">
        wrong <span className="mono">{groupedInteger(row.wrong)}</span> of{" "}
        <span className="mono">{groupedInteger(judged(row).judged)}</span> judged; undetermined{" "}
        <span className="mono">{groupedInteger(row.undetermined)}</span> of{" "}
        <span className="mono">{groupedInteger(row.n)}</span> lines, not counted
      </p>
      {others.map((g) => {
        const other = g.rows.get(organism);
        return other && g.judge ? (
          <p key={g.judge} className="bench__counts">
            <Rate published={other.rate} counts={other} className="" /> judged {judgeWords(g.judge).split(":")[0]}
          </p>
        ) : null;
      })}
      {weakest ? (
        <p className="bench__hard">
          <span className="bench__hard-lead">Weakest part:</span> <StratumName family={family} stratum={weakest} />{" "}
          <span className="bench__hard-value">
            <Rate published={weakest.rate} counts={weakest} className="bench__hard-rate" />{" "}
            <StratumInterval stratum={weakest} />, wrong <span className="mono">{groupedInteger(weakest.wrong)}</span>{" "}
            of <span className="mono">{groupedInteger(weakest.right + weakest.wrong)}</span> judged
          </span>
        </p>
      ) : null}
      {apart.strata ? (
        <p className="bench__apart">
          <span className="bench__hard-lead">Not rated:</span>{" "}
          <span className="mono">{groupedInteger(apart.wrong)}</span> of{" "}
          <span className="mono">{groupedInteger(apart.n)}</span> lines answered wrong in{" "}
          {apart.strata === 1 ? "a part" : `${apart.strata} parts`} where no answer can be judged right
        </p>
      ) : null}
    </div>
  );
}

/** What a family is judged against, flat in its fold: its truth in one sentence, what is kept beside it, its
 *  document's words (each item with what its document says of it), the rest of its truth and the link to it. */
function Truth({ family }: { family: Family }) {
  const t = family.truth;
  return (
    <>
      <p className="bench__truth">
        <strong>Truth:</strong> <Prose text={truthLine(family)} />, read by code written apart from IDTrack&apos;s.
        {besideItems(family).map((b) => (
          <span key={b.lead}>
            {" "}
            <Prose text={b.lead} />: {b.qualifier}.
          </span>
        ))}
      </p>
      <p className="bench__truth bench__quote">
        In the benchmarks&apos; words:{" "}
        <q>
          <Prose text={t.opening} />
        </q>
      </p>
      {t.items.length ? (
        <ul className="bench__truth-items bench__quote">
          {t.items.map((item) => (
            <li key={item.lead}>
              <strong>
                <Prose text={item.lead} />
              </strong>
              {item.qualifier ? ` (${item.qualifier})` : ""}: <Prose text={item.text} />
            </li>
          ))}
        </ul>
      ) : null}
      <TruthInFull family={family} />
      <p className="small">
        <a href={benchmarkFile(t.source)} className="bench__link">
          Its truth, in its document<span aria-hidden="true">&nbsp;↗</span>
        </a>
      </p>
    </>
  );
}

const SHOWN_STRATA = 5;

function StrataTable({ family, rows }: { family: Family; rows: Stratum[] }) {
  return (
    <TableFrame label="Parts with a wrong answer" className="table-frame--cards bench-strata__frame">
      <table className="table table--cards bench-strata">
        <thead>
          <tr>
            <th scope="col">Part (what its lines ask)</th>
            <th scope="col">Organism</th>
            <th scope="col">Right / judged (interval)</th>
            <th scope="col" className="num">
              Wrong / judged
            </th>
            <th scope="col" className="num">
              Undetermined
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => (
            <tr key={`${s.organism}-${s.stratum}`}>
              <td data-label="Part">
                <StratumName family={family} stratum={s} />
              </td>
              <td data-label="Organism">{organismWord(s.organism)}</td>
              <td data-label="Right / judged">
                {wrongOnly(family, s.stratum) ? (
                  <span className="muted">not rated: no answer can be judged right</span>
                ) : (
                  <>
                    <Rate published={s.rate} counts={s} className="" /> <StratumInterval stratum={s} />
                  </>
                )}
              </td>
              <td data-label="Wrong / judged" className="num">
                <span className="mono">
                  {groupedInteger(s.wrong)} / {groupedInteger(s.right + s.wrong)}
                </span>
              </td>
              <td data-label="Undetermined" className="num">
                <span className="mono">{groupedInteger(s.undetermined)}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableFrame>
  );
}

/** A family's parts (strata) with a wrong answer, flat in its fold: the five surely weakest of every organism, by a
 *  stated rule, with the link to the whole list in its document; the parts where no answer can be judged right, as
 *  counts; the parts without a wrong answer, counted. */
function Strata({ family }: { family: Family }) {
  const all = strataByRate(family);
  const rated = all.filter((s) => !wrongOnly(family, s.stratum));
  const apart = all.filter((s) => wrongOnly(family, s.stratum));
  const clean = cleanStrata(family);
  if (!all.length) return null;
  const judge = family.strata.judge;
  return (
    <>
      <p className="small bench__note">
        The {Math.min(SHOWN_STRATA, rated.length)} surely weakest of its {rated.length} parts with a wrong answer (the
        lowest upper end of the interval first);{" "}
        <a href={benchmarkFile(family.strata.source)}>
          every part, in its document<span aria-hidden="true">&nbsp;↗</span>
        </a>
        .
      </p>
      <StrataTable family={family} rows={rated.slice(0, SHOWN_STRATA)} />
      {apart.length ? (
        <>
          <p className="small bench__note">
            Parts where no line is judged right in any organism, said as counts and never as a rate
            {family.truth.openWithin ? (
              <>
                {" "}
                (their lines are open: in the family&apos;s words, <Prose text={family.truth.openWithin} />)
              </>
            ) : null}
            :
          </p>
          <StrataTable family={family} rows={apart} />
        </>
      ) : null}
      <p className="small muted bench__note">
        Parts without a wrong answer: {clean.map(([o, k]) => `${organismWord(o)} ${k}`).join(", ")}.
        {judge ? ` Judged ${judgeWords(judge)}.` : ""} Intervals clustered by the unit that made the lines; where the
        published interval has no width, the interval from the counts (exact where every judged line is right or every
        one wrong, else Wilson).
      </p>
    </>
  );
}

function JudgeLabel({ judge, read }: { judge: string; read: boolean }) {
  return (
    <span className="bench__judge">
      Judged {judgeWords(judge)}
      {read ? <span className="bench__judge-read"> — the rate its document says to read</span> : null}
    </span>
  );
}

/** The families' Key: the marks of its cells (what the numbers are is in its More). */
const PANEL_F_LEGEND: LegendEntry[] = [
  {
    key: "dot",
    swatch: <WrongMark share={1e-3} interval={[4e-4, 2.5e-3]} className="wrong-mark--legend" />,
    text: "The wrong share of the answers judged, its 95 % interval as a whisker",
  },
  {
    key: "none",
    swatch: <WrongMark share={0} interval={null} className="wrong-mark--legend" />,
    text: "No wrong answer",
  },
  {
    key: "below",
    swatch: <WrongMark share={1e-8} interval={null} className="wrong-mark--legend" />,
    text: "A wrong share below one in a million: an arrow at the axis's left end",
  },
  { key: "history", swatch: <HistoryKey />, text: "After a family's name" },
];

export function AccuracyPanel() {
  const intervals = BENCHMARKS.intervals;
  return (
    <section className="method-panel" aria-labelledby="method-evidence">
      <PanelHead
        id="method-evidence"
        title="How often IDTrack agrees with Ensembl's records"
        href={BENCHMARKS.repository}
      />
      <Expandable summary="What it is judged against" className="bench-against">
        <p className="bench-lede">
          IDTrack&apos;s answers are measured by the benchmarks of{" "}
          <a href={BENCHMARKS.repository}>
            idtrack-reproducibility<span aria-hidden="true">&nbsp;↗</span>
          </a>
          , each family a kind of question asked of every line its sets hold. In the repository&apos;s words:{" "}
          <q>
            <Prose text={BENCHMARKS.truth} />
          </q>
        </p>
        <p className="bench-caveat" role="note">
          <strong>What a truth shares with IDTrack.</strong> In the benchmarks&apos; words:{" "}
          <q>
            <Prose text={BENCHMARKS.historyCaveat} />
          </q>{" "}
          The families whose truth walks Ensembl&apos;s history carry its mark after their name (<HistoryKey />
          ).
        </p>
        <Provenance />
      </Expandable>
      <Plate
        claim="Each family's rate of right answers per organism, and its wrong share"
        request={`idtrack-reproducibility ${BENCHMARKS.commit.slice(0, 7)}: results/index.tsv, tree ${BENCHMARKS.tree.name}`}
        legend={PANEL_F_LEGEND}
        more={
          <>
            The number is the rate of right answers among those judged right or wrong, as published (linked by the
            family&apos;s name to its document), with its Wilson 95 % interval; the dot is the other share, wrong /
            judged, on a logarithmic axis from one in a million (left) to all (right) with a line at every decade, its
            whisker the same interval from the counts; its counts are in the family&apos;s fold. Undetermined answers
            (where the truth cannot decide) are apart and never counted. The interval is per line: one identifier gives
            many lines, which are not independent (in the methods&apos; words, &ldquo;
            <Prose text={intervals.wilson} />
            &rdquo;), and a line scored under two views counts twice. In the fold, the family&apos;s surely weakest part
            (the lowest upper end of its interval), named by what its own lines ask, with the interval of the cluster
            bootstrap, <Prose text={intervals.cluster} /> A part in which no line can be judged right in any organism is
            said as a count, never as the weakest rate. Families B and E score the same answers under two judges; the
            rate shown is the one the family&apos;s document says to read for this code where it says so, else the
            document&apos;s first, and the other judge&apos;s is in the fold. Rates as idtrack-reproducibility publishes
            them (5 decimals here, 4 in the parts and in g); a rate it rounds to 1 while some answer is wrong is written
            &quot;&gt; 0.99999&quot;; every count is exact. Every total was checked, when the page was built, against
            the result files it sums (<span className="mono">results/index.tsv</span>, B&apos;s{" "}
            <span className="mono">report_b.tsv</span>, E&apos;s <span className="mono">e_summary.tsv</span>). &quot;No
            such set&quot;: the family has no set for the organism.
          </>
        }
        className="bench-plate"
      >
        <TableFrame label="Accuracy of the benchmark families" className="bench-frame table-frame--cards">
          <table className="bench table--cards">
            <thead>
              <tr>
                <th scope="col">Family</th>
                {BENCHMARK_ORGANISMS.map((o) => (
                  <th key={o} scope="col">
                    {organismWord(o)}
                  </th>
                ))}
              </tr>
              <tr className="bench__axis-row">
                <td>
                  <span className="accuracy__axis-name">Wrong / judged, log scale</span>
                </td>
                {BENCHMARK_ORGANISMS.map((o) => (
                  <td key={o}>
                    <WrongAxis labels />
                  </td>
                ))}
              </tr>
            </thead>
            {BENCHMARKS.families.map((family) => {
              const [first] = familyRows(family);
              const parts = familyParts(family);
              // A family measured only in parts on the tree (D) is a line per part, each under its own name; its counts
              // and weakest parts are those of a main measurement, which it has not, so it keeps its truth alone.
              const lines = first ? [] : familyLines(family);
              const name = (
                <>
                  <span className="bench__title-line">
                    <a href={benchmarkFile(family.source)} className="bench__title">
                      {family.title}
                      <span aria-hidden="true">&nbsp;↗</span>
                    </a>
                    <HistoryGlyph family={family} />
                  </span>
                  <span className="bench__measures">
                    <Prose text={family.measures} />
                  </span>
                </>
              );
              return (
                <tbody key={family.key} className="bench__family">
                  {first ? (
                    <tr>
                      <th scope="row" className="bench__name">
                        {name}
                        {first.judge ? (
                          <JudgeLabel judge={first.judge} read={family.readJudge === first.judge} />
                        ) : null}
                        {parts.length ? (
                          <span className="bench__parts">
                            {parts.length === 1 ? "One part" : `${parts.length} parts`} measured apart: in its document
                          </span>
                        ) : null}
                      </th>
                      {BENCHMARK_ORGANISMS.map((o) => (
                        <RateCell key={o} row={first.rows.get(o)} label={organismWord(o)} />
                      ))}
                    </tr>
                  ) : (
                    lines.map((line, i) => (
                      <tr key={line.part ?? ""}>
                        <th scope="row" className="bench__name">
                          {i === 0 ? name : null}
                          <span className="bench__parts">{line.name}</span>
                        </th>
                        {BENCHMARK_ORGANISMS.map((o) => (
                          <RateCell key={o} row={line.rows.get(o)} label={organismWord(o)} />
                        ))}
                      </tr>
                    ))
                  )}
                  <tr className="bench__strata">
                    <td colSpan={BENCHMARK_ORGANISMS.length + 1}>
                      <div className="bench__folds">
                        {first ? (
                          <Expandable summary="Counts and the weakest parts">
                            <div className="bench__counts-grid">
                              {BENCHMARK_ORGANISMS.map((o) => (
                                <Counts key={o} family={family} organism={o} />
                              ))}
                            </div>
                            <Strata family={family} />
                          </Expandable>
                        ) : null}
                        <Expandable summary="Its truth">
                          <Truth family={family} />
                        </Expandable>
                      </div>
                    </td>
                  </tr>
                </tbody>
              );
            })}
          </table>
        </TableFrame>
      </Plate>
    </section>
  );
}
