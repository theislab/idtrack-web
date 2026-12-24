// Rows under the release rule (DESIGN.md, "The rule"): each row is one thing over the releases it holds at, a name
// of a gene, a database that gives a name, a database a conversion can end in. Its words stand in the plates' gutter,
// at the left (over its marks where the frame has no gutter), and its releases on the rule's scale: the name looked up in
// the form of what it is there, as in the drawing over the rows, and a database as a line. The rows are one tab stop: the
// arrow keys go from row to row, and a row pointed at, touched or in focus says its exact releases in a note.
import { useRef, type ReactNode } from "react";
import { nameMarks, type RowRun } from "../../lib/nameRows";
import { spoken } from "../../lib/note";
import { FigureNote } from "../figure/FigureNote";
import type { RuleFrame } from "../figure/ReleaseRule";
import { useRoving } from "../figure/roving";
import { LifeMarks } from "../life/LifeMarks";
import "../../styles/release-rows.css";

export interface ReleaseRow {
  key: string;
  /** The row's words: what it is, and under it what tells more. */
  label: ReactNode;
  sub?: ReactNode;
  /** Its name to a screen reader, and its note's title. */
  title: string;
  /** Its releases, each with what the name looked up is there, or that a database holds at them. */
  runs: readonly RowRun[];
  /** The note's lines: its exact releases, in words. */
  lines: readonly string[];
}

export interface ReleaseGroup {
  key: string;
  /** The words over its rows (none: one list). */
  head?: ReactNode;
  rows: readonly ReleaseRow[];
}

/** Where a row's line stands: at the middle of its first line of words, from the row's head; where the words stand over
 *  it, from the row's foot. */
const LINE_Y = 15;
const FOOT_Y = -7;

export function ReleaseRows({
  groups,
  frame: { width, gutter, scale },
  label,
}: {
  groups: readonly ReleaseGroup[];
  frame: RuleFrame;
  /** What the rows are, for a screen reader. */
  label: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const { x0, x1 } = scale;
  const count = groups.reduce((n, g) => n + g.rows.length, 0);
  const starts = groups.map((_, i) => groups.slice(0, i).reduce((n, g) => n + g.rows.length, 0));
  const roving = useRoving(count, () => box.current);
  const y = gutter ? LINE_Y : FOOT_Y;
  const at = (from: number, to: number): [number, number] => [
    scale.x(from) - scale.step / 2,
    scale.x(to) + scale.step / 2,
  ];
  return (
    <div className={`life rrows${gutter ? "" : " rrows--stacked"}`}>
      <div ref={box} role="group" aria-label={`${label}. The arrow keys go along the rows.`}>
        {groups.map((group, g) => (
          <section key={group.key} className="rrows__group">
            {group.head ? <div className="rrows__head">{group.head}</div> : null}
            <ul className="rrows__list">
              {group.rows.map((row, r) => {
                const index = (starts[g] ?? 0) + r;
                const shown = roving.shown === index;
                return (
                  <li key={row.key} className={`rrow${shown ? " rrow--on" : ""}`} data-row={row.key}>
                    <div className="rrow__words" style={gutter ? { width: gutter } : undefined}>
                      <span className="rrow__label">{row.label}</span>
                      {row.sub ? <span className="rrow__sub">{row.sub}</span> : null}
                    </div>
                    <svg className="rrow__line" width={x1} height="100%">
                      <svg y={gutter ? 0 : "100%"} overflow="visible">
                        <g transform={`translate(0 ${String(y)})`}>
                          {row.runs
                            .filter(({ kind }) => kind === "held")
                            .map(({ from, to }) => (
                              <line
                                key={from}
                                x1={at(from, to)[0]}
                                x2={at(from, to)[1]}
                                className="rrow__run"
                                data-glyph="row-held"
                              />
                            ))}
                          <LifeMarks marks={nameMarks(row, at)} />
                        </g>
                      </svg>
                      <rect
                        x={x0}
                        width={x1 - x0}
                        height="100%"
                        className={`fig-hit${roving.focused === index ? " rrow__hit--focus" : ""}`}
                        role="img"
                        aria-label={spoken(row, "; ")}
                        {...roving.bind(index)}
                      />
                    </svg>
                    {shown ? (
                      <FigureNote
                        x={noteX(row, scale.x)}
                        over={gutter ? LINE_Y - 14 : 24}
                        under={gutter ? LINE_Y + 14 : 52}
                        width={width}
                        pointer={roving.note}
                        note={row}
                      />
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

/** The middle of what a row draws. */
function noteX(row: ReleaseRow, x: (release: number) => number): number {
  const first = row.runs[0];
  const last = row.runs[row.runs.length - 1];
  return first && last ? (x(first.from) + x(last.to)) / 2 : 0;
}
