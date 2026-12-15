// How often IDTrack is right, family by family, as one plate: each family a hairline track across the column on one
// logarithmic axis of the wrong share (10⁻⁶ to 1), the five organisms each a dot on it, the organism in view (the
// masthead's chip) in ink with its 95 % interval as a whisker and the others in the context's ink; the organism in
// view's exact rate and judged share in the columns (their heads name it). No mark is a length from the axis's end (a
// logarithmic axis has no zero); a share below the axis's floor is an open arrow at the floor pointing past it, with
// its value in its note; marks at one place (none wrong, or below the floor) stand 4 px apart, so that each organism
// keeps its own; a dot appears at its true place by opacity, the rows 40 ms apart, and none moves. The plate is one
// tab stop: the arrow keys move along the dots (up and down between families), each dot's note names its organism and
// its counts. Its signature names the results, the tree and the release measured; its Key names each family's judge,
// what the whisker leaves out and the two ends of the lede. Under it, every family in every organism, one press away.
import { useCallback, useRef, type CSSProperties } from "react";
import {
  BENCHMARK_ORGANISMS,
  BENCHMARKS,
  familyLines,
  familyRows,
  judged,
  judgeWords,
  organismWord,
  powerText,
  rateDots,
  rateRange,
  rateText,
  sameAnswersAs,
  wrongInterval,
  wrongPosition,
  type RateDot,
} from "../../lib/benchmarks";
import { groupedInteger, plural } from "../../lib/numbers";
import { organismName } from "../../lib/organismNames";
import { useOrganisms } from "../../lib/organisms";
import { useSiteOrder } from "../../lib/siteOrder";
import { useInView } from "../../lib/useInView";
import { Plate } from "../figure/Plate";
import { useRoving } from "../figure/roving";
import { Expandable } from "../v2/Expandable";
import { FamilyName, Judged, ListingValue, Mark, RateValue } from "./AccuracyParts";
import { WrongAxis, WrongMark } from "./WrongAxis";

const capitalised = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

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
              <span className="accuracy__axis-name">Right of judged; judged; wrong share, log</span>
            </td>
            {order.map((o) => (
              <td key={o}>
                <WrongAxis labels />
              </td>
            ))}
          </tr>
        </thead>
        <tbody>
          {BENCHMARKS.families
            .flatMap((family) => familyLines(family))
            .map((line) => {
              const { family } = line;
              return (
                <tr key={`${family.key}|${line.part ?? ""}`}>
                  <th scope="row">
                    <FamilyName family={family} name={line.name} />
                  </th>
                  {order.map((o) => {
                    const row = line.rows.get(o);
                    return (
                      <td key={o} className="num" data-label={organismWord(o)}>
                        {row ? (
                          <span className="accuracy__cell">
                            <RateValue row={row} />
                            <ListingValue row={row} />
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

/** A dot's note: its organism, its family, its counts and its interval, as published. */
function DotNote({ dot }: { dot: RateDot }) {
  const { row } = dot;
  const [lo, hi] = row.wrong ? wrongInterval(row) : [0, 0];
  return (
    <>
      <p className="fig-note__title">
        {capitalised(organismWord(dot.organism))} · {dot.family.title}
      </p>
      <p>
        Right of judged <span className="mono">{rateText(row.rate, row).text}</span>
        <ListingValue row={row} />
      </p>
      <p className="mono">
        {groupedInteger(row.wrong)} wrong of {groupedInteger(row.right + row.wrong)} judged
      </p>
      {dot.below ? (
        <p className="fig-note__quiet">
          Wrong share <span className="mono">{powerText(judged(row).wrongShare)}</span>, below the axis&apos;s 10⁻⁶
        </p>
      ) : null}
      {row.wrong ? (
        <p className="fig-note__quiet">
          95 % interval of the wrong share <span className="mono">{lo.toPrecision(3)}</span> to{" "}
          <span className="mono">{hi.toPrecision(3)}</span>
        </p>
      ) : (
        <p className="fig-note__quiet">No answer wrong</p>
      )}
    </>
  );
}

/** A family's track: the decades' lines, each organism's dot, the organism in view's interval. */
function Track({
  dots,
  inView,
  bind,
  note,
}: {
  dots: RateDot[];
  inView: string;
  bind: (dot: RateDot) => Record<string, unknown>;
  /** The dot whose note is shown (pointed at or focused), with the note's pointer props. */
  note: { dot: RateDot; pointer: { onPointerEnter: () => void; onPointerLeave: () => void } } | null;
}) {
  const own = dots.find((d) => d.organism === inView);
  const interval = own?.row.wrong ? wrongInterval(own.row) : null;
  const lo = interval ? (wrongPosition(interval[0]) ?? 0) : null;
  const hi = interval ? (wrongPosition(interval[1]) ?? 0) : null;
  // The organism in view last, so that its dot stands over the others'.
  const ordered = [...dots.filter((d) => d.organism !== inView), ...(own ? [own] : [])];
  return (
    <span className="rates__track">
      <WrongAxis grid />
      {own && lo !== null && hi !== null ? (
        <span className="rates__whisker" style={{ "--lo": lo, "--hi": hi } as CSSProperties} aria-hidden="true" />
      ) : null}
      {ordered.map((d) => (
        <span
          key={d.organism}
          className={`rates__dot${d.organism === inView ? " rates__dot--own" : ""}${d.at === null ? " rates__dot--none" : ""}${d.below ? " rates__dot--below" : ""}`}
          style={{ "--at": d.at ?? 0, "--stack": d.stack } as CSSProperties}
          {...bind(d)}
        >
          {d.below ? <FloorArrow /> : null}
        </span>
      ))}
      {note ? (
        // The note stands under the track at the dot's place, inside the column: nothing to measure.
        <span
          className="fig-note rates__note"
          role="tooltip"
          style={{ "--at": note.dot.at ?? 0 } as CSSProperties}
          {...note.pointer}
        >
          <DotNote dot={note.dot} />
        </span>
      ) : null}
    </span>
  );
}

/** A share below the axis's floor: an open arrowhead at the floor, pointing left, past it. */
function FloorArrow() {
  return (
    <svg className="rates__arrow" viewBox="0 0 8 8" aria-hidden="true" focusable="false">
      <path d="M6.5 1 L2 4 L6.5 7" fill="none" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

const TREE = BENCHMARKS.tree;

/** The plate's Key: its marks, each as the table draws it. */
function RatesKey() {
  return (
    <ul className="fig-legend" aria-label="The marks of the rates">
      <li>
        <span className="rates__swatch" aria-hidden="true">
          <span className="rates__dot rates__dot--own" />
        </span>
        The organism in view: its wrong share, its 95 % interval as a whisker
      </li>
      <li>
        <span className="rates__swatch" aria-hidden="true">
          <span className="rates__dot" />
        </span>
        Another organism&apos;s wrong share (its numbers on pointing)
      </li>
      <li>
        <WrongMark share={0} interval={null} className="wrong-mark--legend" />
        No answer wrong
      </li>
      <li>
        <span className="rates__swatch" aria-hidden="true">
          <span className="rates__dot rates__dot--below" style={{ "--at": 0 } as CSSProperties}>
            <FloorArrow />
          </span>
        </span>
        A wrong share below 10⁻⁶, its value in its note
      </li>
    </ul>
  );
}

/** The plate's More: what its numbers are, what the whisker leaves out, by which judge each family with two is read,
 *  the release measured and the two ends of the section's lede with their families and organisms. */
function RatesMore() {
  const range = rateRange();
  const { version } = useOrganisms();
  const server = version?.idtrack_version ?? "";
  const same = server ? sameAnswersAs(server) : null;
  const at = (x: NonNullable<typeof range>["low"]) =>
    `${x.family.title.split(",")[0] ?? x.family.title}, ${organismWord(x.organism)}`;
  const judgedBy = BENCHMARKS.families.flatMap((f) => {
    const [first, ...others] = familyRows(f);
    return first?.judge && others.length
      ? [`${f.title.split(",")[0] ?? f.title} ${judgeWords(first.judge).split(":")[0] ?? ""}`]
      : [];
  });
  return (
    <>
      Right of judged: the right answers of the lines judged, as published, of IDTrack&apos;s answer; beside it, its
      listing of every gene a statement names. Judged: the share of the lines the truth could decide; the lines it
      cannot (undetermined) are not counted. Wrong share: the wrong answers of the lines judged, on one logarithmic axis
      with a line at every decade. The whisker: Wilson&apos;s 95 % interval, which{" "}
      {BENCHMARKS.intervals.wilson.replace(/^It /, "").replace(/\.$/, "")}; {BENCHMARKS.intervals.cluster.split(":")[0]}{" "}
      it understates the uncertainty, and the repository gives the cluster bootstrap per stratum.
      {judgedBy.length ? ` ${judgedBy.join("; ")}: the judge its document says to read.` : ""}
      {same ? (
        <>
          {" "}
          Measured on IDTrack {TREE.answers.release}; this server&apos;s {server} gives the same answers, as{" "}
          <a href={same.source}>
            IDTrack&apos;s changes page<span aria-hidden="true">&nbsp;↗</span>
          </a>{" "}
          records.
        </>
      ) : null}
      {range ? (
        <>
          {" "}
          The lede&apos;s ends: <span className="mono">{rateText(range.low.row.rate, range.low.row).text}</span>{" "}
          {at(range.low)}; <span className="mono">{rateText(range.high.row.rate, range.high.row).text}</span>{" "}
          {at(range.high)}.
        </>
      ) : null}
    </>
  );
}

export function Rates() {
  const order = useSiteOrder(BENCHMARK_ORGANISMS);
  const { current } = useOrganisms();
  const inView =
    current && BENCHMARK_ORGANISMS.includes(current.organism)
      ? current.organism
      : (order[0] ?? BENCHMARK_ORGANISMS[0] ?? "");
  const families = rateDots(order);
  const dots = families.flatMap((f) => f.dots);
  const frame = useRef<HTMLDivElement>(null);
  const container = useCallback(() => frame.current, []);
  const roving = useRoving(dots.length, container);
  const shown = roving.shown === null ? null : (dots[roving.shown] ?? null);
  const { ref: seenRef, seen } = useInView("-20% 0px");
  const bind = (dot: RateDot) => {
    const index = dots.indexOf(dot);
    return {
      ...roving.bind(index),
      role: "img",
      "aria-label": `${capitalised(organismWord(dot.organism))}, ${dot.family.title}: ${groupedInteger(dot.row.wrong)} wrong of ${groupedInteger(dot.row.right + dot.row.wrong)} judged`,
    };
  };
  const word = organismWord(inView);
  // The organism in view where the benchmarks did not measure it: said, beside the one drawn in its place.
  const unmeasured = current && !BENCHMARK_ORGANISMS.includes(current.organism) ? current.organism : null;
  const apart = unmeasured
    ? ` (the benchmarks did not measure the ${organismWord(unmeasured)}, ${organismName(unmeasured)})`
    : "";
  return (
    <div className="rates-section">
      <Plate
        claim={`Each family's wrong share in the organisms measured, the ${word} in ink${apart}`}
        request={`idtrack-reproducibility ${BENCHMARKS.commit.slice(0, 7)}: results/index.tsv, tree ${TREE.name} · IDTrack ${TREE.answers.release}`}
        keyExtra={<RatesKey />}
        more={<RatesMore />}
        summary={`Each family's wrong share of the lines judged, on one logarithmic axis, in the ${String(order.length)} organisms the benchmarks asked; the ${word}'s (${organismName(inView)}) rate and judged share in the columns.`}
        className={`rates${seen ? " rates--shown" : ""}`}
      >
        <div className="rates__frame" ref={frame}>
          <table className="accuracy__table rates__table" ref={seenRef}>
            <thead>
              <tr>
                <th scope="col">Family</th>
                <th scope="col" className="num accuracy__rate-head">
                  Right of judged, {word}
                </th>
                <th scope="col" className="accuracy__judged-head">
                  Judged, {word}
                </th>
                <th scope="col" className="accuracy__axis-col">
                  <span className="accuracy__axis-head">
                    <span className="accuracy__axis-name">Wrong share, log</span>
                    <WrongAxis labels />
                  </span>
                </th>
              </tr>
            </thead>
            <tbody>
              {families.map(({ family, line, dots: own }, i) => {
                const row = own.find((d) => d.organism === inView)?.row;
                return (
                  <tr key={`${family.key}|${line.part ?? ""}`} style={{ "--row": i } as CSSProperties}>
                    <th scope="row">
                      <FamilyName family={family} organism={inView} name={line.name} />
                      {own.length < order.length ? (
                        <span className="rates__count">{plural(own.length, "organism")}</span>
                      ) : null}
                    </th>
                    {row ? (
                      <>
                        <td className="num">
                          <RateValue row={row} />
                          <ListingValue row={row} />
                        </td>
                        <td className="accuracy__judged-cell">
                          <Judged row={row} family={family} />
                        </td>
                      </>
                    ) : (
                      <td colSpan={2} className="muted accuracy__none">
                        no set for the {word}
                      </td>
                    )}
                    <td className="accuracy__axis-col">
                      <Track
                        dots={own}
                        inView={inView}
                        bind={bind}
                        note={shown?.family === family ? { dot: shown, pointer: roving.note } : null}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Plate>
      <Expandable summary="Every family in every organism" className="rates__all">
        <AllOrganisms />
      </Expandable>
    </div>
  );
}
