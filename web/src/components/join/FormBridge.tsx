// What stands between the two fields of the form of a join (DESIGN.md, "Several lists"): the example's own answer, in pencil,
// each of its lines at the height of its names in the fields; or, of the lists that stand in the fields, what a join by
// equal names pairs, which needs no answer. The answer draws over it what their history says.
import { useMemo } from "react";
import { comparedOf } from "../../lib/join/beside";
import { equalPlaces } from "../../lib/join/form";
import { layoutKnot, ROW, type KnotLayout } from "../../lib/join/layout";
import { fieldLines } from "../../lib/list/read";
import { nounOf } from "../../lib/list/words";
import type { LifeMark } from "../../lib/life/marks";
import { groupedInteger } from "../../lib/numbers";
import { LONG_FROM } from "../batch/measures";
import type { RuleFrame } from "../figure/ReleaseRule";
import { LifeMarks } from "../life/LifeMarks";
import { under, type Pencil } from "./formParts";
import type { Given } from "./useJoinLists";

/** The example. Beside the fields, which hold its names, it is its lines and their words; without them (on a phone) it
 *  has its names as the answer has. */
export function PencilBridge({ pencil: { bridge, banks, kinds }, frame }: { pencil: Pencil; frame: RuleFrame }) {
  const { height, layouts } = useMemo(() => {
    let at = frame.gutter && !bridge.knots[0]?.across.length ? ROW : 0;
    const placed: { key: string; at: number; layout: KnotLayout }[] = [];
    for (const knot of bridge.knots) {
      const layout = layoutKnot(knot, banks, kinds, frame);
      placed.push({ key: knot.key, at, layout });
      at += layout.height;
    }
    return { height: at, layouts: placed };
  }, [bridge, banks, kinds, frame]);
  const held = (texts: LifeMark[]) =>
    frame.gutter ? texts.filter(({ role }) => role === "apart-words" || role === "words") : texts;
  return (
    <svg className="join-between" data-under={under(frame)} width={frame.width} height={height} aria-hidden="true">
      {layouts.map(({ key, at, layout }) => (
        <g key={key} transform={`translate(0 ${String(at)})`}>
          <LifeMarks marks={[...layout.marks, ...held(layout.texts)]} />
        </g>
      ))}
    </svg>
  );
}

const linesOf = ({ source, list }: Given) => (source.card ? null : fieldLines(list.reading, LONG_FROM));
const yOf = (line: number) => ROW + (line + 0.5) * ROW;

/** What a join by equal names pairs of the lists in the fields: a line from field to field for each name that both hold,
 *  or, where the names have no lines of their own there, one line for all with their number. */
export function EqualNames({ a, b, frame: { width, gutter, scale } }: { a: Given; b: Given; frame: RuleFrame }) {
  const [own, others] = [a.list.reading, b.list.reading];
  const compared = useMemo(() => comparedOf(own, others), [own, others]);
  const places = useMemo(() => (compared ? equalPlaces(compared.a, compared.b) : []), [compared]);
  if (!gutter || !compared || !places.length) return null;
  const { x0: x1, x1: x2 } = scale;
  const [from, to] = [linesOf(a), linesOf(b)];
  const line = (y1: number, y2 = y1): LifeMark => ({ type: "line", role: "gene", x1, x2, y1, y2 });
  const noun = nounOf([...compared.a, ...compared.b]);
  const marks: LifeMark[] =
    from && to
      ? places.map(([one, other]) => line(yOf(from[one] ?? 0), yOf(to[other] ?? 0)))
      : [
          ...[-4, 0, 4].map((dy) => line(yOf(1) + dy)),
          {
            type: "text",
            role: "words",
            x: (x1 + x2) / 2,
            y: yOf(0) + 4,
            text: `${groupedInteger(places.length)} equal ${places.length === 1 ? noun.one : noun.many}`,
            anchor: "middle",
          },
        ];
  const height = Math.max(...marks.map((m) => (m.type === "line" ? Math.max(m.y1, m.y2) : 0))) + ROW / 2;
  return (
    <svg className="join-between" width={width} height={height} aria-hidden="true">
      <LifeMarks marks={marks} />
    </svg>
  );
}
