// How often IDTrack is right, family by family, as one plate: each family a hairline track across the column on one
// logarithmic axis of the wrong share (10⁻⁶ to 1), the five organisms each a dot on it, the organism in view (the
// masthead's chip) in ink with its 95 % interval as a whisker and the others in the context's ink; the organism in
// view's exact rate and judged share in the columns. No mark is a length from the axis's end (a logarithmic axis has no
// zero); a dot appears at its true place by opacity, the rows 40 ms apart, and none moves. The plate is one tab stop:
// the arrow keys move along the dots (up and down between families), each dot's note names its organism and its
// counts. Under it, every family in every organism, one press away.
import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import {
  BENCHMARK_ORGANISMS,
  BENCHMARKS,
  familyRows,
  judged,
  organismWord,
  rateText,
  wrongInterval,
  wrongPosition,
  type Family,
  type FamilyRow,
} from "../../lib/benchmarks";
import { groupedInteger } from "../../lib/numbers";
import { useOrganisms } from "../../lib/organisms";
import { useSiteOrder } from "../../lib/siteOrder";
import { useInView } from "../../lib/useInView";
import { FigureNote } from "../figure/FigureNote";
import { Plate } from "../figure/Plate";
import { useRoving } from "../figure/roving";
import { Expandable } from "../v2/Expandable";
import { HoverCard } from "../v2/HoverCard";
import { FamilyName, Judged, Mark, RateValue } from "./AccuracyParts";
import { WrongAxis, WrongMark } from "./WrongAxis";

const capitalised = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** A dot of the plate: a family's row of one organism. */
export interface RateDot {
  family: Family;
  organism: string;
  row: FamilyRow;
  /** Its place on the axis, 0 to 1 (null: no answer wrong, a ring at the axis's left end). */
  at: number | null;
}

/** The dots of each family, in the site's order of the organisms (a family without a set of an organism has none). */
export function rateDots(order: readonly string[]): { family: Family; dots: RateDot[] }[] {
  return BENCHMARKS.families.flatMap((family) => {
    const [first] = familyRows(family);
    if (!first) return [];
    const dots = order.flatMap((organism) => {
      const row = first.rows.get(organism);
      return row ? [{ family, organism, row, at: wrongPosition(judged(row).wrongShare) }] : [];
    });
    return [{ family, dots }];
  });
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
      </p>
      <p className="mono">
        {groupedInteger(row.wrong)} wrong of {groupedInteger(row.right + row.wrong)} judged
      </p>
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
}: {
  dots: RateDot[];
  inView: string;
  bind: (dot: RateDot) => Record<string, unknown>;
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
          className={`rates__dot${d.organism === inView ? " rates__dot--own" : ""}${d.at === null ? " rates__dot--none" : ""}`}
          style={{ "--at": d.at ?? 0 } as CSSProperties}
          {...bind(d)}
        />
      ))}
    </span>
  );
}

/** What the columns hold, on the (i) of their head: how a rate is read. */
function ColumnsNote() {
  return (
    <HoverCard
      className="rates__about"
      triggerClassName="accuracy__about-button"
      label="How the columns are read"
      trigger={
        <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true" focusable="false">
          <circle cx="8" cy="8" r="6.6" fill="none" stroke="currentColor" strokeWidth="1.3" />
          <path d="M8 7.2v4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          <circle cx="8" cy="4.9" r="0.9" fill="currentColor" />
        </svg>
      }
    >
      <span className="accuracy__judged-card">
        Right of judged: the right answers of the lines judged, as published. Judged: the share of the lines the truth
        could decide; the lines it cannot (undetermined) are not counted. Wrong share: the wrong answers of the lines
        judged, on one logarithmic axis with a line at every decade, its whisker Wilson&apos;s 95 % interval from the
        counts.
      </span>
    </HoverCard>
  );
}

/** The plate's key: its marks. */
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
    </ul>
  );
}

/** Where a shown dot stands in the plate's frame (for its note). */
function useNotePlace(frame: RefObject<HTMLDivElement | null>, index: number | null) {
  const [place, setPlace] = useState<{ x: number; y: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const element = index === null ? null : frame.current?.querySelector(`[data-index="${String(index)}"]`);
    const box = frame.current?.getBoundingClientRect();
    if (!element || !box) {
      setPlace(null);
      return;
    }
    const r = element.getBoundingClientRect();
    setPlace({ x: r.left - box.left + r.width / 2, y: r.bottom - box.top + 6, width: box.width });
  }, [frame, index]);
  return place;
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
  const place = useNotePlace(frame, roving.shown);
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
  return (
    <div className="rates-section">
      <Plate
        claim={`Each family's wrong share in five organisms, the ${word} in ink`}
        request={`idtrack-reproducibility ${BENCHMARKS.commit.slice(0, 7)}: results/index.tsv`}
        keyExtra={<RatesKey />}
        summary={`Each family's wrong share of the lines judged, on one logarithmic axis, in the ${String(order.length)} organisms the benchmarks asked; the ${word}'s rate and judged share in the columns.`}
        className={`rates${seen ? " rates--shown" : ""}`}
      >
        <div className="rates__frame" ref={frame}>
          <table className="accuracy__table rates__table" ref={seenRef}>
            <thead>
              <tr>
                <th scope="col">Family</th>
                <th scope="col" className="num accuracy__rate-head">
                  Right of judged
                </th>
                <th scope="col" className="accuracy__judged-head">
                  Judged
                </th>
                <th scope="col" className="accuracy__axis-col">
                  <span className="accuracy__axis-head">
                    <span className="accuracy__axis-name">
                      Wrong share, log <ColumnsNote />
                    </span>
                    <WrongAxis labels />
                  </span>
                </th>
              </tr>
            </thead>
            <tbody>
              {families.map(({ family, dots: own }, i) => {
                const row = own.find((d) => d.organism === inView)?.row;
                return (
                  <tr key={family.key} style={{ "--row": i } as CSSProperties}>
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
                      </>
                    ) : (
                      <td colSpan={2} className="muted accuracy__none">
                        no set for the {word}
                      </td>
                    )}
                    <td className="accuracy__axis-col">
                      <Track dots={own} inView={inView} bind={bind} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {shown && place ? (
            <FigureNote x={place.x} y={place.y} width={place.width} pointer={roving.note}>
              <DotNote dot={shown} />
            </FigureNote>
          ) : null}
        </div>
      </Plate>
      <Expandable summary="Every family in every organism" className="rates__all">
        <AllOrganisms />
      </Expandable>
    </div>
  );
}
