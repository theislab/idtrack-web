// An opened drawing on paper (DESIGN.md, "Print"): the drawing itself, and under it what each step added, each a strip of
// its own, so that a sheet ends between two of them and never through one; the lines that lead from the one to the other
// go through the strips between.
import { lifeSentences, lifeTitle } from "../../lib/life/words";
import { isGround, type LifeLayout } from "../../lib/life/layout";
import { isId } from "../../lib/life/marks";
import type { LifeModel } from "../../lib/life/model";
import { GeneLink } from "./GeneLink";
import { LifeMarks } from "./LifeMarks";

export function SheetDrawing({ life, layout, organism }: { life: LifeModel; layout: LifeLayout; organism: string }) {
  const { added, marks, width, height, labelled } = layout;
  const strips = [
    { key: "drawing", top: 0, ground: marks.filter(isGround), marks: marks.filter((mark) => !isGround(mark)) },
    ...added,
  ].map((strip, i, all) => ({
    ...strip,
    foot: all[i + 1]?.top ?? height,
    joins: added.slice(Math.max(0, i - 1)).flatMap((part) => part.joins),
  }));
  return strips.map((strip, i) => (
    <div key={strip.key} className="life__strip">
      <svg
        width={width}
        height={strip.foot - strip.top}
        viewBox={`0 ${String(strip.top)} ${String(width)} ${String(strip.foot - strip.top)}`}
        {...(i
          ? { "aria-hidden": true }
          : { role: "img", "aria-label": [lifeTitle(life), ...lifeSentences(life)].join(". ") })}
      >
        <LifeMarks marks={[...strip.ground, ...strip.joins, ...strip.marks.filter((mark) => !isId(mark))]} />
      </svg>
      {strip.marks.filter(isId).map((mark, k) => (
        <GeneLink key={k} mark={{ ...mark, y: mark.y - strip.top }} organism={organism} gutter={labelled} />
      ))}
    </div>
  ));
}
