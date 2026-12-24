// The silhouette of a long list, under the rule and before its rows (DESIGN.md, "The list"; lib/list/silhouette.ts).
import { useMemo } from "react";
import { ALL, pathOf, SHARES, type Silhouette as Drawn } from "../../lib/list/silhouette";
import type { Noun } from "../../lib/list/date";
import { groupedInteger } from "../../lib/numbers";
import type { RuleFrame } from "../figure/ReleaseRule";
import { ALWAYS, APART, silhouetteHeight } from "./measures";

export function Silhouette({
  drawn,
  frame: { width, gutter, scale },
  noun,
  words = true,
  dates,
  heights,
}: {
  drawn: Drawn;
  frame: RuleFrame;
  noun: Noun;
  /** Say what the lines are (in the form the field stands in the gutter, and what was read says it). */
  words?: boolean;
  /** The list is read at the date they give. */
  dates: boolean;
  /** How high it is, where the plate's head has no room to say it. */
  heights: readonly string[] | null;
}) {
  const { height, always, drawn: moved } = drawn;
  // The answers of a long list come while it stands here: its lines are made once.
  const lines = useMemo(() => drawn.rects.map((rects) => (rects.length ? pathOf(rects, scale) : null)), [drawn, scale]);
  const y = height + (height ? APART : 0);
  const count = (n: number) => `${groupedInteger(n)} ${n === 1 ? noun.one : noun.many}`;
  const came = moved ? (
    <>
      <strong>{count(moved)}</strong> appeared or ended
      {dates ? `, and so ${moved === 1 ? "dates" : "date"} the list` : ""}
    </>
  ) : null;
  const stand = always ? (
    <>
      <strong>{count(always)}</strong> {always === 1 ? "is" : "are"} in every release
    </>
  ) : null;
  const together = heights?.length ? `Found together are ${heights.join(" and ")}` : null;
  return (
    <div className="list-silhouette" style={{ minHeight: silhouetteHeight(drawn, together !== null) }}>
      <svg width={width} height={y + ALWAYS} aria-hidden="true">
        <g data-entry="outline">
          {lines.map((d, i) =>
            d ? <path key={i} className="list-silhouette__lines" opacity={SHARES[i]} d={d} /> : null,
          )}
          {always ? (
            <rect
              className="list-silhouette__lines"
              opacity={ALL}
              x={scale.x0}
              width={scale.x1 - scale.x0}
              y={y}
              height={ALWAYS}
            />
          ) : null}
        </g>
      </svg>
      {words && gutter ? (
        <div className="list-silhouette__words" style={{ width: gutter, minHeight: y + ALWAYS }}>
          {came ? <p>{came}</p> : null}
          {together ? <p>{together}</p> : null}
          {stand ? <p className="list-silhouette__always-words">{stand}</p> : null}
        </div>
      ) : null}
      {(words || together) && !gutter ? (
        <p className="list-silhouette__under">
          {words ? came : null}
          {words && came && stand ? "; " : null}
          {words ? stand : null}
          {words && together ? ". " : null}
          {together}
        </p>
      ) : null}
    </div>
  );
}
